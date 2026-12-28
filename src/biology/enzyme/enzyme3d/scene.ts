/**
 * The three.js scene of "Động học enzyme" in 3D: a glass cuvette with a liquid in it, standing in
 * a dark holder with a steel tray, and the representative enzymes — protein surfaces of ball-like
 * lumps in three seeded shapes, two lobes with a cleft between them, each with an active-site
 * socket cut for one substrate (a lock-and-key cartoon) and, for non- and uncompetitive inhibition,
 * a second binding site on its side — the substrate held in the pocket of ES and ESI complexes, the
 * inhibitor in the pocket (competitive EI) or at the second site (EI, ESI), a thin ring in the
 * role's colour around each occupied site, and the free substrate, product and inhibitor particles.
 *
 * Which enzyme is in which form and how many particles show come from the model (`binding.ts`,
 * `setFrame`); shapes, places, the liquid, the enzymes' sway, the particles' drift, a new product's
 * way out of a pocket and the close-up's turn "bind, change, release" (`setCycle`) are illustration
 * (`layout.ts`). Roles keep the palette's colour and shape cue (substrate sphere, product diamond,
 * inhibitor cube). `setFrame` and `setPhase` allocate nothing; one SceneKit owns every geometry and
 * material.
 */
import * as THREE from 'three';
import type { QualityTier } from '@/perf/tiers';
import { drawStats, type DrawStats } from '@/ui/three/drawStats';
import { solid } from '@/ui/three/materials';
import { withEdgeShade, withRelief } from '@/ui/three/relief';
import { pickFirst } from '@/ui/three/pick';
import type { TagLayer } from '@/ui/three/tagLayer';
import { NEUTRAL, SceneKit } from '../../view3d/kit';
import { rng } from '../../genetics/stats';
import { ROLES } from '../../view3d/palette';
import { shapeGeometry } from '../../view3d/primitives/classShape';
import {
  addGlassTank,
  addStandShadow,
  castMetal,
  liquidBackGeometry,
  prismGeometry,
} from '../../view3d/primitives/glassTank';
import {
  highlightIntensity,
  liquidBody,
  liquidSurface,
  particleMaterial,
  roundedPlane,
  waterLine,
  waterLineGeometry,
} from '../../view3d/recipes';
import type { Inhibition } from '../enzyme';
import {
  ENZYMES_DRAWN,
  PARTICLE_CAP,
  formsOf,
  holdsInhibitor,
  holdsSubstrate,
  type EnzymeForm,
  type EnzymeFrame,
} from './binding';
import { VIEW_DIR } from './camera';
import type { EnzymePart, EnzymeSelection } from './components';
import {
  ALLO_DIR,
  ENZYME_PLACES,
  I_PLACES,
  LAYOUT,
  SP_PLACES,
  particleAt,
  type Vec3,
} from './layout';

export interface EnzymeSceneOptions {
  tier: QualityTier;
  /** Sphere segments of the tier. */
  segments: number;
  /** The lesson's inhibition type (where an inhibitor binds, which enzymes show a second site). */
  kind: Inhibition;
  /** Reads a CSS colour token. */
  token: (name: string) => string;
  /** The picked enzyme's outline glows and blooms (High tier on a discrete GPU). */
  hdr?: boolean;
  /** The base gets shadow maps (High tier on a discrete GPU). */
  shadows?: boolean;
  /** Fill and rim lights, lit back faces of see-through shells (off with software WebGL). */
  accents?: boolean;
}

export interface EnzymeLabelAnchor {
  id: EnzymePart;
  point: Vec3;
}

/** Where the picture is seen from, and the least room between two names' dots (scene units). */
export interface EnzymeLook {
  eye: THREE.Vector3;
  gap: number;
}

export interface EnzymeDrawn {
  forms: EnzymeForm[];
  /** Substrate held in an active site (ES + ESI). */
  boundSubstrate: number;
  /** Inhibitor in an active site (competitive EI). */
  inhibitorInSite: number;
  /** Inhibitor at the second site (non-/uncompetitive EI + ESI). */
  inhibitorElsewhere: number;
  /** Second sites shown. */
  otherSites: number;
  particles: { S: number; P: number; I: number };
}

export interface EnzymeScene {
  readonly kit: SceneKit;
  readonly scene: THREE.Scene;
  /**
   * Shows a moment of the model (enzyme forms, particles); no allocation. `ease`: products new
   * since the last frame come out of the pocket of an ES complex (never ESI) over the next
   * moments of `setPhase` (illustration, only while the lesson plays).
   */
  setFrame(frame: EnzymeFrame, ease?: boolean): void;
  /**
   * Illustrative drift of the free particles and slow sway of the enzymes with what they hold (phase
   * in seconds of animation); no allocation.
   */
  setPhase(phase: number): void;
  /**
   * The close-up's enzyme shows its work in a loop while the phase runs: a substrate comes into the
   * pocket, changes, the product leaves (illustration; only an ES enzyme, no count changes). Its
   * ring and its "ES" names show only while its pocket is taken. An enzyme that becomes ES while it
   * plays starts with the binding (from ESI: with the substrate it holds already). `null` ends it:
   * every bound particle is back in its seat.
   */
  setCycle(enzyme: number | null): void;
  setSelection(sel: EnzymeSelection | null): void;
  pick(ray: THREE.Raycaster): EnzymeSelection | null;
  /** Where a picked thing is now (camera focus, tests), or null when it is not shown. */
  focusPoint(sel: EnzymeSelection): Vec3 | null;
  /** The form of each drawn enzyme now. */
  forms(): readonly EnzymeForm[];
  /**
   * What the names point at; `close`: only the parts of the close-up's enzyme. Each name's dot is on
   * a thing of its kind that `view` sees there, clear of the other dots; no such thing, no name.
   */
  labelAnchors(close?: number, view?: EnzymeLook): EnzymeLabelAnchor[];
  /** The picked enzyme's form over it ("ES", "EI"…; `name` gives the short names). */
  tags(layer: TagLayer, name: (f: EnzymeForm) => string): void;
  drawn(): EnzymeDrawn;
  drawStats(): DrawStats;
  dispose(): void;
}

const L = LAYOUT;
const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Half-angle where the socket ends: just before a ray from the enzyme's centre only touches it. */
const SOCKET_EDGE = 0.96 * Math.asin(L.socketR / L.socketAt);
/** Angle of a unit direction from the active site's axis (steady near 0, unlike `acos`). */
const fromSite = (x: number, y: number, z: number) => Math.atan2(Math.hypot(x, z), y);
const fromAllo = (x: number, y: number, z: number) =>
  Math.acos(clamp1(x * ALLO_DIR[0] + y * ALLO_DIR[1] + z * ALLO_DIR[2]));
/** The second site: its half-angle and depth (fraction of the radius). */
const ALLO = { half: 0.4, depth: 0.2 } as const;

/**
 * Radius of the enzyme's body (relative) in the unit direction (x, y, z) of its own frame, where
 * the active site points along +y: a socket there cut for one substrate (lock-and-key cartoon) with
 * steep walls, a cleft across it between two lobes and, when asked, a shallow second site at
 * ALLO_DIR.
 */
export function enzymeRadiusAt(x: number, y: number, z: number, otherSite: boolean): number {
  const theta = fromSite(x, y, z);
  const phi = Math.atan2(z, x);
  let r = 1 + 0.05 * Math.sin(3 * phi + 0.7) * Math.sin(theta) ** 2;
  // The cleft runs over the pocket and down both sides, between two lobes.
  r -= 0.17 * Math.exp(-((x / 0.3) ** 2)) * smooth(0.5, 0.95, theta) * smooth(2.5, 1.5, theta);
  r += 0.05 * smooth(0.5, 0.62, theta) * smooth(0.95, 0.7, theta);
  if (theta < L.notchHalf) {
    const c = L.socketAt;
    const at = Math.min(theta, SOCKET_EDGE);
    const socket =
      c * Math.cos(at) - Math.sqrt(Math.max(0, L.socketR ** 2 - (c * Math.sin(at)) ** 2));
    r = socket + (r - socket) * smooth(SOCKET_EDGE, L.notchHalf, theta);
  }
  if (otherSite) {
    const a = fromAllo(x, y, z);
    if (a < ALLO.half) r -= ALLO.depth * (1 - smooth(ALLO.half * 0.55, ALLO.half, a));
  }
  return r;
}

/**
 * Shade (0…1, multiplies the enzyme's colour) in the unit direction (x, y, z) of its own frame:
 * dark inside the active-site pocket, darker in the cleft and the second site, so the hollows read
 * at any angle (cartoon shading, like ambient occlusion).
 */
export function enzymeShadeAt(x: number, y: number, z: number, otherSite: boolean): number {
  const theta = fromSite(x, y, z);
  let c = 0.3 + 0.7 * smooth(SOCKET_EDGE * 0.7, L.notchHalf + 0.12, theta);
  c -= 0.2 * Math.exp(-((x / 0.26) ** 2)) * smooth(0.55, 0.9, theta) * smooth(2.4, 1.6, theta);
  if (otherSite) c *= 1 - 0.45 * (1 - smooth(ALLO.half * 0.4, ALLO.half * 1.1, fromAllo(x, y, z)));
  return Math.max(0.26, c);
}

/**
 * The ball-like lumps of the enzyme's surface, as on a space-filling picture of a protein
 * (illustration): height as a share of the radius, lumps on the whole surface, half-angle of one
 * lump (rad), seed, and how much darker the creases between them are.
 */
export const ENZYME_RELIEF = {
  amplitude: 0.12,
  lumps: 72,
  half: 0.4,
  seed: 23,
  crease: 0.62,
} as const;

/**
 * Where the lumps show (0…1): none in the active-site pocket and its rim, nor at the second site,
 * so a bound particle keeps its seat exactly where the binding layout puts it.
 */
export function enzymeReliefMask(x: number, y: number, z: number, otherSite: boolean): number {
  let m = smooth(L.notchHalf + 0.05, L.notchHalf + 0.35, fromSite(x, y, z));
  if (otherSite) m *= smooth(ALLO.half, ALLO.half + 0.2, fromAllo(x, y, z));
  return m;
}

/** Seeds of the three enzyme shapes (enzyme k takes shape k mod 3; illustration). */
export const ENZYME_SEEDS = [ENZYME_RELIEF.seed, 61, 97] as const;

/**
 * The enzyme's body (unit size, smooth, its hollows and creases darker): rings around the active
 * site, close together in the pocket; `seed` picks the lumps (never in the pocket or at the second
 * site).
 */
export function enzymeGeometry(
  segments: number,
  otherSite: boolean,
  seed: number = ENZYME_RELIEF.seed,
): THREE.BufferGeometry {
  const fine = segments > 16;
  const around = fine ? 64 : 26;
  // Angles of the rings from the active site: the socket, its steep wall, the rest of the body.
  const rings: number[] = [];
  const inSocket = fine ? 8 : 4;
  for (let i = 1; i <= inSocket; i++) rings.push((SOCKET_EDGE * i) / inSocket);
  rings.push((SOCKET_EDGE + L.notchHalf) / 2, L.notchHalf);
  const rest = fine ? 34 : 15;
  for (let i = 1; i < rest; i++) rings.push(L.notchHalf + ((Math.PI - L.notchHalf) * i) / rest);

  // Places of the lumps: spread evenly (a golden spiral), then pushed about; each a little larger
  // or smaller, lighter or darker.
  const rand = rng(seed);
  const n = ENZYME_RELIEF.lumps;
  const lumps = Array.from({ length: n }, (_, k) => {
    const y = 1 - (2 * (k + 0.5)) / n;
    const at = k * Math.PI * (3 - Math.sqrt(5));
    const w = Math.sqrt(1 - y * y);
    const v = new THREE.Vector3(w * Math.cos(at), y, w * Math.sin(at));
    v.x += 0.3 * (rand() - 0.5);
    v.y += 0.3 * (rand() - 0.5);
    v.z += 0.3 * (rand() - 0.5);
    return { v: v.normalize(), half: ENZYME_RELIEF.half * (0.8 + 0.4 * rand()), tone: rand() };
  });

  const pos: number[] = [];
  const shade: number[] = [];
  const v = new THREE.Vector3();
  const add = (theta: number, phi: number) => {
    v.set(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    let height = 0;
    let tone = 0.5;
    for (const l of lumps) {
      const u = Math.acos(clamp1(v.dot(l.v))) / l.half;
      if (u >= 1) continue;
      const h = Math.sqrt(1 - u * u);
      if (h > height) {
        height = h;
        tone = l.tone;
      }
    }
    const mask = enzymeReliefMask(v.x, v.y, v.z, otherSite);
    const lump = (2 * height - 1) * mask;
    const crease = 1 - ENZYME_RELIEF.crease * mask * (1 - height) ** 0.8;
    const c = enzymeShadeAt(v.x, v.y, v.z, otherSite) * crease * (1 - 0.16 * mask * tone);
    shade.push(c, c, c);
    v.multiplyScalar(
      enzymeRadiusAt(v.x, v.y, v.z, otherSite) * (1 + ENZYME_RELIEF.amplitude * lump),
    );
    pos.push(v.x, v.y, v.z);
  };
  add(0, 0);
  for (const theta of rings)
    for (let k = 0; k < around; k++) add(theta, (2 * Math.PI * k) / around);
  add(Math.PI, 0);
  const at = (ring: number, k: number) => 1 + ring * around + (k % around);
  const last = pos.length / 3 - 1;
  const index: number[] = [];
  for (let k = 0; k < around; k++) {
    index.push(0, at(0, k + 1), at(0, k));
    index.push(last, at(rings.length - 1, k), at(rings.length - 1, k + 1));
    for (let r = 0; r + 1 < rings.length; r++) {
      index.push(at(r, k), at(r, k + 1), at(r + 1, k));
      index.push(at(r + 1, k), at(r, k + 1), at(r + 1, k + 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Centre of the substrate (or competitive inhibitor) held in the pocket, relative. */
const POCKET_AT = L.socketAt;
/** Centre of the second-site ring and of an inhibitor held there, relative. */
const OTHER_AT = 0.96;
const OTHER_INHIBITOR_AT = 1.04;

/** How long (s of animation) a new product takes to leave its pocket (illustration). */
export const PRODUCT_EASE_S = 0.8;
/** The cuvette: glass outside and its wall, liquid level above the volume (scene units). */
const TANK = { outer: 0.52, wall: 0.24, corner: 0.6, headroom: 0.2, rim: 0.85 } as const;
/** How far from the middle of a rounded upright edge its glass is, along each side. */
const CORNER_IN = TANK.corner * (1 - Math.SQRT1_2);

/**
 * The close-up's turn (illustration): how long it takes (s of animation), and the shares of it at
 * which the substrate is seated, starts to change, is a product, and the product is gone.
 */
export const CYCLE = { seconds: 6, seated: 0.25, change: 0.52, product: 0.66, gone: 0.95 } as const;
/** Where the substrate comes from and the product goes, in the enzyme's own frame (relative). */
const CYCLE_FROM: Vec3 = [1.5, 2.7, 0.5];
const CYCLE_TO: Vec3 = [-0.6, 2.9, 0.2];

/** Indices of places from one side of the cuvette to the other (what a name points at). */
const fromSide = (places: readonly (readonly number[])[], side: 1 | -1): number[] =>
  places.map((_, k) => k).sort((a, b) => side * ((places[b]?.[0] ?? 0) - (places[a]?.[0] ?? 0)));
const ENZYME_CENTRES = ENZYME_PLACES.map((p) => p.center);
const ENZYMES_LEFT = fromSide(ENZYME_CENTRES, -1);
const ENZYMES_RIGHT = fromSide(ENZYME_CENTRES, 1);
const SP_LEFT = fromSide(SP_PLACES, -1);
const SP_RIGHT = fromSide(SP_PLACES, 1);
const I_RIGHT = fromSide(I_PLACES, 1);

/** The names, the most important first (a full column leaves out the last ones). */
const NAME_ORDER: readonly EnzymePart[] = [
  'complex',
  'substrate',
  'product',
  'inhibitor',
  'activeSite',
  'enzyme',
  'otherSite',
  'volume',
];
/** Balls that stand for an enzyme and a particle when they may cover a name's dot. */
const ENZYME_BALL = L.enzymeR * 1.25;
const PARTICLE_BALL = L.particleR * 1.05;
/** How the picture is seen as it opens. */
const OPENING: EnzymeLook = { eye: new THREE.Vector3(...VIEW_DIR).multiplyScalar(45), gap: 1.4 };

/** Ease-out (cubic) on 0 … 1. */
const easeOut = (u: number) => {
  const x = Math.max(0, Math.min(1, u));
  return 1 - (1 - x) ** 3;
};

export function buildEnzymeScene(o: EnzymeSceneOptions): EnzymeScene {
  const kit = new SceneKit({
    tier: o.tier,
    segments: o.segments,
    maxParticles: PARTICLE_CAP,
    token: o.token,
    // No refraction on any tier: the enzymes and particles behind the glass are data and keep
    // their exact colours.
    hdr: o.hdr ?? false,
    shadows: o.shadows ?? false,
    accents: o.accents ?? true,
  });
  const { scene } = kit;
  const kind = o.kind;
  /** Non-competitive: every enzyme has the second site; uncompetitive: only with substrate. */
  const siteOnAll = kind === 'noncompetitive';
  const siteWithS = kind === 'uncompetitive';
  const hasOtherSite = siteOnAll || siteWithS;
  const tok = (name: string) => kit.color(name);

  // ── Scratch (no allocation in setFrame / setPhase) ───────────────────────────────────
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const from = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const tmpQ = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const dirV = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const a: Vec3 = [0, 0, 0];
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const done = (mesh: THREE.InstancedMesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.visible = mesh.count > 0;
  };
  // ── Materials (theme tokens; the palette's roles) ────────────────────────────────────
  // Its own material, the kit's protein look: the blob's vertex shade darkens the pocket and the
  // valleys, the silhouette darkens softly (--m3d-edge-shade) so each blob reads as a volume,
  // fine grain catches the light (illustration). The role colour stays the albedo.
  const enzymeColor = tok(ROLES.enzyme.token);
  const edgeShade = parseFloat(tok('--m3d-edge-shade'));
  const enzymeMat = kit.own(
    withEdgeShade(
      withRelief(solid(enzymeColor, o.tier, { roughness: 0.5, clearcoat: 0.2 }), {
        frequency: 9,
        height: 0.035,
      }),
      { strength: Number.isFinite(edgeShade) ? Math.min(1, edgeShade * 1.7) : 0, power: 1.6 },
    ),
  );
  enzymeMat.vertexColors = true;
  const subMat = particleMaterial(kit, 'substrate');
  const prodMat = particleMaterial(kit, 'product');
  const inhMat = particleMaterial(kit, 'inhibitor');
  // Site rings carry their colour per instance: muted for an empty second site, the role's
  // token for an occupied site (substrate or inhibitor).
  const ringMat = kit.solid(NEUTRAL, { roughness: 0.42, clearcoat: 0.3 });
  const mutedRing = new THREE.Color(tok('--text-muted'));
  const substrateRing = new THREE.Color(tok(ROLES.substrate.token));
  const inhibitorRing = new THREE.Color(tok(ROLES.inhibitor.token));
  const haloMat = kit.glass(tok('--stage-accent'), {
    opacity: 0.08,
    rim: { color: tok('--stage-accent'), alpha: 0.95, strength: 1, power: 1.6 },
  });
  // The picked enzyme: a glowing outline behind it (HDR on High: brighter than white, so the
  // bloom picks it up — and only it).
  const hullMat = kit.own(
    new THREE.MeshBasicMaterial({
      color: tok('--m3d-highlight'),
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  hullMat.color.multiplyScalar(highlightIntensity(kit));
  hullMat.userData.bloom = kit.hdr;
  // ── The cuvette: glass walls with a thickness, the liquid and its surface, the holder ──
  const glassHx = L.hx + TANK.outer;
  const glassHz = L.hz + TANK.outer;
  const inHx = glassHx - TANK.wall;
  const inHz = glassHz - TANK.wall;
  const inR = TANK.corner - TANK.wall;
  const baseTop = -L.hy - TANK.outer;
  const floor = baseTop + TANK.wall;
  const liquidTop = L.hy + TANK.headroom;
  addGlassTank(kit, {
    hx: glassHx,
    hz: glassHz,
    r: TANK.corner,
    bottom: baseTop,
    floor,
    top: liquidTop + TANK.rim,
    wall: TANK.wall,
    order: 6,
  });
  const inside = { hx: inHx - 0.01, hz: inHz - 0.01, r: inR };
  const liquid = kit.mesh(
    liquidBackGeometry(kit, inside, floor + 0.01, liquidTop, { bottom: 0.75, top: 0.4 }),
    liquidBody(kit, { unlit: true }),
  );
  liquid.renderOrder = -1;
  liquid.raycast = () => undefined;
  const surface = kit.mesh(
    kit.geometry(roundedPlane(inside.hx, inside.hz, inR, 4)),
    liquidSurface(kit),
  );
  surface.position.y = liquidTop;
  surface.renderOrder = 5;
  surface.raycast = () => undefined;
  const line = kit.mesh(
    kit.geometry(waterLineGeometry(inside.hx - 0.05, inside.hz - 0.05, inR, 0.04, 5)),
    waterLine(kit),
  );
  line.position.y = liquidTop;
  line.raycast = () => undefined;
  // The holder: a dark cast block with a steel tray, on four feet.
  const cast = castMetal(kit);
  const steel = kit.solid(tok('--place-steel'), { roughness: 0.32, metalness: 0.7 });
  const slab = (out: number, y0: number, y1: number) =>
    prismGeometry(
      kit,
      { hx: glassHx + out, hz: glassHz + out, r: TANK.corner + out },
      baseTop + y0,
      baseTop + y1,
    );
  const tray = kit.mesh(slab(0.22, -0.16, 0), steel);
  const block = kit.mesh(slab(0.5, -0.62, -0.16), cast);
  const footY = baseTop - 0.74;
  const feet = kit.instanced(kit.cylinder(), cast, 4);
  for (let k = 0; k < 4; k++) {
    pos.set((k % 2 ? 1 : -1) * (glassHx - 0.4), footY, (k < 2 ? 1 : -1) * (glassHz - 0.4));
    feet.setMatrixAt(k, m4.compose(pos, rot.identity(), scl.set(0.5, 0.24, 0.5)));
  }
  addStandShadow(kit, { hx: glassHx + 0.5, hz: glassHz + 0.5, r: TANK.corner + 0.5 }, footY - 0.13);

  // ── Enzymes: three seeded shapes, one instanced set each ──────────────────────────────
  const enzymeGeos = ENZYME_SEEDS.map((seed) =>
    kit.geometry(enzymeGeometry(kit.seg, siteOnAll, seed)),
  );
  /** Shape of enzyme k, and its instance in that shape's set. */
  const variantOf = (k: number) => k % ENZYME_SEEDS.length;
  const slotOf = (k: number) => Math.floor(k / ENZYME_SEEDS.length);
  const enzymes = enzymeGeos.map((g, v) => {
    let n = 0;
    for (let k = 0; k < ENZYMES_DRAWN; k++) if (variantOf(k) === v) n++;
    return kit.instanced(g, enzymeMat, n);
  });
  /** Each enzyme's own turn: active site up and towards the viewer, second site to the front. */
  const turns = ENZYME_PLACES.map((p) => {
    const q = new THREE.Quaternion().setFromUnitVectors(Y, dirV.set(...p.site).normalize());
    dirV.set(...VIEW_DIR).applyQuaternion(tmpQ.copy(q).invert());
    const front = Math.atan2(dirV.x, dirV.z) - Math.atan2(ALLO_DIR[0], ALLO_DIR[2]);
    return q.multiply(tmpQ.setFromAxisAngle(Y, front + p.spin));
  });
  /** Where the enzymes are and how they are turned now (they sway a little while it plays). */
  const quats = turns.map((q) => q.clone());
  const centres = ENZYME_PLACES.map((p) => new THREE.Vector3(...p.center));
  const middle = (k: number) => centres[k] ?? centre.set(0, 0, 0);
  /** Ellipsoid squash of the blob (illustration). */
  const squash = new THREE.Vector3(1.08, 1, 0.94).multiplyScalar(L.enzymeR);
  /** −1…1, 0 at t = 0. */
  const wave = (t: number, rate: number, from: number) =>
    (Math.sin(rate * t + from) - Math.sin(from)) / 2;
  /** The enzymes at drift phase t: at their own places at t = 0. */
  function placeEnzymes(t: number): void {
    for (let k = 0; k < ENZYMES_DRAWN; k++) {
      const p = ENZYME_PLACES[k];
      const q = quats[k];
      const own = turns[k];
      if (!p || !q || !own) continue;
      const s = t * (0.55 + 0.03 * (k % 7));
      const at = middle(k).set(p.center[0], p.center[1], p.center[2]);
      at.x += L.sway * wave(s, 1, k);
      at.y += L.sway * wave(s, 1.27, 2 * k);
      at.z += L.sway * wave(s, 0.83, 3 * k);
      euler.set(L.rock * wave(s, 1.13, 5 * k), 0, L.rock * wave(s, 0.91, 7 * k));
      q.setFromEuler(euler).multiply(own);
      enzymes[variantOf(k)]?.setMatrixAt(slotOf(k), m4.compose(at, q, squash));
    }
    for (const m of enzymes) done(m);
  }
  placeEnzymes(0);

  /** A point of enzyme k at `along` (relative) in its own direction d (scene units). */
  const onEnzyme = (k: number, d: readonly number[], along: number, out: THREE.Vector3) => {
    out
      .set(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0)
      .multiply(squash)
      .multiplyScalar(along);
    return out.applyQuaternion(quats[k] ?? rot).add(middle(k));
  };
  /** The active site's direction in the enzyme's own frame. */
  const SITE: Vec3 = [0, 1, 0];
  const pocketPoint = (k: number, out: THREE.Vector3) => onEnzyme(k, SITE, POCKET_AT, out);
  const otherPoint = (k: number, along: number, out: THREE.Vector3) =>
    onEnzyme(k, ALLO_DIR, along, out);

  // Up to 150 particles are free in the liquid: on Medium, few triangles each.
  const high = kit.tier === 'high';
  const sphereGeo = kit.geometry(new THREE.IcosahedronGeometry(1, high ? 4 : 2));
  const freeSphereGeo = high ? sphereGeo : kit.geometry(new THREE.OctahedronGeometry(1, 3));
  const diamondGeo = shapeGeometry(kit, ROLES.product.shape);
  const cubeGeo = high
    ? shapeGeometry(kit, ROLES.inhibitor.shape)
    : kit.geometry(new THREE.BoxGeometry(1.44, 1.44, 1.44));
  const boundS = kit.instanced(sphereGeo, subMat, ENZYMES_DRAWN);
  const boundIInSite = kit.instanced(cubeGeo, inhMat, ENZYMES_DRAWN);
  const boundIElsewhere = kit.instanced(cubeGeo, inhMat, ENZYMES_DRAWN);
  const ringGeo = kit.geometry(new THREE.TorusGeometry(1, 0.13, high ? 8 : 5, high ? 32 : 12));
  const rings = kit.instanced(ringGeo, ringMat, ENZYMES_DRAWN);
  const ringR = 0.4 * L.enzymeR;
  // The thin ring around an occupied active-site pocket (its lip), in the ligand's role colour.
  const lipGeo = kit.geometry(new THREE.TorusGeometry(1, 0.07, high ? 8 : 4, high ? 48 : 18));
  const lips = kit.instanced(lipGeo, ringMat, ENZYMES_DRAWN);
  const lipR = Math.sin(L.notchHalf) * L.enzymeR * 0.96;
  const lipAt = Math.cos(L.notchHalf) * 0.99;
  /** Turns a torus (normal z) so that its normal is the enzyme's own y (the site's axis). */
  const lipTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  // ── Free particles: the substrate/product pool and the inhibitor pool ────────────────
  const freeS = kit.instanced(freeSphereGeo, subMat, PARTICLE_CAP);
  const freeP = kit.instanced(diamondGeo, prodMat, PARTICLE_CAP);
  const freeI = kit.instanced(cubeGeo, inhMat, PARTICLE_CAP);

  // ── Selection: an outline glow on an enzyme, a halo on a particle ──────────────────────
  const halo = kit.mesh(kit.sphere(), haloMat);
  halo.visible = false;
  halo.renderOrder = 8;
  halo.raycast = () => undefined;
  const hull = kit.mesh(enzymeGeos[0] ?? kit.sphere(), hullMat);
  hull.visible = false;
  hull.matrixAutoUpdate = false;
  hull.renderOrder = 1;
  hull.raycast = () => undefined;

  // ── The close-up's turn: the product that leaves the pocket ───────────────────────────
  const turnP = kit.mesh(diamondGeo, prodMat);
  turnP.name = 'enzyme-turn-product';
  turnP.visible = false;
  turnP.raycast = () => undefined;

  // ── Shadow maps (High on a discrete GPU): enzymes and particles onto the base ──────────
  const shadowed = kit.groundShadows(
    [0, baseTop, 0],
    Math.hypot(L.hx + TANK.outer, L.hy + TANK.outer, L.hz + TANK.outer) + 0.5,
  );
  if (shadowed) {
    tray.receiveShadow = true;
    block.receiveShadow = true;
    for (const m of [...enzymes, boundS, boundIInSite, boundIElsewhere, freeS, freeP, freeI])
      m.castShadow = true;
  }

  let forms: EnzymeForm[] = formsOf({ E: ENZYMES_DRAWN, ES: 0, EI: 0, ESI: 0 });
  const counts = { S: 0, P: 0, I: 0 };
  let phase = 0;
  let selected: EnzymeSelection | null = null;
  /** Enzyme index of each instance of the bound sets (picking maps them back). */
  const boundSOwner = new Int16Array(ENZYMES_DRAWN);
  const inSiteOwner = new Int16Array(ENZYMES_DRAWN);
  const elsewhereOwner = new Int16Array(ENZYMES_DRAWN);
  const ringOwner = new Int16Array(ENZYMES_DRAWN);
  const lipOwner = new Int16Array(ENZYMES_DRAWN);
  /** Per place of the substrate/product pool: when it became a product, and from which enzyme. */
  const bornAt = new Float32Array(PARTICLE_CAP).fill(-1e9);
  const bornFrom = new Int16Array(PARTICLE_CAP).fill(-1);
  let nextSource = 0;
  /** The close-up's enzyme and the phase its turn started at. */
  let cycle = -1;
  let cycleFrom = 0;
  /** That enzyme's pocket is taken now (always, outside a turn). */
  let seated = true;

  /** The ring around enzyme k's active site, in the given slot (`size` 0…1: hidden or whole). */
  function placeLip(slot: number, k: number, size: number): void {
    onEnzyme(k, SITE, lipAt, pos);
    tmpQ.copy(quats[k] ?? rot).multiply(lipTurn);
    lips.setMatrixAt(slot, m4.compose(pos, tmpQ, scl.setScalar(Math.max(1e-4, lipR * size))));
  }

  function placeBound(): void {
    const sS = L.particleR;
    let nS = 0;
    let nIn = 0;
    let nEl = 0;
    let nRing = 0;
    let nLip = 0;
    for (let k = 0; k < ENZYMES_DRAWN; k++) {
      const f = forms[k] ?? 'E';
      const q = quats[k] ?? rot;
      const competitiveI = f === 'EI' && kind === 'competitive';
      if (holdsSubstrate(f)) {
        pocketPoint(k, pos);
        scl.setScalar(sS);
        m4.compose(pos, q, scl);
        boundS.setMatrixAt(nS, m4);
        boundSOwner[nS++] = k;
      }
      if (competitiveI) {
        pocketPoint(k, pos);
        scl.setScalar(sS);
        m4.compose(pos, q, scl);
        boundIInSite.setMatrixAt(nIn, m4);
        inSiteOwner[nIn++] = k;
      }
      if (holdsSubstrate(f) || competitiveI) {
        placeLip(nLip, k, 1);
        lips.setColorAt(nLip, competitiveI ? inhibitorRing : substrateRing);
        lipOwner[nLip++] = k;
      }
      const showSite = siteOnAll || (siteWithS && holdsSubstrate(f));
      if (showSite) {
        otherPoint(k, OTHER_AT, pos);
        // The ring faces out along the site's direction.
        dirV
          .set(ALLO_DIR[0], ALLO_DIR[1], ALLO_DIR[2])
          .multiply(squash)
          .applyQuaternion(q)
          .normalize();
        tmpQ.setFromUnitVectors(Z, dirV);
        scl.setScalar(ringR);
        m4.compose(pos, tmpQ, scl);
        rings.setMatrixAt(nRing, m4);
        rings.setColorAt(nRing, holdsInhibitor(f) ? inhibitorRing : mutedRing);
        ringOwner[nRing++] = k;
        if (holdsInhibitor(f)) {
          otherPoint(k, OTHER_INHIBITOR_AT, pos);
          scl.setScalar(sS);
          m4.compose(pos, tmpQ, scl);
          boundIElsewhere.setMatrixAt(nEl, m4);
          elsewhereOwner[nEl++] = k;
        }
      }
    }
    boundS.count = nS;
    boundIInSite.count = nIn;
    boundIElsewhere.count = nEl;
    rings.count = hasOtherSite ? nRing : 0;
    lips.count = nLip;
    done(boundS);
    done(boundIInSite);
    done(boundIElsewhere);
    done(rings);
    done(lips);
  }

  /** A fixed tilt per particle (illustration): diamonds and cubes do not all line up. */
  const tiltOf = (k: number, spin: number) =>
    rot.setFromEuler(euler.set(k * 1.37 + spin * 0.3, k * 0.71 + spin * 0.45, k * 0.29));

  function placeParticles(): void {
    const r = L.particleR;
    scl.setScalar(r);
    for (let j = 0; j < counts.S; j++) {
      particleAt('sp', j, phase, a);
      pos.set(a[0], a[1], a[2]);
      m4.compose(pos, tiltOf(j, phase), scl);
      freeS.setMatrixAt(j, m4);
    }
    for (let j = 0; j < counts.P; j++) {
      const k = counts.S + j;
      particleAt('sp', k, phase, a);
      pos.set(a[0], a[1], a[2]);
      // A new product leaves the pocket it was made in (illustration).
      const u = (phase - (bornAt[k] ?? -1e9)) / PRODUCT_EASE_S;
      const src = bornFrom[k] ?? -1;
      if (u >= 0 && u < 1 && src >= 0) {
        pocketPoint(src, from);
        pos.lerpVectors(from, pos, easeOut(u));
      }
      m4.compose(pos, tiltOf(k, phase), scl);
      freeP.setMatrixAt(j, m4);
    }
    for (let j = 0; j < counts.I; j++) {
      particleAt('i', j, phase, a);
      pos.set(a[0], a[1], a[2]);
      m4.compose(pos, tiltOf(j + 500, phase), scl);
      freeI.setMatrixAt(j, m4);
    }
    freeS.count = counts.S;
    freeP.count = counts.P;
    freeI.count = counts.I;
    done(freeS);
    done(freeP);
    done(freeI);
  }

  /** The close-up's enzyme at work: moves the substrate it holds and shows the product leaving. */
  function placeCycle(): void {
    turnP.visible = false;
    seated = true;
    if (cycle < 0 || forms[cycle] !== 'ES') return;
    let slot = -1;
    for (let i = 0; i < boundS.count; i++) if (boundSOwner[i] === cycle) slot = i;
    if (slot < 0) return;
    const u = ((((phase - cycleFrom) / CYCLE.seconds) % 1) + 1) % 1;
    const q = quats[cycle] ?? rot;
    pocketPoint(cycle, pos);
    if (u < CYCLE.seated)
      pos.lerpVectors(onEnzyme(cycle, CYCLE_FROM, 1, from), pos, smooth(0, CYCLE.seated, u));
    const left = 1 - smooth(CYCLE.change, CYCLE.product, u);
    scl.setScalar(Math.max(1e-4, L.particleR * left));
    boundS.setMatrixAt(slot, m4.compose(pos, q, scl));
    boundS.instanceMatrix.needsUpdate = true;
    seated = u >= CYCLE.seated && u <= CYCLE.product;
    for (let i = 0; i < lips.count; i++)
      if (lipOwner[i] === cycle) placeLip(i, cycle, seated ? 1 : 0);
    lips.instanceMatrix.needsUpdate = true;
    if (u <= CYCLE.change || u >= CYCLE.gone) return;
    pocketPoint(cycle, pos);
    pos.lerp(onEnzyme(cycle, CYCLE_TO, 1, from), smooth(CYCLE.product, CYCLE.gone, u));
    turnP.visible = true;
    turnP.position.copy(pos);
    turnP.quaternion.copy(q);
    turnP.scale.setScalar(
      L.particleR * (1 - left) * (1 - smooth(CYCLE.gone - 0.08, CYCLE.gone, u)),
    );
  }

  function pointOf(sel: EnzymeSelection, out: THREE.Vector3): number | null {
    if (sel.kind === 'enzyme') {
      const at = centres[sel.index];
      if (!at) return null;
      out.copy(at);
      return L.enzymeR * 1.45;
    }
    if (sel.pool === 'sp') {
      if (sel.index < 0 || sel.index >= counts.S + counts.P) return null;
      particleAt('sp', sel.index, phase, a);
    } else {
      if (sel.index < 0 || sel.index >= counts.I) return null;
      particleAt('i', sel.index, phase, a);
    }
    out.set(a[0], a[1], a[2]);
    return L.particleR * 2.1;
  }

  const haloAt = new THREE.Vector3();
  function placeSelection(): void {
    const enzyme = selected?.kind === 'enzyme' ? selected.index : -1;
    const place = centres[enzyme];
    hull.visible = !!place;
    if (place) {
      hull.geometry = enzymeGeos[variantOf(enzyme)] ?? hull.geometry;
      scl.copy(squash).multiplyScalar(1.12);
      hull.matrix.compose(place, quats[enzyme] ?? rot, scl);
      hull.matrixWorldNeedsUpdate = true;
    }
    const r = selected && !place ? pointOf(selected, haloAt) : null;
    halo.visible = r !== null;
    if (r === null) return;
    halo.position.copy(haloAt);
    halo.scale.setScalar(r);
  }

  function setFrame(frame: EnzymeFrame, ease = false): void {
    const before = forms[cycle];
    forms = formsOf(frame.counts, forms);
    // The close-up's enzyme has just become ES: its turn begins with the binding, or, when only an
    // inhibitor left it (ESI), with the substrate in its seat.
    if (before !== 'ES' && forms[cycle] === 'ES')
      cycleFrom = phase - (before === 'ESI' ? CYCLE.seated * CYCLE.seconds : 0);
    const s = Math.min(PARTICLE_CAP, frame.particles.S);
    const p = Math.min(PARTICLE_CAP - s, frame.particles.P);
    if (!ease) bornAt.fill(-1e9);
    else if (p > counts.P && s + p === counts.S + counts.P) {
      // The places that just turned from substrate to product: each comes out of the pocket of
      // an ES complex (round robin; none → it simply appears in place). Only ES makes product
      // (v = kcat·[ES]): an ESI complex holds substrate but never releases a product.
      for (let k = s; k < counts.S; k++) {
        let src = -1;
        for (let n = 0; n < ENZYMES_DRAWN; n++) {
          const e = (nextSource + n) % ENZYMES_DRAWN;
          if (forms[e] === 'ES') {
            src = e;
            nextSource = e + 1;
            break;
          }
        }
        bornAt[k] = phase;
        bornFrom[k] = src;
      }
    }
    counts.S = s;
    counts.P = p;
    counts.I = kind === 'none' ? 0 : Math.min(PARTICLE_CAP, frame.particles.I);
    placeBound();
    placeCycle();
    placeParticles();
    placeSelection();
  }

  // ── Picking ──────────────────────────────────────────────────────────────────────────
  const pickables: THREE.Object3D[] = [
    ...enzymes,
    boundS,
    boundIInSite,
    boundIElsewhere,
    rings,
    lips,
    freeS,
    freeP,
    freeI,
  ];
  function pick(ray: THREE.Raycaster): EnzymeSelection | null {
    const hit = pickFirst(ray, pickables);
    if (!hit) return null;
    const obj = hit.object;
    const id = hit.instanceId ?? -1;
    if (id < 0) return null;
    const enzyme = (index: number | undefined): EnzymeSelection | null =>
      index === undefined || index < 0 ? null : { kind: 'enzyme', index };
    const v = enzymes.indexOf(obj as THREE.InstancedMesh);
    if (v >= 0) {
      const k = id * ENZYME_SEEDS.length + v;
      return enzyme(k < ENZYMES_DRAWN ? k : undefined);
    }
    if (obj === boundS) return enzyme(id < boundS.count ? boundSOwner[id] : undefined);
    if (obj === boundIInSite) return enzyme(id < boundIInSite.count ? inSiteOwner[id] : undefined);
    if (obj === boundIElsewhere)
      return enzyme(id < boundIElsewhere.count ? elsewhereOwner[id] : undefined);
    if (obj === rings) return enzyme(id < rings.count ? ringOwner[id] : undefined);
    if (obj === lips) return enzyme(id < lips.count ? lipOwner[id] : undefined);
    if (obj === freeS) return id < counts.S ? { kind: 'particle', pool: 'sp', index: id } : null;
    if (obj === freeP)
      return id < counts.P ? { kind: 'particle', pool: 'sp', index: counts.S + id } : null;
    if (obj === freeI) return id < counts.I ? { kind: 'particle', pool: 'i', index: id } : null;
    return null;
  }

  // ── Names and tags ───────────────────────────────────────────────────────────────────
  const v3 = new THREE.Vector3();
  const vec = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];
  /** The dot being placed, and the line of sight to it. */
  const dot = new THREE.Vector3();
  const sight = new THREE.Vector3();
  const rel = new THREE.Vector3();
  /** Puts the dot in the middle of particle j of a set, as it is drawn now. */
  const onParticle = (set: THREE.InstancedMesh, j: number): boolean => {
    if (j < 0 || j >= set.count) return false;
    dot.fromArray(set.instanceMatrix.array, 16 * j + 12);
    return true;
  };
  /** Whether a ball around `rel` (from the eye) begins nearer than `reach` on the line of sight. */
  const before = (r: number, reach: number): boolean => {
    const along = rel.dot(sight);
    const inside = r * r - (rel.lengthSq() - along * along);
    return inside > 0 && along - Math.sqrt(inside) < reach;
  };
  const freeSets = [freeS, freeP, freeI];
  /** Whether nothing covers the dot: no enzyme but `own` (−1: it is on a particle), no particle. */
  function seen(eye: THREE.Vector3, own: number): boolean {
    const reach = sight.copy(dot).sub(eye).length() - (own < 0 ? PARTICLE_BALL : 0) - 1e-3;
    sight.normalize();
    for (let k = 0; k < ENZYMES_DRAWN; k++) {
      rel.copy(middle(k)).sub(eye);
      if (k !== own && before(ENZYME_BALL, reach)) return false;
    }
    for (const set of freeSets)
      for (let j = 0; j < set.count; j++) {
        rel.fromArray(set.instanceMatrix.array, 16 * j + 12).sub(eye);
        if (before(PARTICLE_BALL, reach)) return false;
      }
    return true;
  }
  /** What each name points at: it stays there as long as that is seen. */
  const named = new Map<EnzymePart, number>();
  function labelAnchors(close?: number, { eye, gap }: EnzymeLook = OPENING): EnzymeLabelAnchor[] {
    const out: EnzymeLabelAnchor[] = [];
    if (close !== undefined) {
      const form = forms[close];
      const { x, y, z } = middle(close);
      pocketPoint(close, v3);
      out.push({ id: 'activeSite', point: [v3.x - lipR * 0.8, v3.y, v3.z] });
      // During the turn it is a free enzyme again while its pocket is empty.
      if (form === 'E' || form === 'ES')
        out.push({
          id: form === 'E' || (cycle === close && !seated) ? 'enzyme' : 'complex',
          point: [x + 0.62 * L.enzymeR, y - 0.55 * L.enzymeR, z + 0.4 * L.enzymeR],
        });
      if (siteOnAll || (siteWithS && holdsSubstrate(form ?? 'E')))
        out.push({ id: 'otherSite', point: vec(otherPoint(close, OTHER_AT, v3)) });
      return out;
    }
    // On the rounded upright edge at the left.
    out.push({
      id: 'volume',
      point: [-glassHx + CORNER_IN, L.hy * 0.6, glassHz - CORNER_IN],
    });
    /** Room between the dot (on `sight`) and the nearest of the names' dots so far. */
    const room = () => {
      let least = Infinity;
      for (const o of out)
        least = Math.min(least, rel.fromArray(o.point).sub(eye).cross(sight).length());
      return least;
    };
    /**
     * Names the first of `order` that is seen clear of the other dots, else the one seen with the
     * most room. `put` puts the dot on the k-th (false: it is not of this kind now).
     */
    const name = (
      id: EnzymePart,
      order: readonly number[],
      put: (k: number) => boolean,
      particle = false,
    ): boolean => {
      let best = -1;
      let most = 0;
      const kept = named.get(id) ?? -1;
      // First the one it is on, then the others.
      for (let n = -1; n < order.length; n++) {
        const k = n < 0 ? kept : (order[n] ?? -1);
        if (k < 0 || !put(k) || !seen(eye, particle ? -1 : k)) continue;
        const free = room();
        if (free > most) {
          best = k;
          most = free;
        }
        if (free >= gap) break;
      }
      named.set(id, best);
      if (best < 0 || !put(best)) return false;
      out.push({ id, point: vec(dot) });
      return true;
    };
    const onForm = (want: (f: EnzymeForm) => boolean, d: Vec3, along: number) => (k: number) =>
      want(forms[k] ?? 'E') && onEnzyme(k, d, along, dot) === dot;
    /** On its body: at the end away from the active site, else (covered there) nearer the middle. */
    const nameForm = (id: 'complex' | 'enzyme', form: EnzymeForm) =>
      [0.9, 0.45].some((at) =>
        name(
          id,
          ENZYMES_RIGHT,
          onForm((f) => f === form, [0, -1, 0], at),
        ),
      );
    // Names go to the columns beside the picture: each points at a thing near its own side. What
    // there may be few of chooses first.
    nameForm('complex', 'ES');
    name(
      'activeSite',
      ENZYMES_LEFT,
      onForm((f) => f === 'E', SITE, 0.75),
    );
    nameForm('enzyme', 'E');
    name('substrate', SP_LEFT, (k) => onParticle(freeS, k), true);
    name('product', SP_RIGHT, (k) => onParticle(freeP, k - counts.S), true);
    name('inhibitor', I_RIGHT, (k) => onParticle(freeI, k), true);
    if (hasOtherSite) {
      const has = siteOnAll ? () => true : holdsSubstrate;
      name('otherSite', ENZYMES_LEFT, onForm(has, ALLO_DIR, OTHER_AT));
    }
    return out.sort((p, q) => NAME_ORDER.indexOf(p.id) - NAME_ORDER.indexOf(q.id));
  }

  function tags(layer: TagLayer, name: (f: EnzymeForm) => string): void {
    // Only the picked enzyme says its form: the counts chip and the legend give the rest.
    if (selected?.kind !== 'enzyme') return;
    const k = selected.index;
    const p = centres[k];
    // Nor over an enzyme whose substrate is on its way in, or already a product on its way out.
    if (!p || (k === cycle && !seated)) return;
    const text = name(forms[k] ?? 'E');
    layer.add(text, p.x, p.y + L.enzymeR * 1.35, p.z, 'word', text.length);
  }

  setFrame({
    x: 0,
    t: null,
    S: 0,
    P: 0,
    v: 0,
    species: { E: 1, ES: 0, EI: 0, ESI: 0 },
    counts: { E: ENZYMES_DRAWN, ES: 0, EI: 0, ESI: 0 },
    particles: { S: 0, P: 0, I: 0 },
  });

  return {
    kit,
    scene,
    setFrame,
    setPhase(next) {
      if (next === phase) return;
      phase = next;
      placeEnzymes(phase);
      placeBound();
      placeCycle();
      placeParticles();
      placeSelection();
    },
    setCycle(enzyme) {
      if (cycle === (enzyme ?? -1)) return;
      cycle = enzyme ?? -1;
      cycleFrom = phase;
      placeBound();
      placeCycle();
    },
    setSelection(sel) {
      selected = sel;
      placeSelection();
    },
    pick,
    focusPoint(sel) {
      const out = new THREE.Vector3();
      return pointOf(sel, out) === null ? null : [out.x, out.y, out.z];
    },
    forms: () => forms,
    labelAnchors,
    tags,
    drawn: () => ({
      forms: [...forms],
      boundSubstrate: boundS.visible ? boundS.count : 0,
      inhibitorInSite: boundIInSite.visible ? boundIInSite.count : 0,
      inhibitorElsewhere: boundIElsewhere.visible ? boundIElsewhere.count : 0,
      otherSites: rings.visible ? rings.count : 0,
      particles: {
        S: freeS.visible ? freeS.count : 0,
        P: freeP.visible ? freeP.count : 0,
        I: freeI.visible ? freeI.count : 0,
      },
    }),
    drawStats: () => drawStats(scene),
    dispose: () => {
      kit.dispose();
    },
  };
}
