/**
 * The three.js scene of the diffusion half of "Khuếch tán & thẩm thấu" in 3D: a two-chamber glass
 * tank on a dark holder — walls with a thickness, water in each compartment (widths V₁ : V₂) tinted
 * by its concentration — split by a fibrous membrane sheet clamped in a steel frame, with `pores`
 * real channels (a collar on each face and a lined wall), and the solute particles (the particle
 * recipe's cube) on the side the model puts them, crossing only through a channel
 * (`diffusionLayout.ts`). On High, faint small water dots wander in both compartments
 * (illustration, never counted). `setFrame` allocates nothing; one SceneKit owns every geometry
 * and material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityTier } from '@/perf/tiers';
import { viewBasis } from '@/ui/three/camera';
import { mixLinear } from '@/ui/three/color';
import { drawStats, type DrawStats } from '@/ui/three/drawStats';
import { roundedBox } from '@/ui/three/materials';
import { visibleHits } from '@/ui/three/pick';
import type { TagLayer } from '@/ui/three/tagLayer';
import { NEUTRAL, SceneKit } from '../../view3d/kit';
import { ROLES, structureColor } from '../../view3d/palette';
import {
  addGlassTank,
  addStandShadow,
  castMetal,
  prismGeometry,
} from '../../view3d/primitives/glassTank';
import {
  fibrousMembrane,
  liquidSurface,
  particleMaterial,
  roundedPlane,
  waterLine,
  waterLineGeometry,
} from '../../view3d/recipes';
import { VIEW_DIR } from './camera';
import type { TransportPart, TransportSelection } from './components';
import type { DiffusionFrame, DiffusionModel3D } from './diffusion';
import {
  BOX,
  brownianWalks,
  diffusionPlan,
  knotOf,
  particleAt,
  placeIn,
  waterSplit,
  walkAt,
  type DiffusionPlan,
  type Vec3,
} from './diffusionLayout';

export interface SceneOptions {
  tier: QualityTier;
  /** Sphere segments of the tier. */
  segments: number;
  /** Reads a CSS colour token. */
  token: (name: string) => string;
  /** Shadow maps onto the base (High tier on a discrete GPU). */
  shadows?: boolean;
  /** Fill and rim lights, lit back faces of see-through shells (off with software WebGL). */
  accents?: boolean;
}

export interface LabelAnchor {
  id: TransportPart;
  point: Vec3;
}

/** Words of the tags over the picture (from the view, localized). */
export interface TagText {
  /** "112 hạt". */
  count: (n: number) => string;
  /** "Δh = 2,6 cm". */
  dh: (cm: number) => string;
  /** A ruler tick, "10" (the ruler's name says cm). */
  tick: (cm: number) => string;
}

export interface DiffusionScene {
  readonly mode: 'diffusion';
  readonly kit: SceneKit;
  readonly scene: THREE.Scene;
  readonly plan: DiffusionPlan;
  /** Shows a moment of the model; `jitter` false freezes the Brownian walk. No allocation. */
  setFrame(frame: DiffusionFrame, jitter: boolean): void;
  setSelection(sel: TransportSelection | null): void;
  pick(ray: THREE.Raycaster): TransportSelection | null;
  /** Where a picked thing is now (camera focus, tests), or null when it is not drawn. */
  focusPoint(sel: TransportSelection): Vec3 | null;
  /** Points the camera must show. */
  framePoints(): Vec3[];
  labelAnchors(): LabelAnchor[];
  tags(layer: TagLayer, text: TagText): void;
  /** Particles drawn left and right of the membrane now (counted from their places). */
  sides(): { left: number; right: number };
  /** Faint water dots drawn (High only; illustration, never counted). */
  waterDots(): number;
  drawStats(): DrawStats;
  dispose(): void;
}

/**
 * The tank around the compartments (scene units): the glass's outer face beyond the liquid, its
 * thickness and corner, room above the liquid, the membrane frame's width and half thickness, and
 * how far the holder reaches out.
 */
export const TANK = {
  outer: 0.18,
  wall: 0.13,
  corner: 0.3,
  headroom: 0.5,
  frame: 0.32,
  frameHx: 0.24,
  margin: 0.45,
} as const;

/** How dense the water looks on its far sides, at the bottom and at the surface. */
export const LIQUID_DEPTH = { bottom: 0.85, top: 0.5 } as const;
/** How far the water turns to the solute's colour at the run's highest starting concentration. */
const TINT = 0.7;

/** Radius of the water line along each compartment's surface. */
export const WATER_LINE_R = 0.05;

/** Faint water dots on High (illustration) and their radius. */
export const WATER_DOTS = 160;
const WATER_DOT_R = 0.06;

/** The dot that ends a name's line, about this wide on the opening view (scene units). */
const DOT_R = 0.2;

/** A shape in the membrane's plane (X = −z, Y = y) with a round hole per pore. */
function membraneGeometry(plan: DiffusionPlan, seg: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-BOX.hz, -BOX.hy);
  s.lineTo(BOX.hz, -BOX.hy);
  s.lineTo(BOX.hz, BOX.hy);
  s.lineTo(-BOX.hz, BOX.hy);
  s.closePath();
  for (const p of plan.layout.pores) {
    const h = new THREE.Path();
    h.absarc(-p.z, p.y, BOX.poreR, 0, 2 * Math.PI, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 2 * BOX.mh,
    bevelEnabled: false,
    curveSegments: Math.max(8, Math.round(seg / 2)),
  });
  // Extrusion along +z of the shape → along x of the scene, centred on the membrane.
  g.translate(0, 0, -BOX.mh);
  g.rotateY(Math.PI / 2);
  g.translate(plan.layout.xm, 0, 0);
  g.computeBoundingSphere();
  return g;
}

/**
 * One compartment's water, x in [−1, 1]: its floor and its walls seen from inside, so the tint lies
 * behind the particles. Without the side at the membrane (`open`: +1 or −1): it would veil the
 * pores and the other side.
 */
function liquidGeometry(open: -1 | 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(2, 2 * BOX.hy, 2 * BOX.hz);
  const from = Array.from(g.getIndex()?.array ?? []);
  const index: number[] = [];
  // Six indices a face, in the order +x, −x, +y, −y, +z, −z; turned to face inwards.
  for (let k = 0; k < from.length; k += 3) {
    const face = Math.floor(k / 6);
    if (face === (open > 0 ? 0 : 1) || face === 2) continue;
    index.push(from[k] ?? 0, from[k + 2] ?? 0, from[k + 1] ?? 0);
  }
  g.setIndex(index);
  g.clearGroups();
  const y = g.getAttribute('position');
  const rgba = new Float32Array(y.count * 4).fill(1);
  for (let i = 0; i < y.count; i++)
    rgba[4 * i + 3] = y.getY(i) > 0 ? LIQUID_DEPTH.top : LIQUID_DEPTH.bottom;
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  return g;
}

/** A box from its centre and half sizes. */
const block = (x: number, y: number, z: number, hx: number, hy: number, hz: number) =>
  new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz).translate(x, y, z);

export function buildDiffusionScene(m: DiffusionModel3D, o: SceneOptions): DiffusionScene {
  const plan = diffusionPlan(m);
  const lay = plan.layout;
  const kit = new SceneKit({
    tier: o.tier,
    segments: o.segments,
    maxParticles: Math.max(1, m.total),
    token: o.token,
    // No refraction: the particles behind the glass are data and keep their colour.
    shadows: o.shadows ?? false,
    accents: o.accents ?? true,
  });
  const { scene } = kit;
  const high = kit.tier === 'high';
  const nPores = lay.pores.length;
  const tok = (name: string) => kit.color(name);

  // ── Materials (theme tokens; the palette's roles and structures) ────────────────────
  const ink = tok('--text');
  const membraneColor = structureColor(tok, 'membrane');
  const membraneMat = fibrousMembrane(kit, { opacity: 0.66, repeat: [1.6, 0.22] });
  // Pore rims: the membrane's colour drawn towards the text colour (contrast on both themes); the
  // linings are dark on both, so each hole reads as a channel through the sheet.
  const rimMat = kit.solid(mixLinear(membraneColor, ink, 0.6), { roughness: 0.45 });
  const liningMat = kit.solid(mixLinear(membraneColor, tok('--place-ink'), 0.75), {
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const cast = castMetal(kit);
  const steel = kit.solid(tok('--place-steel'), { roughness: 0.32, metalness: 0.7 });
  // The frame a shade darker than the tray, to stand out on the pale stage.
  const frameMat = kit.solid(mixLinear(tok('--place-steel'), tok('--place-ink'), 0.4), {
    roughness: 0.35,
    metalness: 0.8,
  });
  const soluteMat = particleMaterial(kit, 'solute');
  const haloMat = kit.glass(tok('--stage-accent'), {
    opacity: 0.1,
    rim: { color: tok('--stage-accent'), alpha: 0.95, strength: 1, power: 1.6 },
  });
  const outlineMat = kit.own(
    new THREE.LineBasicMaterial({ color: tok('--stage-accent'), transparent: true, opacity: 0.95 }),
  );

  // ── Tank: glass walls with a thickness around both compartments ─────────────────────
  const cx = (lay.x0 + lay.x1) / 2;
  const hx = (lay.x1 - lay.x0) / 2;
  const glassHx = hx + TANK.outer;
  const glassHz = BOX.hz + TANK.outer;
  const glassTop = BOX.hy + TANK.headroom;
  const baseTop = -BOX.hy - TANK.outer;
  const glass = addGlassTank(kit, {
    hx: glassHx,
    hz: glassHz,
    r: TANK.corner,
    bottom: baseTop,
    floor: -BOX.hy - 0.02,
    top: glassTop,
    wall: TANK.wall,
    order: 5,
  });
  glass.body.position.x = glass.rim.position.x = cx;

  // ── Water: one body per compartment (pickable), a glossy surface and a water line on each
  const centreOf = (s: 1 | 2) => (s === 1 ? lay.x0 + lay.w1 / 2 : lay.x1 - lay.w2 / 2);
  const widthOf = (s: 1 | 2) => (s === 1 ? lay.w1 : lay.w2);
  const surfaceMat = kit.own(liquidSurface(kit).clone());
  surfaceMat.color.set(NEUTRAL);
  // A material each: every side has the tint of its own concentration.
  const waterMats = ([0, 1] as const).map(() =>
    kit.own(
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    ),
  );
  const compartment = (s: 1 | 2) => {
    const mesh = kit.mesh(
      kit.geometry(liquidGeometry(s === 1 ? 1 : -1)),
      waterMats[s - 1] ?? surfaceMat,
    );
    mesh.scale.x = widthOf(s) / 2;
    mesh.position.x = centreOf(s);
    // Behind all else that is see-through.
    mesh.renderOrder = -1;
    return mesh;
  };
  const comp1 = compartment(1);
  const comp2 = compartment(2);
  const surfaces = kit.instanced(kit.geometry(roundedPlane(1, 1, 0.06, 4)), surfaceMat, 2);
  surfaces.renderOrder = 3;
  surfaces.raycast = () => undefined;
  // Plain water is hardly tinted, so half a tint is a pale one, not a grey.
  const clear = new THREE.Color(mixLinear(structureColor(tok, 'liquid'), tok('--bg-stage'), 0.45));
  const deep = new THREE.Color(tok(ROLES.solute.token));
  const tint = new THREE.Color();
  const highest = Math.max(m.inputs.c1, m.inputs.c2);
  /** Side k's water takes the tint of concentration c. */
  function setTint(k: 0 | 1, c: number): void {
    tint.lerpColors(clear, deep, highest > 0 ? (TINT * c) / highest : 0);
    waterMats[k]?.color.copy(tint);
    surfaces.setColorAt(k, tint);
    if (surfaces.instanceColor) surfaces.instanceColor.needsUpdate = true;
  }
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  ([1, 2] as const).forEach((s, k) => {
    m4.compose(
      pos.set(centreOf(s), BOX.hy - 0.005, 0),
      rot.identity(),
      scl.set(widthOf(s) / 2 - 0.03, 1, BOX.hz - 0.03),
    );
    surfaces.setMatrixAt(k, m4);
  });
  surfaces.instanceMatrix.needsUpdate = true;
  // Where each surface meets the glass: one thin line round each compartment (one merged mesh,
  // not pickable), the liquid's colour drawn towards the text colour (`waterLine`, both
  // themes). Its two loops show the compartments' widths V₁ : V₂ even where the liquid is faint.
  const lineParts = ([1, 2] as const).map((s) =>
    waterLineGeometry(widthOf(s) / 2 - 0.03, BOX.hz - 0.03, 0.12, WATER_LINE_R).translate(
      centreOf(s),
      BOX.hy - 0.005,
      0,
    ),
  );
  const waterLines = kit.mesh(kit.geometry(mergeGeometries(lineParts)), waterLine(kit));
  for (const g of lineParts) g.dispose();
  waterLines.renderOrder = 3;
  waterLines.raycast = () => undefined;

  // ── The holder (a steel tray on a dark block with feet) and the membrane's frame ─────
  const slab = (out: number, y0: number, y1: number) =>
    prismGeometry(
      kit,
      { hx: glassHx + out, hz: glassHz + out, r: TANK.corner + out },
      baseTop + y0,
      baseTop + y1,
    );
  const tray = kit.mesh(slab(0.2, -0.14, 0), steel);
  const holder = kit.mesh(slab(TANK.margin, -0.52, -0.14), cast);
  tray.position.x = holder.position.x = cx;
  const footY = baseTop - 0.62;
  const fw = TANK.frame;
  const fx = TANK.frameHx;
  // The frame runs round the membrane's edge (outside the water), through the glass walls and up
  // over the rim, like a clamp that holds the two halves together; it is apparatus.
  const frameTop = glassTop + 0.12;
  /** Four bars round an opening `gap` wider than the membrane, out to y0 … y1 and `wide` in z. */
  const ring = (y0: number, y1: number, gap: number, half: number, wide: number) => [
    block(lay.xm, (BOX.hy + gap + y1) / 2, 0, half, (y1 - BOX.hy - gap) / 2, BOX.hz + wide),
    block(lay.xm, (y0 - BOX.hy - gap) / 2, 0, half, (-BOX.hy - gap - y0) / 2, BOX.hz + wide),
    ...[-1, 1].map((s) =>
      block(
        lay.xm,
        (y0 + y1) / 2,
        s * (BOX.hz + (gap + wide) / 2),
        half,
        (y1 - y0) / 2,
        (wide - gap) / 2,
      ),
    ),
  ];
  const merged = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
    const mesh = kit.mesh(kit.geometry(mergeGeometries(parts)), mat);
    for (const g of parts) g.dispose();
    mesh.raycast = () => undefined;
    return mesh;
  };
  const bolts = [-1, 1].flatMap((z) =>
    [-0.92, 0, 0.92].map((y) =>
      new THREE.CylinderGeometry(0.085, 0.085, 2 * fx + 0.12, 10)
        .rotateZ(Math.PI / 2)
        .translate(lay.xm, y * BOX.hy, z * (BOX.hz + fw / 2)),
    ),
  );
  const frameMesh = merged([...ring(baseTop, frameTop, 0.05, fx, fw), ...bolts], frameMat);
  // A dark seal lines the frame's opening (a little inside the water's faces, or the two would
  // flicker); the holder's feet share its material.
  const sealAndFeet = merged(
    [
      ...ring(-BOX.hy - 0.1, BOX.hy + 0.1, -0.03, fx + 0.04, 0.1),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) =>
          new THREE.CylinderGeometry(0.42, 0.42, 0.2, 20).translate(
            cx + sx * (glassHx - 0.4),
            footY,
            sz * (glassHz - 0.4),
          ),
        ),
      ),
    ],
    cast,
  );
  for (const mesh of [tray, holder]) mesh.raycast = () => undefined;
  addStandShadow(
    kit,
    { hx: glassHx + TANK.margin, hz: glassHz + TANK.margin, r: TANK.corner + TANK.margin },
    footY - 0.11,
    2.4,
  ).position.x = cx;

  // ── Membrane sheet with round channels (pores: holes with rims and a lining) ────────
  const membrane = kit.mesh(kit.geometry(membraneGeometry(plan, kit.seg)), membraneMat);
  membrane.renderOrder = 4;
  const poreSides = Math.max(12, kit.seg);
  const ringGeo = kit.geometry(new THREE.TorusGeometry(BOX.poreR + 0.03, 0.07, 8, poreSides));
  const rims = kit.instanced(ringGeo, rimMat, 2 * nPores);
  const linings = kit.instanced(kit.cylinder(poreSides, true), liningMat, nPores);
  const faceX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const alongX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  lay.pores.forEach((p, k) => {
    for (const side of [-1, 1]) {
      pos.set(lay.xm + side * BOX.mh, p.y, p.z);
      m4.compose(pos, faceX, scl.set(1, 1, 1));
      rims.setMatrixAt(2 * k + (side < 0 ? 0 : 1), m4);
    }
    pos.set(lay.xm, p.y, p.z);
    m4.compose(pos, alongX, scl.set(BOX.poreR, 2 * BOX.mh, BOX.poreR));
    linings.setMatrixAt(k, m4);
  });
  for (const mesh of [rims, linings]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = mesh.count > 0;
  }

  // ── Solute particles ─────────────────────────────────────────────────────────────────
  const soluteGeo = kit.geometry(
    roundedBox(Math.max(8, Math.round(kit.seg / 2)), 6).scale(0.74, 0.74, 0.74),
  );
  const particles = kit.instanced(soluteGeo, soluteMat, Math.max(1, m.total));
  particles.count = m.total;
  /** Places now (x, y, z per particle) for picking, focus and counting. */
  const places = new Float32Array(m.total * 3);
  const at: Vec3 = [0, 0, 0];
  const unitAt: Vec3 = [0, 0, 0];
  const euler = new THREE.Euler();

  // ── Faint water dots (High only; illustration, never counted, never crossing) ───────
  const nWater = high ? WATER_DOTS : 0;
  const water1 = waterSplit(lay, nWater);
  const waterWalks = nWater > 0 ? brownianWalks(nWater, m.inputs.run + 31) : null;
  // The particle recipe's water colour (muted --chart-6) drawn halfway into the liquid's: faint
  // by colour, not by blending (opaque, diffuse, 20 faces: a dot a few pixels wide).
  const waterMat = kit.own(
    new THREE.MeshLambertMaterial({
      color: mixLinear(structureColor(tok, 'nucleus'), structureColor(tok, 'liquid'), 0.45),
    }),
  );
  const waterDots = kit.instanced(
    kit.geometry(new THREE.IcosahedronGeometry(1, 0)),
    waterMat,
    Math.max(1, nWater),
  );
  waterDots.count = nWater;
  waterDots.visible = nWater > 0;
  waterDots.raycast = () => undefined;

  // ── Shadow maps (High on a discrete GPU): particles and the frame onto the base ──────
  if (kit.groundShadows([cx, baseTop, 0], Math.hypot(glassHx, glassTop - baseTop, glassHz))) {
    tray.receiveShadow = true;
    holder.receiveShadow = true;
    for (const mesh of [frameMesh, sealAndFeet, particles]) mesh.castShadow = true;
  }

  // ── Selection: a halo (particle, pore) or an outline (compartment, membrane) ─────────
  const halo = kit.mesh(kit.sphere(), haloMat);
  halo.visible = false;
  halo.renderOrder = 8;
  const outlineBox = new THREE.BoxGeometry(1, 1, 1);
  const outline = new THREE.LineSegments(
    kit.geometry(new THREE.EdgesGeometry(outlineBox)),
    outlineMat,
  );
  outlineBox.dispose();
  outline.visible = false;
  scene.add(outline);

  let frame: DiffusionFrame | null = null;
  let selected: TransportSelection | null = null;

  function pointOf(sel: TransportSelection, out: THREE.Vector3): number | null {
    if (sel.kind === 'particle') {
      if (sel.index < 0 || sel.index >= m.total) return null;
      out.set(
        places[3 * sel.index] ?? 0,
        places[3 * sel.index + 1] ?? 0,
        places[3 * sel.index + 2] ?? 0,
      );
      return BOX.r * 2.4;
    }
    if (sel.kind === 'pore') {
      const p = lay.pores[sel.index];
      if (!p) return null;
      out.set(lay.xm, p.y, p.z);
      return BOX.poreR * 1.5;
    }
    if (sel.kind === 'membrane') {
      out.set(lay.xm, 0, 0);
      return BOX.hy;
    }
    if (sel.kind === 'compartment') {
      out.set(centreOf(sel.side), 0, 0);
      return Math.max(widthOf(sel.side), BOX.hy * 2) / 2;
    }
    return null;
  }

  const haloAt = new THREE.Vector3();
  function placeSelection(): void {
    halo.visible = false;
    outline.visible = false;
    if (!selected) return;
    if (selected.kind === 'particle' || selected.kind === 'pore') {
      const r = pointOf(selected, haloAt);
      if (r === null) return;
      halo.position.copy(haloAt);
      halo.scale.setScalar(r);
      halo.visible = true;
      return;
    }
    if (selected.kind === 'compartment') {
      outline.position.set(centreOf(selected.side), 0, 0);
      outline.scale.set(widthOf(selected.side), 2 * BOX.hy, 2 * BOX.hz).multiplyScalar(1.01);
      outline.visible = true;
    } else if (selected.kind === 'membrane') {
      outline.position.set(lay.xm, 0, 0);
      outline.scale.set(2 * BOX.mh * 1.6, 2 * BOX.hy * 1.01, 2 * BOX.hz * 1.01);
      outline.visible = true;
    }
  }

  function setFrame(f: DiffusionFrame, jitter: boolean): void {
    frame = f;
    for (let j = 0; j < m.total; j++) {
      particleAt(plan, f, j, jitter, at);
      places[3 * j] = at[0];
      places[3 * j + 1] = at[1];
      places[3 * j + 2] = at[2];
      pos.set(at[0], at[1], at[2]);
      // A fixed tilt per particle (illustration): the cubes do not all line up.
      rot.setFromEuler(euler.set(j * 1.37, j * 0.71, j * 0.29));
      m4.compose(pos, rot, scl.setScalar(BOX.r));
      particles.setMatrixAt(j, m4);
    }
    particles.instanceMatrix.needsUpdate = true;
    // Without a pore nothing crosses on the picture, so the tints stay with the particles.
    setTint(0, m.blocked ? m.inputs.c1 : f.c1);
    setTint(1, m.blocked ? m.inputs.c2 : f.c2);
    particles.boundingSphere = null;
    particles.visible = m.total > 0;
    if (waterWalks) {
      const knot = jitter ? knotOf(m, f.t) : 0;
      rot.identity();
      for (let j = 0; j < nWater; j++) {
        walkAt(waterWalks, j, knot, unitAt);
        placeIn(lay, j < water1 ? 1 : 2, unitAt, at);
        m4.compose(pos.set(at[0], at[1], at[2]), rot, scl.setScalar(WATER_DOT_R));
        waterDots.setMatrixAt(j, m4);
      }
      waterDots.instanceMatrix.needsUpdate = true;
      waterDots.boundingSphere = null;
    }
    placeSelection();
  }

  // ── Picking: particles and pores first, then the membrane, then a compartment ───────
  const pickables: THREE.Object3D[] = [particles, linings, rims, membrane, comp1, comp2];
  /** The pore whose open middle the ray goes through (it hits nothing there), or −1. */
  function openPore(ray: THREE.Ray): number {
    const far = (lay.xm - ray.origin.x) / ray.direction.x;
    if (!(far > 0)) return -1;
    ray.at(far, pos);
    return lay.pores.findIndex((p) => Math.hypot(pos.y - p.y, pos.z - p.z) < BOX.poreR);
  }
  function pick(ray: THREE.Raycaster): TransportSelection | null {
    // Parts placed since the last frame are where they are now.
    scene.updateMatrixWorld();
    const hits = visibleHits(ray, pickables, 0.01);
    const inner = hits.find(
      (h) => h.object === particles || h.object === linings || h.object === rims,
    );
    if (inner) {
      const id = inner.instanceId ?? -1;
      if (id < 0) return null;
      if (inner.object === particles) return id < m.total ? { kind: 'particle', index: id } : null;
      const k = inner.object === rims ? Math.floor(id / 2) : id;
      return k < nPores ? { kind: 'pore', index: k } : null;
    }
    const open = openPore(ray.ray);
    if (open >= 0) return { kind: 'pore', index: open };
    if (hits.some((h) => h.object === membrane)) return { kind: 'membrane' };
    const box = hits.find((h) => h.object === comp1 || h.object === comp2);
    if (box) return { kind: 'compartment', side: box.object === comp1 ? 1 : 2 };
    return null;
  }

  /** The particle that is named: kept while it stays on its side, so the name does not jump. */
  let named = -1;
  const { right, up } = viewBasis(VIEW_DIR.diffusion);
  const seen = (j: number, axis: Vec3) =>
    (places[3 * j] ?? 0) * axis[0] +
    (places[3 * j + 1] ?? 0) * axis[1] +
    (places[3 * j + 2] ?? 0) * axis[2];
  /** How far beside its particle the name's dot sits: away from the membrane, clear of it. */
  const dotOffset = (f: DiffusionFrame) => (f.n2 > 0 ? 1 : -1) * (BOX.r + DOT_R);
  function particleToName(f: DiffusionFrame): number {
    // On the side nearest the viewer (side 2 when it holds any), never one crossing a pore: its
    // dot would sit on the membrane (UI-49).
    const ok = (j: number) => {
      const x = places[3 * j] ?? 0;
      return Math.abs(x - lay.xm) > BOX.mh + 2 * BOX.r && x > lay.xm === f.n2 > 0;
    };
    if (named >= 0 && ok(named)) return named;
    // The one whose dot stands farthest from every other particle as the view opens.
    named = -1;
    let most = -Infinity;
    for (let j = 0; j < m.total; j++) {
      if (!ok(j)) continue;
      const dot = seen(j, right) + dotOffset(f);
      let gap = Infinity;
      for (let k = 0; k < m.total; k++)
        if (k !== j)
          gap = Math.min(gap, Math.hypot(dot - seen(k, right), seen(j, up) - seen(k, up)));
      if (gap > most) {
        most = gap;
        named = j;
      }
    }
    return named;
  }

  function labelAnchors(): LabelAnchor[] {
    const out: LabelAnchor[] = [
      { id: 'compartment1', point: [lay.x0 + lay.w1 * 0.25, BOX.hy, BOX.hz] },
      // Half-way down its front: the top edge sat on the pore's leader (UI-49). In front of a
      // narrow side stands the membrane, seen from the right: then on its outer wall.
      {
        id: 'compartment2',
        point: lay.w2 < 4 ? [lay.x1, -BOX.hy * 0.5, 0] : [lay.x1 - lay.w2 * 0.25, 0, BOX.hz],
      },
      { id: nPores > 0 ? 'membrane' : 'sealed', point: [lay.xm, -BOX.hy * 0.8, BOX.hz] },
    ];
    const p = lay.pores[0];
    if (p) out.push({ id: 'pore', point: [lay.xm + BOX.mh, p.y - BOX.poreR, p.z] });
    const j = frame ? particleToName(frame) : -1;
    if (frame && j >= 0) {
      const off = dotOffset(frame);
      out.push({
        id: 'particle',
        point: [
          (places[3 * j] ?? 0) + off * right[0],
          (places[3 * j + 1] ?? 0) + off * right[1],
          (places[3 * j + 2] ?? 0) + off * right[2],
        ],
      });
    }
    return out;
  }

  function tags(layer: TagLayer, text: TagText): void {
    const f = frame;
    if (!f) return;
    for (const [s, n] of [
      [1, f.n1],
      [2, f.n2],
    ] as const) {
      const words = text.count(n);
      // Above the box's back top edge (its outline from above), not across it (UI-49).
      layer.add(words, centreOf(s), glassTop + 0.4, -BOX.hz, 'word', words.length);
    }
  }

  return {
    mode: 'diffusion',
    kit,
    scene,
    plan,
    setFrame,
    setSelection(sel) {
      selected = sel;
      placeSelection();
    },
    pick,
    focusPoint(sel) {
      const out = new THREE.Vector3();
      return pointOf(sel, out) === null ? null : [out.x, out.y, out.z];
    },
    framePoints() {
      const pts: Vec3[] = [];
      const reach = glassHx + TANK.margin;
      for (const x of [cx - reach, cx + reach])
        for (const y of [footY - 0.1, glassTop + 0.6])
          for (const z of [-glassHz, glassHz]) pts.push([x, y, z]);
      return pts;
    },
    labelAnchors,
    tags,
    sides() {
      let left = 0;
      for (let j = 0; j < m.total; j++) if ((places[3 * j] ?? 0) < lay.xm) left++;
      return { left, right: m.total - left };
    },
    waterDots: () => (waterDots.visible ? waterDots.count : 0),
    drawStats: () => drawStats(scene),
    dispose: () => {
      kit.dispose();
    },
  };
}
