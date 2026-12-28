/**
 * The electric apparatus of a school laboratory for the benches of the electricity lessons: a power
 * supply with a lit display, pointer meters, leads with banana plugs, a battery holder, a knife
 * switch, a lamp. In metres, on the scene's kit. What never moves goes into a `Built`: one draw
 * call for each material, whatever the shapes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { powerOfTen } from '@/ui/sciNumber';
import { canvasOf, printed } from './props';

const UP = new THREE.Vector3(0, 1, 0);

/** A box whose edges are rounded off by `r`: one facet each, smooth to the light. */
function bevelledBox(size: Vec3, r: number): THREE.BufferGeometry {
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

  /** A bent wire through `points`; it rests on `floor` where the bend would go below it. */
  wire(material: THREE.Material, r: number, points: Vec3[], floor?: number): void {
    const through = (list: THREE.Vector3[]) =>
      new THREE.CatmullRomCurve3(list, false, 'centripetal');
    const steps = points.length * 7;
    let curve = through(points.map((p) => new THREE.Vector3(...p)));
    if (floor !== undefined) {
      const dots = curve.getPoints(steps);
      for (const p of dots) p.y = Math.max(p.y, floor + r);
      curve = through(dots);
    }
    this.add(material, new THREE.TubeGeometry(curve, steps, r, 8));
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

/**
 * A flexible lead from one socket to another through `via`, a plug at each end, resting on `floor`
 * where it touches it. Parent's frame.
 */
export function addLead(
  b: Built,
  colour: THREE.Material,
  from: Socket,
  to: Socket,
  via: Vec3[] = [],
  r = LEAD,
  floor?: number,
): void {
  b.from();
  const out = (s: Socket, d: number): Vec3 => [
    s.at[0] + s.out[0] * d,
    s.at[1] + s.out[1] * d,
    s.at[2] + s.out[2] * d,
  ];
  for (const s of [from, to]) b.bar(colour, 0.0048, s.at, out(s, PLUG), 12);
  b.wire(
    colour,
    r,
    [
      out(from, PLUG - 0.002),
      out(from, PLUG + 0.02),
      ...via,
      out(to, PLUG + 0.02),
      out(to, PLUG - 0.002),
    ],
    floor,
  );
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

/** The range of a meter that reads `v` short of its end: 1, 2 or 5 times a power of ten. */
export function meterRange(v: number): number {
  if (!(v > 0) || !Number.isFinite(v)) return 1;
  // Past these a step of the dial would be no number any more.
  const w = Math.min(8e307, Math.max(1e-300, v));
  const ten = 10 ** Math.floor(Math.log10(w) + 1e-12);
  return (
    [1, 2, 5, 10].map((k) => Number((k * ten).toPrecision(1))).find((r) => r > w * 1.02) ?? 20 * ten
  );
}

/** A demonstration meter: its dial is read from the back of the class. */
export const METER = { w: 0.156, h: 0.168, d: 0.055 } as const;
/** The pointer's half swing (rad), its pivot below the middle of the dial and its length (m). */
export const SWING = (52 * Math.PI) / 180;
const DIAL = { w: 0.138, h: 0.093, y: 0.112, pivot: 0.073, needle: 0.07 } as const;

/** Angle of the pointer from upright (rad; + to the left) for reading v on a meter of range `full`. */
export const pointerAngle = (v: number, full: number) =>
  SWING * (1 - 2 * Math.min(1.04, Math.max(-0.04, v / full)));

/**
 * How a dial of range `full` is divided: long marks, short ones between two of them, and every
 * how many long marks a number stands. Numbers of three digits and more need the room of three.
 */
export function dialMarks(full: number, text: (v: number) => string) {
  const two = full.toExponential().startsWith('2');
  const parts = two ? 4 : 5;
  const wide = text((full * (parts - 1)) / parts).replace(/\D/g, '').length > 2;
  if (!wide) return { parts, small: 5, every: 1 };
  return two ? { parts, small: 5, every: 2 } : { parts: 10, small: 2, every: 5 };
}

/**
 * The unit a dial of range `full` is printed in and what stands at its end: mA, µV…, and a power of
 * ten where the prefixes end or the numbers would run off the dial.
 */
export function dialUnit(unit: string, full: number) {
  const i = full >= 0.01 ? 0 : Math.ceil(-Math.log10(full) / 3 - 1e-9);
  const prefix = full < 1e6 ? ['', 'm', 'µ', 'n', 'p'][i] : undefined;
  if (prefix !== undefined)
    return { unit: `${prefix}${unit}`, top: Number((full * 10 ** (3 * i)).toPrecision(6)) };
  const [digits, exp] = full.toExponential().split('e');
  return { unit: `× ${powerOfTen(Number(exp))} ${unit}`, top: Number(digits) };
}

/** The printed dial: marks, numbers and, clear of the pointer's way, the unit. */
function dial(kit: SceneKit, unit: string, full: number, locale: Locale): THREE.Material {
  return kit.shared(`dial|${unit}|${String(full)}`, () => {
    const [W, H] = [686, 462];
    const px = W / DIAL.w;
    const ctx = canvasOf(W, H);
    if (ctx) {
      ctx.fillStyle = kit.color('--place-label');
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ctx.strokeStyle = kit.color('--place-ink');
      const cx = W / 2;
      const cy = H / 2 + (DIAL.y - DIAL.pivot) * px;
      const R = DIAL.needle * px * 0.94;
      const number = (v: number) => formatNumber(locale, v, { maximumSignificantDigits: 6 });
      const { unit: shown, top } = dialUnit(unit, full);
      const { parts, small, every } = dialMarks(top, number);
      const marks = parts * small;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, R, -Math.PI / 2 - SWING, -Math.PI / 2 + SWING);
      ctx.stroke();
      ctx.font = '600 52px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= marks; i++) {
        const a = SWING * (1 - (2 * i) / marks);
        const [s, c] = [-Math.sin(a), -Math.cos(a)];
        const major = i % small === 0;
        ctx.lineWidth = major ? 7 : 3;
        ctx.beginPath();
        ctx.moveTo(cx + s * R, cy + c * R);
        ctx.lineTo(cx + s * (R + (major ? 26 : 15)), cy + c * (R + (major ? 26 : 15)));
        ctx.stroke();
        if (i % (small * every) === 0)
          ctx.fillText(number((top * i) / marks), cx + s * (R - 40), cy + c * (R - 40));
      }
      // Clear of the pointer at the zero: a power of ten is written smaller.
      ctx.font = `800 ${shown.startsWith('×') ? '46' : '92'}px Inter, sans-serif`;
      ctx.fillText(shown, W * (shown.startsWith('×') ? 0.17 : 0.15), H * 0.83);
    }
    const map = printed(kit, ctx);
    return new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color('--place-label'),
      map,
      roughness: 0.62,
    });
  });
}

export interface Meter {
  plus: Socket;
  minus: Socket;
  /** Turns the pointer to a reading (SI unit of the dial). */
  set: (v: number) => void;
  /** The reading the pointer stands at. */
  reading: () => number;
}

/** A pointer meter (V, A) standing with its back at `at`, its face along +z of `turn`. */
export function addMeter(
  kit: SceneKit,
  b: Built,
  m: BenchMaterials,
  parent: THREE.Object3D,
  o: { at: Vec3; turn?: number; unit: string; full: number; locale: Locale; name: string },
): Meter {
  const { w, h, d } = METER;
  const turn = o.turn ?? 0;
  b.from(o.at, turn);
  b.box(m.dark, [w, h, d], [0, h / 2, d / 2], 0.005);
  // The rim round the dial, the screw that sets the zero, and the sockets.
  const front = d;
  for (const y of [DIAL.y - DIAL.h / 2 - 0.002, DIAL.y + DIAL.h / 2 + 0.002])
    b.box(m.shell, [DIAL.w + 0.008, 0.004, 0.005], [0, y, front + 0.001]);
  for (const x of [-1, 1])
    b.box(m.shell, [0.004, DIAL.h, 0.005], [(x * (DIAL.w + 0.004)) / 2, DIAL.y, front + 0.001]);
  b.rod(m.metal, 0.006, 0.004, [0, 0.046, front + 0.001], [Math.PI / 2, 0, 0], 0.006, 14);
  const plus = addSocket(b, m, m.red, [-0.052, 0.03, front]);
  const minus = addSocket(b, m, m.shell, [0.052, 0.03, front]);
  const face = kit.mesh(
    kit.shared('meter-dial', () => new THREE.PlaneGeometry(DIAL.w, DIAL.h)),
    dial(kit, o.unit, o.full, o.locale),
    parent,
  );
  face.position.set(...b.point([0, DIAL.y, front + 0.0008]));
  face.rotation.y = turn;
  const pointer = new THREE.Group();
  pointer.name = o.name;
  pointer.position.set(...b.point([0, DIAL.pivot, front + 0.002]));
  pointer.rotation.order = 'YXZ';
  pointer.rotation.y = turn;
  parent.add(pointer);
  const bar = kit.mesh(
    kit.shared('meter-pointer', () =>
      new THREE.BoxGeometry(0.0022, DIAL.needle, 0.0008).translate(0, DIAL.needle / 2, 0),
    ),
    kit.solid(kit.color('--place-paint'), { roughness: 0.4 }),
    pointer,
  );
  bar.castShadow = true;
  let now = 0;
  const set = (v: number) => {
    now = v;
    pointer.rotation.z = pointerAngle(v, o.full);
  };
  set(0);
  return { plus, minus, set, reading: () => now };
}

/** A socket on top of a post at `at` of the present frame (a plug pushed in from the front). */
function addPost(b: Built, m: BenchMaterials, cap: THREE.Material, at: Vec3, h: number): Socket {
  b.rod(m.brass, 0.0045, h, [at[0], at[1] + h / 2, at[2]]);
  b.rod(cap, 0.0085, 0.01, [at[0], at[1] + h, at[2]], [0, 0, 0], 0.0075);
  return {
    at: b.point([at[0], at[1] + h * 0.62, at[2] + 0.004]),
    out: b.direction([0, 0, 1]),
  };
}

/** A holder with two dry cells in a row, + at its right end; its middle at `at`. */
export function addBattery(b: Built, m: BenchMaterials, at: Vec3, turn = 0) {
  b.from(at, turn);
  b.box(m.dark, [0.17, 0.012, 0.05], [0, 0.006, 0], 0.003);
  for (const x of [-0.081, 0.081]) b.box(m.dark, [0.008, 0.045, 0.05], [x, 0.03, 0], 0.002);
  const lie: Vec3 = [0, 0, -Math.PI / 2];
  for (const x of [-0.037, 0.037]) {
    b.rod(m.red, 0.0165, 0.046, [x - 0.007, 0.031, 0], lie, 0.0165, 28);
    b.rod(m.yellow, 0.0166, 0.014, [x + 0.0225, 0.031, 0], lie, 0.0166, 28);
    b.rod(m.metal, 0.0155, 0.066, [x, 0.031, 0], lie, 0.0155, 24);
    b.rod(m.metal, 0.005, 0.006, [x + 0.035, 0.031, 0], lie, 0.005, 14);
  }
  addSign(b, m.porcelain, true, [0.02, 0.031, 0.0168], 0.011);
  addSign(b, m.porcelain, false, [-0.057, 0.031, 0.0168], 0.011);
  return {
    plus: addPost(b, m, m.red, [0.081, 0.052, 0], 0.016),
    minus: addPost(b, m, m.dark, [-0.081, 0.052, 0], 0.016),
  };
}

/** A knife switch, closed: a brass blade lying in both its jaws. */
export function addSwitch(b: Built, m: BenchMaterials, at: Vec3, turn = 0) {
  b.from(at, turn);
  b.box(m.porcelain, [0.1, 0.012, 0.042], [0, 0.006, 0], 0.003);
  for (const x of [-0.026, 0.026])
    for (const z of [-0.004, 0.004]) b.box(m.brass, [0.01, 0.02, 0.002], [x, 0.021, z]);
  b.box(m.brass, [0.066, 0.007, 0.0026], [0.003, 0.024, 0]);
  b.rod(m.dark, 0.0045, 0.03, [0.05, 0.0245, 0], [0, 0, -Math.PI / 2], 0.0055, 14);
  return {
    left: addPost(b, m, m.dark, [-0.042, 0.012, 0.012], 0.016),
    right: addPost(b, m, m.dark, [0.042, 0.012, 0.012], 0.016),
  };
}

/** A lit lamp in its screw holder. The glow says that a current flows, not how much power. */
export function addLamp(
  kit: SceneKit,
  b: Built,
  m: BenchMaterials,
  parent: THREE.Object3D,
  at: Vec3,
) {
  b.from(at);
  b.box(m.dark, [0.075, 0.014, 0.055], [0, 0.007, 0], 0.003);
  b.rod(m.porcelain, 0.018, 0.016, [0, 0.022, 0], [0, 0, 0], 0.016, 24);
  b.rod(m.brass, 0.0128, 0.02, [0, 0.038, 0], [0, 0, 0], 0.0128, 24);
  const glow = kit.color('--place-paint-yellow');
  const filament = kit.mesh(
    kit.sphere(0.5),
    kit.own(new THREE.MeshBasicMaterial({ color: glow, toneMapped: false })),
    parent,
  );
  filament.scale.set(0.009, 0.006, 0.006);
  filament.position.set(...b.point([0, 0.07, 0]));
  filament.userData.bloom = true;
  const bulb = kit.mesh(
    kit.geometry(
      new THREE.LatheGeometry(
        [
          [0.0118, 0],
          [0.0125, 0.008],
          [0.0195, 0.02],
          [0.0235, 0.034],
          [0.0205, 0.048],
          [0.012, 0.056],
          [0.0001, 0.0585],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        24,
      ),
    ),
    kit.solid(glow, { roughness: 0.12, emissive: glow, emissiveIntensity: 0.5 }).clone(),
    parent,
  );
  const glass = kit.own(bulb.material as THREE.MeshStandardMaterial);
  glass.transparent = true;
  glass.opacity = 0.42;
  glass.depthWrite = false;
  bulb.position.set(...b.point([0, 0.044, 0]));
  return {
    left: addPost(b, m, m.dark, [-0.028, 0.014, 0.016], 0.014),
    right: addPost(b, m, m.dark, [0.028, 0.014, 0.016], 0.014),
  };
}

/** Two binding posts on a base, `apart` metres from each other. */
export function addPosts(b: Built, m: BenchMaterials, at: Vec3, apart: number) {
  b.from(at);
  b.box(m.wood, [apart + 0.05, 0.014, 0.05], [0, 0.007, 0], 0.003);
  return {
    left: addPost(b, m, m.red, [-apart / 2, 0.014, 0], 0.034),
    right: addPost(b, m, m.dark, [apart / 2, 0.014, 0], 0.034),
    /** Height of the clamps the wire is held in, above the base's foot. */
    clamp: 0.014 + 0.034 * 0.8,
  };
}

/** A small ball with a white + or − on its front, one geometry with its colours in it. */
export function signedBall(kit: SceneKit, plus: boolean, colour: string): THREE.BufferGeometry {
  return kit.shared(`signed-ball|${colour}|${String(plus)}`, () => {
    const fine = kit.tier === 'high';
    const bar = (w: number, h: number) => new THREE.BoxGeometry(w, h, 0.3).translate(0, 0, 0.86);
    const parts = [
      new THREE.SphereGeometry(1, fine ? 14 : 9, fine ? 9 : 6),
      bar(1.1, 0.3),
      ...(plus ? [bar(0.3, 1.1)] : []),
    ];
    parts.forEach((g, i) => {
      const c = new THREE.Color(i === 0 ? colour : kit.color('--place-paint-white'));
      const n = g.getAttribute('position').count;
      const colours = new Float32Array(3 * n);
      for (let v = 0; v < n; v++) c.toArray(colours, 3 * v);
      g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    });
    const ball = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    return ball;
  });
}

/** Straight thin arrows of one length and direction (a uniform field): two draw calls. */
export function addFieldArrows(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { from: Vec3[]; dir: Vec3; length: number; radius: number; color: string; name: string },
): void {
  const mat = kit.solid(o.color, { roughness: 0.4 });
  const head = Math.min(o.length * 0.3, o.radius * 9);
  const shaft = kit.instanced(kit.cylinder(8), mat, o.from.length, parent);
  const cone = kit.instanced(
    kit.shared('field-cone', () => new THREE.ConeGeometry(1, 1, 12)),
    mat,
    o.from.length,
    parent,
  );
  shaft.name = o.name;
  cone.name = `${o.name}-heads`;
  const dir = new THREE.Vector3(...o.dir).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const m4 = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  // The head in the middle of the line: at its end it would stand on the plate and hide there.
  const middle = o.length * 0.5;
  o.from.forEach((p, i) => {
    at.set(...p).addScaledVector(dir, o.length / 2);
    shaft.setMatrixAt(i, m4.compose(at, q, size.set(o.radius, o.length, o.radius)));
    at.set(...p).addScaledVector(dir, middle);
    cone.setMatrixAt(i, m4.compose(at, q, size.set(o.radius * 3.2, head, o.radius * 3.2)));
  });
}
