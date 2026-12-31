import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useTierConfig } from '@/perf/perfStore';
import { writeAtomLabel } from '../atomLabel';
import { elementBySymbol } from '../data/elements';
import {
  bondPolarity,
  deltaEn,
  lonePairDirections,
  lonePairs,
  partialSigns,
  type Molecule,
  type Vec3,
} from '../data/molecules';
import {
  ARROW_HEAD,
  atomRadius,
  bondOffset,
  dipoleArrow,
  frameBetweenChips,
  LOBE_GAP,
  LOBE_R,
  openingView,
  standing,
  subjectPoints,
} from './framing';
import { visibleLabels } from './labelOverlap';
import { chain, crowd, moments } from './story';
import { NoWebgl } from './NoWebgl';

/** Where the picture is in the lesson's story, each 0…1; 1, 1, 1, 1 is the finished molecule. */
export interface Pose {
  /** The electron pairs round the centre spread out. */
  open: number;
  /** The shared pairs lean to the atom that pulls harder. */
  lean: number;
  /** The bond dipoles are there in place of the shared pairs. */
  dipoles: number;
  /** They have been put head to tail, and their sum is drawn. */
  sum: number;
}
const DONE: Pose = { open: 1, lean: 1, dipoles: 1, sum: 1 };

export interface ViewerOptions {
  lonePairs: boolean;
  labels: boolean;
  dipole: boolean;
  /** Atom indices highlighted (picked). */
  selectedAtoms: number[];
  selectedBond: number | null;
  /** Colour bonds by Δχ type instead of grey. */
  polarityColors?: boolean;
  /** Labels carry the atom's number ("C1", "H3"), as the bond table and the measurements do. */
  numbered?: boolean;
  pose?: Pose;
}

interface Props extends ViewerOptions {
  molecule: Molecule;
  onPickAtom?: (index: number, additive: boolean) => void;
  onPickBond?: (index: number) => void;
  ariaLabel: string;
}

/** What stays while the molecule, the picked atoms or the options change. */
interface Viewer {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sphereGeo: THREE.SphereGeometry;
  cylGeo: THREE.CylinderGeometry;
  coneGeo: THREE.ConeGeometry;
  mat: (
    color: string,
    opts?: Partial<THREE.MeshStandardMaterialParameters>,
  ) => THREE.MeshStandardMaterial;
  request: () => void;
  pose: (p: Pose) => void;
  pickables: THREE.Object3D[];
  placeLabels: () => void;
  /** Puts the camera so that the molecule fits between the chips (`turned`: from its own side). */
  fit: (turned: boolean) => void;
  /** The learner has turned or zoomed the picture: a new size of the stage keeps that. */
  touched: boolean;
}

/** The camera kept for the molecule while its options change. */
interface SavedView {
  id: string;
  /** Lone pairs and dipole arrow shown: another set needs another distance. */
  shown: string;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  touched: boolean;
}

const BOND_R = 0.075;
const UP = new THREE.Vector3(0, 1, 0);
/** A shared pair (illustration): its width, and how far it leans for each unit of Δχ, at most. */
const CLOUD = { r: 0.24, lean: 0.2, max: 0.3 };

function atomColor(el: string): string {
  return elementBySymbol(el)?.jmol_color ?? '#ff1493';
}

/**
 * Three.js ball-and-stick viewer: rotate (drag), zoom (wheel), pan (right drag); click an
 * atom or bond to pick it, Shift+click to pick up to three atoms for measurements.
 * Renders on demand only (no idle GPU use on weak laptops).
 */
export function MoleculeViewer(props: Props) {
  const { molecule, lonePairs: showLp, labels, dipole, selectedAtoms, selectedBond } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const tier = useTierConfig();
  const theme = useResolvedTheme();
  const polarityColors = props.polarityColors ?? false;
  const numbered = props.numbered ?? false;
  // Keeps the camera when only the selection or display options change.
  const viewRef = useRef<SavedView | null>(null);
  const cbRef = useRef({ atom: props.onPickAtom, bond: props.onPickBond });
  const { open, lean, dipoles, sum } = props.pose ?? DONE;
  const poseRef = useRef<Pose>(DONE);
  useEffect(() => {
    poseRef.current = { open, lean, dipoles, sum };
    cbRef.current = { atom: props.onPickAtom, bond: props.onPickBond };
  });

  const viewerRef = useRef<Viewer | null>(null);
  const [failed, setFailed] = useState(false);
  const failRef = useRef(() => {
    setFailed(true);
  });

  // The renderer, camera and controls: made once, whatever is picked or shown afterwards.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: tier.antialias,
        alpha: true,
        // Keeps the last frame readable for "Xuất ảnh PNG" (views render on demand only).
        preserveDrawingBuffer: true,
      });
    } catch {
      failRef.current();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.className = 'mol-viewer__canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      38,
      host.clientWidth / Math.max(1, host.clientHeight),
      0.1,
      200,
    );
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 6, 8);
    camera.add(sun);
    scene.add(camera);

    const seg = Math.max(8, tier.sphereSegments);
    const sphereGeo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
    const cylGeo = new THREE.CylinderGeometry(BOND_R, BOND_R, 1, Math.max(6, seg / 2), 1);
    const coneGeo = new THREE.ConeGeometry(0.12, ARROW_HEAD, Math.max(8, seg / 2));
    // Kept for the viewer's life: a colour used again costs no new program.
    const matCache = new Map<string, THREE.MeshStandardMaterial>();
    const mat = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
      const key = `${color}|${JSON.stringify(opts)}`;
      let m = matCache.get(key);
      if (!m) {
        m = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05, ...opts });
        matCache.set(key, m);
      }
      return m;
    };

    const controls = new OrbitControls(camera, renderer.domElement);
    let frame = 0;
    const render = () => {
      frame = 0;
      renderer.render(scene, camera);
      viewer.placeLabels();
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    controls.addEventListener('change', request);
    controls.addEventListener('start', () => {
      viewer.touched = true;
    });
    const viewer: Viewer = {
      scene,
      camera,
      controls,
      sphereGeo,
      cylGeo,
      coneGeo,
      mat,
      request,
      pose: () => undefined,
      pickables: [],
      placeLabels: () => undefined,
      fit: () => undefined,
      touched: false,
    };
    viewerRef.current = viewer;

    // Picking (a click without a drag)
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      down = null;
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(viewer.pickables, false)[0];
      const data = hit?.object.userData as { atom?: number; bond?: number } | undefined;
      if (data?.atom !== undefined) cbRef.current.atom?.(data.atom, e.shiftKey || e.ctrlKey);
      else if (data?.bond !== undefined) cbRef.current.bond?.(data.bond);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      viewer.fit(viewer.touched);
      request();
    });
    ro.observe(host);

    return () => {
      viewerRef.current = null;
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      sphereGeo.dispose();
      cylGeo.dispose();
      coneGeo.dispose();
      for (const m of matCache.values()) m.dispose();
      renderer.dispose();
      // Hand the WebGL context back now (browsers cap live contexts; a phone has few to spare).
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [tier]);

  // The molecule as it is shown now.
  useEffect(() => {
    const host = hostRef.current;
    const labelHost = labelRef.current;
    const viewer = viewerRef.current;
    if (!host || !labelHost || !viewer) return;
    const { scene, camera, controls, sphereGeo, cylGeo, coneGeo, mat } = viewer;
    const css = getComputedStyle(document.documentElement);
    const token = (n: string) => css.getPropertyValue(n).trim();

    const group = new THREE.Group();
    group.quaternion.copy(standing(molecule));
    scene.add(group);
    const pickables: THREE.Object3D[] = [];
    viewer.pickables = pickables;
    const v = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2]);

    // What turns about the central atom together with one of its neighbours, or one lone pair.
    const spread = crowd(molecule);
    const hub = v(molecule.atoms[spread?.centre ?? 0]?.xyz ?? [0, 0, 0]);
    const hinge = (from: THREE.Quaternion) => {
      const g = new THREE.Group();
      group.add(g);
      return { g, from };
    };
    const arms = new Map([...(spread?.atoms ?? [])].map(([i, q]) => [i, hinge(q)]));
    const lobes = (spread?.lobes ?? []).map(hinge);
    const armOf = (atom: number) => arms.get(atom)?.g ?? group;

    // Atoms
    const atomMeshes: THREE.Mesh[] = molecule.atoms.map((a, i) => {
      const mesh = new THREE.Mesh(sphereGeo, mat(atomColor(a.el)));
      mesh.scale.setScalar(atomRadius(a.el));
      mesh.position.copy(v(a.xyz));
      mesh.userData = { atom: i };
      armOf(i).add(mesh);
      pickables.push(mesh);
      return mesh;
    });

    // Selection halos
    const halo = mat(token('--stage-accent') || '#2f62d8', {
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    for (const i of selectedAtoms) {
      const a = molecule.atoms[i];
      if (!a) continue;
      const m = new THREE.Mesh(sphereGeo, halo);
      m.scale.setScalar(atomRadius(a.el) * 1.35);
      m.position.copy(v(a.xyz));
      armOf(i).add(m);
    }

    // Bonds
    const bondColor = token('--text-faint') || '#8a93a5';
    const cyl = (
      p: THREE.Vector3,
      q: THREE.Vector3,
      material: THREE.Material,
      userData: { bond: number },
    ) => {
      const d = new THREE.Vector3().subVectors(q, p);
      const mesh = new THREE.Mesh(cylGeo, material);
      mesh.scale.set(1, d.length(), 1);
      mesh.position.copy(p).addScaledVector(d, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      mesh.userData = userData;
      const b = molecule.bonds[userData.bond];
      armOf(b && b.a === spread?.centre ? b.b : (b?.a ?? -1)).add(mesh);
      pickables.push(mesh);
    };
    molecule.bonds.forEach((b, k) => {
      const A = molecule.atoms[b.a];
      const B = molecule.atoms[b.b];
      if (!A || !B) return;
      const p = v(A.xyz);
      const q = v(B.xyz);
      const off = bondOffset(molecule, b);
      const selected = selectedBond === k;
      const color = selected ? token('--stage-accent') || '#2f62d8' : bondColor;
      const material = mat(color);
      // Half bonds in the atom colours read better; keep grey when selected.
      const half = (shift: THREE.Vector3, m1: THREE.Material, m2: THREE.Material) => {
        const pm = p.clone().add(shift);
        const qm = q.clone().add(shift);
        const mid = pm.clone().lerp(qm, 0.5);
        cyl(pm, mid, m1, { bond: k });
        cyl(mid, qm, m2, { bond: k });
      };
      let mA: THREE.Material = selected ? material : mat(atomColor(A.el));
      let mB: THREE.Material = mA === material ? material : mat(atomColor(B.el));
      if (polarityColors && !selected) {
        const d = deltaEn(molecule, b);
        const type = d === null ? 'nonpolar' : bondPolarity(d);
        // Every entry is a molecule: a bond above the 1.7 rule (HF, BF₃) is polar covalent too.
        const c = type === 'nonpolar' ? '--text-faint' : '--chart-2';
        mA = mat(token(c) || bondColor);
        mB = mA;
      }
      const gap = 0.17;
      if (b.aromatic) {
        half(new THREE.Vector3(), mA, mB);
        // Dashed second line for the delocalised π system.
        for (let s = 0.2; s < 0.8; s += 0.2) {
          cyl(
            p
              .clone()
              .lerp(q, s)
              .addScaledVector(off, gap * 0.9),
            p
              .clone()
              .lerp(q, s + 0.1)
              .addScaledVector(off, gap * 0.9),
            material,
            { bond: k },
          );
        }
      } else if (b.order === 1) {
        half(new THREE.Vector3(), mA, mB);
      } else if (b.order === 2) {
        half(off.clone().multiplyScalar(gap / 2), mA, mB);
        half(off.clone().multiplyScalar(-gap / 2), mA, mB);
      } else {
        half(new THREE.Vector3(), mA, mB);
        half(off.clone().multiplyScalar(gap), mA, mB);
        half(off.clone().multiplyScalar(-gap), mA, mB);
      }
    });

    // Lone pairs (qualitative lobes)
    if (showLp) {
      const lpMat = mat(token('--chart-3') || '#009e73', {
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      molecule.atoms.forEach((a, i) => {
        if (a.el === 'H' || lonePairs(molecule, i) === 0) return;
        for (const [k, d] of lonePairDirections(molecule, i).entries()) {
          const lobe = new THREE.Mesh(sphereGeo, lpMat);
          lobe.scale.set(LOBE_R, LOBE_R, 0.3);
          const dir = v(d).normalize();
          lobe.position.copy(v(a.xyz)).addScaledVector(dir, atomRadius(a.el) + LOBE_GAP);
          lobe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
          (i === spread?.centre ? (lobes[k]?.g ?? group) : armOf(i)).add(lobe);
        }
      });
    }

    // Net dipole arrow (towards δ−)
    const net = dipole ? dipoleArrow(molecule) : null;
    /** An arrow `wide` times as thick as a bond; `put` lays it from one point to another. */
    const makeArrow = (material: THREE.Material, wide: number, order = 0) => {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(cylGeo, material);
      const head = new THREE.Mesh(coneGeo, material);
      shaft.renderOrder = order;
      head.renderOrder = order;
      g.add(shaft, head);
      group.add(g);
      const along = new THREE.Vector3();
      return (from: THREE.Vector3, to: THREE.Vector3) => {
        along.subVectors(to, from);
        const length = along.length();
        g.visible = length > 1e-3;
        if (!g.visible) return;
        g.position.copy(from);
        g.quaternion.setFromUnitVectors(UP, along.divideScalar(length));
        const k = Math.min(1, length / (1.8 * ARROW_HEAD));
        shaft.scale.set(wide, length - ARROW_HEAD * k, wide);
        shaft.position.y = shaft.scale.y / 2;
        head.scale.setScalar(k);
        head.position.y = length - (ARROW_HEAD * k) / 2;
      };
    };
    const putNet = net ? makeArrow(mat(token('--chart-4') || '#d55e00'), 0.5) : null;

    // The polarity lesson: a shared pair on every bond, then the bond dipoles (drawn over the balls).
    const parts = polarityColors ? moments(molecule) : [];
    const ends = polarityColors ? chain(molecule) : [];
    // One scale for all, as long as every arrow stays within its bond: lengths compare as Δχ do.
    const bondOf = (k: number | null) => {
      const b = k === null ? undefined : molecule.bonds[k];
      const [A, B] = [b && molecule.atoms[b.a], b && molecule.atoms[b.b]];
      return A && B
        ? { mid: v(A.xyz).lerp(v(B.xyz), 0.5), room: v(A.xyz).distanceTo(v(B.xyz)) * 0.9 }
        : { mid: new THREE.Vector3(), room: 1 };
    };
    const scale = Math.min(...parts.map((p) => bondOf(p.bond).room / Math.max(1e-9, p.v.length())));
    const cloudMat = polarityColors
      ? mat(token('--chart-3') || '#009e73', { transparent: true, depthWrite: false })
      : null;
    const clouds = !cloudMat
      ? []
      : molecule.bonds.flatMap((b, k) => {
          const [A, B] = [molecule.atoms[b.a], molecule.atoms[b.b]];
          if (!A || !B) return [];
          const p = v(A.xyz);
          const along = v(B.xyz).sub(p);
          const mesh = new THREE.Mesh(sphereGeo, cloudMat);
          mesh.scale.set(CLOUD.r, along.length() * 0.42, CLOUD.r);
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
          group.add(mesh);
          const part = parts.find((m) => m.bond === k)?.v ?? new THREE.Vector3();
          const shift = Math.min(CLOUD.max, part.length() * CLOUD.lean) * along.length();
          return [
            {
              mesh,
              mid: p.addScaledVector(along, 0.5),
              lean: part.clone().normalize().multiplyScalar(shift),
            },
          ];
        });
    const partMat = polarityColors
      ? mat(token('--chart-1') || '#0072b2', { depthTest: false, transparent: true })
      : null;
    const arrows = !partMat
      ? []
      : parts.map(({ v: part, bond }, i) => {
          const { mid } = bondOf(bond);
          const half = part.clone().multiplyScalar(scale / 2);
          const start = mid.clone().sub(half);
          const tip = mid.clone().add(half);
          return {
            put: makeArrow(partMat, 0.35, 2),
            start,
            tip,
            end: ends[i] ?? { from: start, to: tip },
          };
        });
    const still = new THREE.Quaternion();
    const [a0, a1] = [new THREE.Vector3(), new THREE.Vector3()];
    viewer.pose = (p) => {
      for (const { g, from } of [...arms.values(), ...lobes]) {
        g.quaternion.copy(from).slerp(still, p.open);
        g.position.copy(hub).sub(a0.copy(hub).applyQuaternion(g.quaternion));
      }
      for (const c of clouds) c.mesh.position.copy(c.mid).addScaledVector(c.lean, p.lean);
      if (cloudMat) cloudMat.opacity = 0.5 * (1 - p.dipoles);
      for (const c of clouds) c.mesh.visible = p.dipoles < 1;
      // First each arrow goes to its place in the chain, then the sum grows from its tail.
      const move = Math.min(1, p.sum / 0.65);
      const total = Math.max(0, (p.sum - 0.65) / 0.35);
      // A single dipole is the sum itself: it turns into it.
      if (partMat) partMat.opacity = arrows.length === 1 ? 1 - total : 1;
      for (const w of arrows) {
        a0.lerpVectors(w.start, w.end.from, move);
        a1.lerpVectors(w.tip, w.end.to, move);
        w.put(a0, a1.lerpVectors(a0, a1, p.dipoles));
      }
      if (net) putNet?.(net.start, a1.copy(net.start).addScaledVector(net.dir, net.length * total));
      viewer.request();
    };
    viewer.pose(poseRef.current);

    // The camera: the molecule, its lone pairs and its arrow between the chips over the canvas.
    const points = subjectPoints(molecule, { lonePairs: showLp, dipole });
    const shown = `${showLp ? 'lp' : ''}${dipole ? 'dip' : ''}`;
    viewer.fit = (turned) => {
      const view = turned
        ? camera.position.clone().sub(controls.target)
        : openingView(molecule, showLp);
      const f = frameBetweenChips(camera, host, points, view);
      controls.minDistance = f.distance * 0.3;
      controls.maxDistance = f.distance * 4;
      controls.target.copy(f.target);
      camera.position.copy(f.position);
      controls.update();
    };
    const saved = viewRef.current?.id === molecule.id ? viewRef.current : null;
    if (saved) {
      camera.position.copy(saved.pos);
      controls.target.copy(saved.target);
    }
    viewer.touched = saved?.touched ?? false;
    viewer.fit(viewer.touched);
    // Only what is picked or labelled changed: the learner's own zoom and place stay too.
    if (saved?.touched && saved.shown === shown) {
      camera.position.copy(saved.pos);
      controls.target.copy(saved.target);
      controls.update();
    }

    // HTML labels, positioned after each render.
    labelHost.replaceChildren();
    const signs = polarityColors ? partialSigns(molecule) : [];
    const pickedBond = selectedBond === null ? undefined : molecule.bonds[selectedBond];
    const picked = [...selectedAtoms, ...(pickedBond ? [pickedBond.a, pickedBond.b] : [])];
    const labelEls = molecule.atoms.map((a, i) => {
      const el = document.createElement('span');
      el.className = 'mol-viewer__label';
      const delta = signs[i] ? ` δ${signs[i]}` : '';
      const charge = a.charge ? (a.charge > 0 ? '+' : '−') : '';
      writeAtomLabel(el, {
        el: a.el,
        charge,
        ...(numbered ? { number: i + 1 } : {}),
        after: delta,
      });
      el.hidden = !labels || (a.el === 'H' && molecule.atoms.length > 12 && !picked.includes(i));
      labelHost.appendChild(el);
      return el;
    });
    const tmp = new THREE.Vector3();
    viewer.placeLabels = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      const boxes = atomMeshes.map((m, i) => {
        const el = labelEls[i];
        if (!el || el.hidden) return null;
        m.getWorldPosition(tmp).project(camera);
        // Behind the camera: hidden, and it must not hide a visible label.
        if (tmp.z >= 1) {
          el.style.opacity = '0';
          return null;
        }
        return {
          x: ((tmp.x + 1) / 2) * w,
          y: ((1 - tmp.y) / 2) * h,
          w: el.offsetWidth,
          h: el.offsetHeight,
          z: tmp.z,
        };
      });
      const show = visibleLabels(boxes);
      boxes.forEach((b, i) => {
        const el = labelEls[i];
        if (!el || !b) return;
        el.style.transform = `translate(${b.x}px, ${b.y}px) translate(-50%, -50%)`;
        el.style.opacity = show[i] ? '1' : '0';
      });
    };

    viewer.request();
    return () => {
      viewer.pose = () => undefined;
      viewRef.current = {
        id: molecule.id,
        shown,
        pos: camera.position.clone(),
        target: controls.target.clone(),
        touched: viewer.touched,
      };
      scene.remove(group);
      labelHost.replaceChildren();
    };
  }, [
    molecule,
    showLp,
    labels,
    dipole,
    selectedAtoms,
    selectedBond,
    polarityColors,
    numbered,
    tier,
    theme,
  ]);

  useEffect(() => {
    viewerRef.current?.pose({ open, lean, dipoles, sum });
  }, [open, lean, dipoles, sum]);

  if (failed) return <NoWebgl />;
  return (
    <div className="mol-viewer" role="img" aria-label={props.ariaLabel}>
      <div ref={hostRef} className="mol-viewer__gl" />
      <div ref={labelRef} className="mol-viewer__labels" aria-hidden="true" />
    </div>
  );
}
