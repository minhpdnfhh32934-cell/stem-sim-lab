/**
 * What a bench of the magnetism lessons is wired with: a power supply with a lit display, sockets,
 * leads with banana plugs, and `Built` (one draw call for each material, whatever the shapes). In
 * metres, on the scene's kit. The same pieces as `view3d/electricBench.ts` of the electricity
 * lessons (made beside this one): once both are on one branch, this file is a re-export of that one.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { canvasOf, printed } from '../view3d/props';

const UP = new THREE.Vector3(0, 1, 0);

/** A box whose edges are rounded off by `r`: one facet each, smooth to the light. */
export function bevelledBox(size: Vec3, r: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size, 3, 3, 3);
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const normal = g.getAttribute('normal') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const half = new THREE.Vector3(...size).multiplyScalar(0.5);
  const core = half.clone().subScalar(Math.min(r, half.x, half.y, half.z));
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(position, i);
    // The grid's inner lines stand at a third of the box: move them to where the rounding begins.
    for (const k of ['x', 'y', 'z'] as const) {
      const outer = Math.abs(n[k]) > 0.9 * half[k];
      p[k] = Math.sign(n[k]) * core[k];
      n[k] = outer ? Math.sign(n[k]) : 0;
    }
    n.normalize();
    p.addScaledVector(n, half.x - core.x);
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** Fixed parts of any shape, merged into one mesh per material when `done`. */
export class Built {
  private readonly lists = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly frame = new THREE.Matrix4();

  constructor(
    private readonly kit: SceneKit,
    private readonly parent: THREE.Object3D,
  ) {}

  /** What is added next stands at `at`, turned by `turn` (rad) about the vertical. */
  from(at: Vec3 = [0, 0, 0], turn = 0): this {
    this.frame.makeRotationY(turn).setPosition(...at);
    return this;
  }

  /** A point of the present frame, in the parent's coordinates. */
  point(p: Vec3): Vec3 {
    return new THREE.Vector3(...p).applyMatrix4(this.frame).toArray();
  }

  /** A direction of the present frame, in the parent's coordinates. */
  direction(p: Vec3): Vec3 {
    return new THREE.Vector3(...p).transformDirection(this.frame).toArray();
  }

  /** Any geometry (freed here), turned by `turn` and put at `at` in the present frame. */
  add(
    material: THREE.Material,
    geometry: THREE.BufferGeometry,
    at: Vec3 = [0, 0, 0],
    turn: THREE.Quaternion | Vec3 = [0, 0, 0],
  ): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    const q =
      turn instanceof THREE.Quaternion
        ? turn
        : new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn));
    flat.applyMatrix4(
      new THREE.Matrix4().compose(new THREE.Vector3(...at), q, new THREE.Vector3(1, 1, 1)),
    );
    flat.applyMatrix4(this.frame);
    const list = this.lists.get(material) ?? [];
    this.lists.set(material, list);
    list.push(flat);
  }

  /** A box; `bevel` (m) rounds its edges so that they catch the light. */
  box(material: THREE.Material, size: Vec3, at: Vec3, bevel = 0, turn: Vec3 = [0, 0, 0]): void {
    this.add(
      material,
      bevel > 0 ? bevelledBox(size, bevel) : new THREE.BoxGeometry(...size),
      at,
      turn,
    );
  }

  /** A round bar of length `h` along y (`turn` lays it down); `top`: its radius at the far end. */
  rod(
    material: THREE.Material,
    r: number,
    h: number,
    at: Vec3,
    turn: Vec3 = [0, 0, 0],
    top = r,
    sides = 20,
  ): void {
    this.add(material, new THREE.CylinderGeometry(top, r, h, sides), at, turn);
  }

  /** A round bar from `a` to `b`. */
  bar(material: THREE.Material, r: number, a: Vec3, b: Vec3, sides = 10): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = d.length();
    if (h <= 0) return;
    this.add(
      material,
      new THREE.CylinderGeometry(r, r, h, sides, 1),
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()),
    );
  }

  /** A bent wire through `points`. */
  wire(material: THREE.Material, r: number, points: Vec3[], perPoint = 7, sides = 8): void {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
      false,
      'centripetal',
    );
    this.add(material, new THREE.TubeGeometry(curve, points.length * perPoint, r, sides));
  }

  /** `shadow` false: see-through things, whose shadow would be a solid one. */
  done(shadow = true): void {
    for (const [material, list] of this.lists) {
      const geometry = mergeGeometries(list);
      for (const g of list) g.dispose();
      const m = this.kit.mesh(this.kit.geometry(geometry), material, this.parent);
      m.castShadow = m.receiveShadow = shadow;
    }
    this.lists.clear();
  }
}

/** What the apparatus is made of: tokens only, a few materials for the whole bench. */
export function benchMaterials(kit: SceneKit) {
  const solid = (token: string, roughness: number, metalness = 0) =>
    kit.solid(kit.color(token), { roughness, metalness });
  return {
    /** Painted sheet-metal housings. */
    shell: solid('--place-steel', 0.52, 0.1),
    metal: solid('--place-steel', 0.26, 0.92),
    /** Bakelite, rubber and black insulation. */
    dark: solid('--place-ink', 0.5, 0.05),
    red: solid('--place-paint', 0.42),
    yellow: solid('--place-paint-yellow', 0.48),
    brass: solid('--place-brass', 0.28, 0.9),
    copper: solid('--place-coil', 0.3, 0.92),
    /** Glazed porcelain. */
    porcelain: solid('--place-paint-white', 0.16),
    paper: solid('--place-label', 0.8),
    wood: solid('--place-deck', 0.6),
  };
}

export type BenchMaterials = ReturnType<typeof benchMaterials>;

/** The mouth of a socket: where a plug goes in, and the way it sticks out. */
export interface Socket {
  at: Vec3;
  out: Vec3;
}

/** A 4 mm socket with its coloured collar on a front that looks along +z of the present frame. */
export function addSocket(b: Built, m: BenchMaterials, colour: THREE.Material, at: Vec3): Socket {
  const along: Vec3 = [Math.PI / 2, 0, 0];
  b.rod(colour, 0.0075, 0.012, [at[0], at[1], at[2] + 0.005], along);
  b.rod(m.brass, 0.0042, 0.014, [at[0], at[1], at[2] + 0.006], along, 0.0042, 12);
  return { at: b.point([at[0], at[1], at[2] + 0.013]), out: b.direction([0, 0, 1]) };
}

/** Length of a plug's sleeve and radius of a lead (m). */
const PLUG = 0.026;
export const LEAD = 0.0022;

/** A flexible lead from one socket to another through `via`, a plug at each end. Parent's frame. */
export function addLead(
  b: Built,
  colour: THREE.Material,
  from: Socket,
  to: Socket,
  via: Vec3[] = [],
  r = LEAD,
): void {
  b.from();
  const out = (s: Socket, d: number): Vec3 => [
    s.at[0] + s.out[0] * d,
    s.at[1] + s.out[1] * d,
    s.at[2] + s.out[2] * d,
  ];
  for (const s of [from, to]) b.bar(colour, 0.0048, s.at, out(s, PLUG), 12);
  b.wire(colour, r, [
    out(from, PLUG - 0.002),
    out(from, PLUG + 0.02),
    ...via,
    out(to, PLUG + 0.02),
    out(to, PLUG - 0.002),
  ]);
}

/** The signs + and − as small bars on a front that looks along +z of the present frame. */
export function addSign(
  b: Built,
  material: THREE.Material,
  plus: boolean,
  at: Vec3,
  size: number,
): void {
  const t = size * 0.24;
  b.box(material, [size, t, t], at);
  if (plus) b.box(material, [t, size, t], at);
}

export interface Display {
  show: (text: string) => void;
  text: () => string;
}

/** Lit digits on a dark window of `w` × `h` (m), its middle at `at` of the parent, turned by `turn`. */
export function addDisplay(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { at: Vec3; turn?: number; w: number; h: number; name: string },
): Display {
  const [W, H] = [512, Math.round((512 * o.h) / o.w)];
  const ctx = canvasOf(W, H);
  const texture = printed(kit, ctx);
  const screen = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(o.w, o.h)),
    kit.own(
      new THREE.MeshBasicMaterial({
        color: texture ? NEUTRAL : kit.color('--place-ink'),
        map: texture,
        toneMapped: false,
      }),
    ),
    parent,
  );
  screen.name = o.name;
  screen.position.set(...o.at);
  screen.rotation.y = o.turn ?? 0;
  let shown = '';
  return {
    text: () => shown,
    show(text) {
      if (text === shown) return;
      shown = text;
      if (!ctx || !texture) return;
      ctx.fillStyle = kit.color('--place-ink');
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = kit.color('--place-digits');
      ctx.font = `700 ${String(Math.round(H * 0.72))}px "JetBrains Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, W / 2, H * 0.54, W * 0.92);
      texture.needsUpdate = true;
    },
  };
}

export const SUPPLY = { w: 0.23, h: 0.145, d: 0.17 } as const;

/** A laboratory power supply standing at `at`: display, knobs, switch, its + (red) and − sockets. */
export function addSupply(
  kit: SceneKit,
  b: Built,
  m: BenchMaterials,
  parent: THREE.Object3D,
  at: Vec3,
  turn = 0,
): Display & { plus: Socket; minus: Socket } {
  const { w, h, d } = SUPPLY;
  const foot = 0.008;
  b.from([at[0], at[1] + foot, at[2]], turn);
  b.box(m.shell, [w, h, d], [0, h / 2, 0], 0.006);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      b.rod(m.dark, 0.008, foot, [x * (w / 2 - 0.02), -foot / 2, z * (d / 2 - 0.02)], [0, 0, 0]);
  const front = d / 2;
  b.box(m.dark, [w - 0.016, h - 0.016, 0.006], [0, h / 2, front], 0.002);
  const face = front + 0.003;
  // A carrying handle and the cooling slots beside it.
  b.wire(m.dark, 0.005, [
    [-0.06, h, 0],
    [-0.055, h + 0.022, 0],
    [0, h + 0.026, 0],
    [0.055, h + 0.022, 0],
    [0.06, h, 0],
  ]);
  for (let i = 0; i < 5; i++)
    b.box(m.dark, [0.0015, 0.05, 0.006], [w / 2, h * 0.55, -0.045 + 0.018 * i]);
  const lie: Vec3 = [Math.PI / 2, 0, 0];
  for (const [x, r] of [
    [0.052, 0.013],
    [0.09, 0.009],
  ] as const) {
    b.rod(m.shell, r, 0.014, [x, 0.036, face + 0.007], lie, r * 0.86);
    b.box(m.dark, [0.0016, r, 0.002], [x, 0.036 + r / 2, face + 0.0145]);
  }
  b.box(m.red, [0.016, 0.024, 0.006], [0.088, h * 0.72, face + 0.002], 0.002);
  const plus = addSocket(b, m, m.red, [-0.082, 0.036, face]);
  const minus = addSocket(b, m, m.shell, [-0.036, 0.036, face]);
  addSign(b, m.red, true, [-0.082, 0.06, face], 0.011);
  addSign(b, m.shell, false, [-0.036, 0.06, face], 0.011);
  const display = addDisplay(kit, parent, {
    at: b.point([-0.022, h * 0.7, face + 0.0006]),
    turn,
    w: 0.158,
    h: 0.054,
    name: 'supply-display',
  });
  return { ...display, plus, minus };
}

/** The range of a meter for readings up to `v`: 1, 2 or 5 times a power of ten. */
export function meterRange(v: number): number {
  if (!(v > 0) || !Number.isFinite(v)) return 1;
  const ten = 10 ** Math.floor(Math.log10(v) + 1e-12);
  return (
    [1, 2, 5, 10].map((k) => Number((k * ten).toPrecision(1))).find((r) => r >= v * (1 - 1e-9)) ??
    10 * ten
  );
}

/** A demonstration meter: its dial is read from the back of the class. */
