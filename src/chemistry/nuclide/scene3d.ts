/**
 * The 3D scene of "Thành phần của nguyên tử" (three.js, on the biology scene kit): the atom of
 * `atom3d` — protons --chart-4, neutrons --chart-3, electrons --chart-1 (the 2D picture's
 * colours). The nucleons lie packed, darker the deeper they lie; the electrons are small points of
 * light in one soft cloud (no orbits, no shells). The protons' "+" face the camera. `tick` lets
 * all of them stir a little at first, then the picture rests. Not to scale: only the counts mean
 * anything.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { jitter } from '@/physics/common/jitter';
import { VIEW_FOV } from '@/ui/three/camera';
import { withEdgeShade } from '@/ui/three/relief';
import type { Atom3D, Vec3 } from './atom3d';

export interface AtomScene extends Bio3DScene {
  state(): { protons: number; neutrons: number; electrons: number };
}

/** Drawn radius of an electron and of its glow (a nucleon's is ½): an illustration. */
export const ELECTRON_R = 0.13;
export const GLOW_R = 0.5;
/**
 * The first stirring (illustration), as this lesson has no time bar: how long (s), how far the
 * nucleons tremble and the electrons wander about their places (world units).
 */
export const STIR_FOR = 8;
const TREMBLE = 0.035;
const WANDER = 0.22;

/** Radius of the outermost electron drawn (0 without any). */
const cloudReach = (atom: Atom3D) => Math.max(0, ...atom.electrons.map((p) => Math.hypot(...p)));
/** Radius of one puff of the electrons' cloud; the outermost puffs sit this far past the electrons. */
const puffR = (atom: Atom3D) => 1.2 + 0.2 * atom.R;
const PUFF_PAST = 0.3;
/** Where the cloud ends for the eye: every electron lies well inside it. */
export const cloudRadius = (atom: Atom3D) =>
  atom.electrons.length ? cloudReach(atom) + PUFF_PAST + 0.45 * puffR(atom) : 0;

/**
 * What the camera keeps in view: the nucleus, every electron drawn with its glow and their cloud
 * (not the shell they were spread in), so a light atom with a few electrons fills the stage.
 */
export function outline(atom: Atom3D): Vec3[] {
  const r = Math.max(atom.R + 0.5, cloudRadius(atom));
  const pts: Vec3[] = [
    [r, 0, 0],
    [-r, 0, 0],
    [0, r, 0],
    [0, -r, 0],
    [0, 0, r],
    [0, 0, -r],
  ];
  for (const p of atom.electrons) {
    const k = 1 + GLOW_R / (Math.hypot(...p) || 1);
    pts.push([p[0] * k, p[1] * k, p[2] * k]);
  }
  return pts;
}

/** Half length and half width of a proton's "+", and how far from the centre it stands (ball: ½). */
const PLUS = { arm: 0.23, bar: 0.055, at: 0.51 } as const;

/** A flat "+" facing +z. */
function plusGeometry(): THREE.BufferGeometry {
  const { arm: a, bar: b } = PLUS;
  const corners = [
    [b, b],
    [b, a],
    [-b, a],
    [-b, b],
    [-a, b],
    [-a, -b],
    [-b, -b],
    [-b, -a],
    [b, -a],
    [b, -b],
    [a, -b],
    [a, b],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.ShapeGeometry(new THREE.Shape(corners));
}

/** A round spot that fades to nothing at its edge (white; the material gives the colour). */
function softSpot(kit: SceneKit): THREE.DataTexture {
  const n = 64;
  const px = new Uint8Array(4 * n * n).fill(255);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const d = Math.min(1, Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2));
      px[4 * (n * j + i) + 3] = Math.round(255 * (1 - d) ** 2 * (1 + 2 * d));
    }
  const map = kit.keep(new THREE.DataTexture(px, n, n));
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** three.js sizes points as seen through a 90° lens; the view's is narrower. */
const LENS = 1 / Math.tan((VIEW_FOV * Math.PI) / 360);
/** Puffs of the electrons' cloud: large, faint and overlapping, so none reads as a particle. */
const PUFFS = 90;

export function buildAtomScene(
  kit: SceneKit,
  o: {
    atom: Atom3D;
    /** The first stirring is over: no more frames are needed. */
    onRest?: () => void;
  },
): AtomScene {
  const { atom } = o;
  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const shade = new THREE.Color();
  const kinds = {
    protons: atom.nucleons.filter((_, i) => atom.proton[i]),
    neutrons: atom.nucleons.filter((_, i) => !atom.proton[i]),
    electrons: atom.electrons,
  };
  const { protons, electrons } = kinds;
  // Light reaches the nucleons on top; between them the ball is dark.
  const deep = Math.max(1e-9, atom.R - 0.5);
  const lit = (p: Vec3) =>
    atom.nucleons.length < 5 ? 1 : 0.34 + 0.66 * (Math.hypot(...p) / deep) ** 3;
  // A few large balls are round also from near; many small ones need fewer sides each.
  const crowd = atom.nucleons.length;
  const ball = kit.sphere(crowd < 16 ? 2 : crowd > 60 && kit.tier !== 'high' ? 0.7 : 1);
  const group = (pts: Vec3[], color: string, size: number, name: string) => {
    if (!pts.length) return null;
    const nucleon = size > ELECTRON_R;
    const mat = kit.own(
      new THREE.MeshStandardMaterial({
        color: kit.color(color),
        roughness: 0.34,
        ...(nucleon ? {} : { emissive: kit.color(color), emissiveIntensity: 0.45 }),
      }),
    );
    if (nucleon) withEdgeShade(mat, { strength: 0.5, power: 2.2 });
    const mesh = kit.instanced(ball, mat, pts.length);
    mesh.name = name;
    if (nucleon) pts.forEach((p, i) => mesh.setColorAt(i, shade.setScalar(lit(p))));
    return { mesh, pts, size };
  };
  const nucleons = [
    group(kinds.protons, '--chart-4', 0.5, 'atom-protons'),
    group(kinds.neutrons, '--chart-3', 0.5, 'atom-neutrons'),
  ];
  const dots = group(electrons, '--chart-1', ELECTRON_R, 'atom-electrons');

  // The electrons' glow and their one soft cloud (illustration; nothing without electrons).
  const glowAt = new Float32Array(3 * electrons.length);
  const spots = (at: Float32Array, size: number, opacity: number, name: string, order: number) => {
    const g = kit.geometry(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const mesh = new THREE.Points(
      g,
      kit.own(
        new THREE.PointsMaterial({
          color: kit.color('--chart-1'),
          map: spot,
          size: size * LENS,
          opacity,
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.raycast = () => undefined;
    kit.scene.add(mesh);
    return g;
  };
  const spot = softSpot(kit);
  let glow: THREE.BufferGeometry | null = null;
  if (electrons.length) {
    const puffs = new Float32Array(3 * PUFFS);
    const near = atom.R + 0.7;
    const wide = cloudReach(atom) + PUFF_PAST - near;
    for (let k = 0; k < PUFFS; k++) {
      // Even over the sphere (golden spiral) and in depth, denser outwards where the electrons are.
      const w = 1 - (2 * k + 1) / PUFFS;
      const r = near + wide * Math.sqrt((k * Math.SQRT2) % 1);
      const a = k * Math.PI * (3 - Math.sqrt(5));
      const flat = Math.sqrt(1 - w * w);
      puffs.set([r * flat * Math.cos(a), r * w, r * flat * Math.sin(a)], 3 * k);
    }
    // As many puffs in a small cloud lie closer together: each a little fainter there.
    const faint = 0.06 * Math.min(1, cloudReach(atom) / 3.8);
    spots(puffs, 2 * puffR(atom), faint, 'atom-cloud', 1);
    glow = spots(glowAt, 2 * GLOW_R, 0.7, 'atom-glow', 2);
  }

  let clock = 0;
  /** Where the i-th particle of a group is now, `far` at most from its place. */
  const stir = (p: Vec3, far: number, i: number, salt: number, rate: number) =>
    v.set(
      p[0] + far * Math.sin(rate * clock + 6.28 * jitter(i, salt)),
      p[1] + far * Math.sin(1.13 * rate * clock + 6.28 * jitter(i, salt + 1)),
      p[2] + far * Math.sin(0.91 * rate * clock + 6.28 * jitter(i, salt + 2)),
    );
  const draw = () => {
    // It swells and fades: every particle at its own place before and after.
    const swell = Math.sin((Math.PI * clock) / STIR_FOR);
    for (let k = 0; k < nucleons.length; k++) {
      const g = nucleons[k];
      if (!g) continue;
      s.setScalar(g.size);
      for (let i = 0; i < g.pts.length; i++) {
        const p = g.pts[i];
        if (p) g.mesh.setMatrixAt(i, m4.compose(stir(p, TREMBLE * swell, i, 10 * k, 7), one, s));
      }
      g.mesh.instanceMatrix.needsUpdate = true;
    }
    if (!dots) return;
    s.setScalar(dots.size);
    for (let i = 0; i < dots.pts.length; i++) {
      const p = dots.pts[i];
      if (!p) continue;
      stir(p, WANDER * swell, i, 30, 1.9).toArray(glowAt, 3 * i);
      dots.mesh.setMatrixAt(i, m4.compose(v, one, s));
    }
    dots.mesh.instanceMatrix.needsUpdate = true;
    if (glow) (glow.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };
  draw();

  // The "+" of the 2D picture: one on each proton, on the side turned to the camera.
  if (protons.length) {
    const plus = kit.instanced(
      kit.geometry(plusGeometry()),
      kit.own(
        new THREE.MeshBasicMaterial({
          color: kit.color('--place-paint-white'),
          toneMapped: false,
        }),
      ),
      protons.length,
    );
    plus.name = 'atom-plus';
    const eye = new THREE.Vector3();
    const facing = new THREE.Quaternion();
    const unit = new THREE.Vector3(1, 1, 1);
    const toEye = new THREE.Vector3();
    protons.forEach((p, i) => plus.setColorAt(i, shade.setScalar(Math.sqrt(lit(p)))));
    // Before each picture (it follows the camera, and the proton while that trembles).
    kit.scene.onBeforeRender = (_renderer, _scene, camera) => {
      eye.setFromMatrixPosition(camera.matrixWorld);
      facing.setFromRotationMatrix(camera.matrixWorld);
      for (let i = 0; i < protons.length; i++) {
        nucleons[0]?.mesh.getMatrixAt(i, m4);
        v.setFromMatrixPosition(m4);
        toEye.subVectors(eye, v).setLength(PLUS.at);
        plus.setMatrixAt(i, m4.compose(v.add(toEye), facing, unit));
      }
      plus.instanceMatrix.needsUpdate = true;
    };
  }
  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: Math.max(atom.reach + 0.5, cloudRadius(atom)),
      points: outline(atom),
    },
    tick: (dt) => {
      if (clock >= STIR_FOR) return;
      clock = Math.min(STIR_FOR, clock + Math.min(dt, 0.05));
      draw();
      if (clock === STIR_FOR) o.onRest?.();
    },
    state: () => ({
      protons: protons.length,
      neutrons: kinds.neutrons.length,
      electrons: electrons.length,
    }),
  };
}
