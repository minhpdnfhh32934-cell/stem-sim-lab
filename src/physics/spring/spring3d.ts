/**
 * What the 3D view of "Con lắc lò xo" draws (pure, no three.js; tested): the scale of the picture,
 * the size of the glider or weight, the spring's coils, the arrow scales, and the steel wire
 * itself, written into reused buffers (no allocation per frame).
 */
import { vectorScale } from '../render/draw';
import { SP, staticExtension, type SpringInput } from './engine';
import { omega0 } from './model';
import { bounds, shortestLength } from './scenes';

export type Vec3 = [number, number, number];

/** Longest picture that still fits on the laboratory bench (drawn metres). */
export const LONGEST = { track: 1.8, stand: 0.95 } as const;
const DENOMINATORS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150];

/** The spring: its turns, their radius and the radius of the wire (drawn metres). */
export interface Coil {
  turns: number;
  r: number;
  wire: number;
}

export interface SpringLayout {
  A: number;
  /** How far the body really goes (m): A, or the wider swing a drag has made. */
  far: number;
  /** Side of the 2D picture's block (m). */
  blockModel: number;
  /** Model: length of the spring at the equilibrium (m). */
  len: number;
  /** The picture is drawn 1 : `ratio`. */
  ratio: number;
  /** Length along the motion of the drawn glider or weight (drawn m): an illustration. */
  size: number;
  /** Fixed end of the spring from O, along the motion (drawn m, positive). */
  anchor: number;
  /** The body would run past the fixed end. */
  through: boolean;
  /** Squeezed by the whole of `far`, the drawn coils touch each other: it says nothing of a real wire. */
  tight: boolean;
  /** Squeezed to no length at all, as no real spring can be (the rule of the Science Card). */
  pressed: boolean;
  coil: Coil;
  /** Drawn metres per m/s and per newton. */
  kv: number;
  kf: number;
}

/**
 * How far a run has gone or will go from O (m), from its states, the newest last: a drag in 2D may
 * have made it more than A. Only the newest one's speed counts: before, it may have been the hand's.
 */
export function swingOf(q: SpringInput, states: readonly Float64Array[]): number {
  const now = states.at(-1);
  let widest = Math.hypot(now?.[SP.x] ?? 0, (now?.[SP.v] ?? 0) / omega0(q));
  for (const s of states) widest = Math.max(widest, Math.abs(s[SP.x] ?? 0));
  return widest;
}

/** The shortest the spring gets in a run a drag has touched (m): so far, and from its newest state on. */
export function shortestOf(q: SpringInput, states: readonly Float64Array[]): number {
  const now = states.at(-1);
  let least = shortestLength(now ? { ...q, x0: now[SP.x] ?? 0, v0: now[SP.v] ?? 0 } : q);
  const rest = q.l0 + staticExtension(q);
  for (const s of states) {
    const x = s[SP.x] ?? 0;
    least = Math.min(least, rest + (q.vertical ? -x : x));
  }
  return least;
}

export function spring3d(q: SpringInput, swing = 0, shortest = shortestLength(q)): SpringLayout {
  const { A, bs, len } = bounds(q);
  // The engine's own last digits are no drag; twice a typed 10³⁰⁸ m would be no number any more.
  const far = Math.min(swing > A * (1 + 1e-6) ? swing : A, 1e300);
  const longest = q.vertical ? LONGEST.stand : LONGEST.track;
  const span = Math.max(len, far) + far;
  // Never lost in a large picture: the size of the body is an illustration.
  const drawnSize = (n: number) => Math.max(0.04, bs / n, ((q.vertical ? 0.28 : 0.05) * span) / n);
  const ratio =
    DENOMINATORS.find((n) => span / n + 1.5 * drawnSize(n) <= longest) ??
    Math.ceil(span / (longest - 0.06));
  const size = drawnSize(ratio);
  // Of a spring with no length left (l₀ = 0, or drawn very small) the coil is still one to be seen.
  const r = Math.min(
    Math.max((0.12 * len) / ratio, 0.1 * size),
    q.vertical ? Math.min(0.19 * size, 0.024) : Math.min(0.16 * size, 0.018),
  );
  const coil: Coil = {
    turns: Math.min(60, Math.max(12, Math.round(q.l0 / ratio / (0.75 * r)))),
    r,
    wire: 0.13 * r,
  };
  // The longer of the two, or the arrows of a swing much larger than the spring would vanish.
  const reach = Math.max(len, far) / ratio;
  const kv = vectorScale(Math.max(omega0(q) * far, 1e-6), reach, 0.2);
  return {
    A,
    far,
    blockModel: bs,
    len,
    ratio,
    size,
    anchor: len / ratio + size / 2,
    through: far > len,
    tight: (len - far) / ratio < closedLength(coil),
    pressed: shortest <= 0,
    coil,
    kv,
    // Hanging: one scale for both forces, the weight as long as the block unless the largest pull
    // of the spring would then leave the picture (the 2D rule, `hangingForceScale`).
    kf: q.vertical
      ? Math.min(size / (q.m * q.g), vectorScale(q.k * (staticExtension(q) + far), reach, 0.6))
      : vectorScale(Math.max(q.k * far, 1e-6), reach, 0.2),
  };
}

/** Points of the wire in one turn, in the open loop of a hook, and corners of its section. */
const PER_TURN = 14;
const HOOK = 12;
export const WIRE_SIDES = 6;
/** Radius of a hook's loop, in coil radii. */
const LOOP = 0.6;

export const wireRings = (c: Coil) => 2 * HOOK + c.turns * PER_TURN - 1;

/** Length of the drawn spring with every turn touching the next, hooks included. */
export const closedLength = (c: Coil) => 4 * LOOP * c.r + 2 * c.wire * c.turns;

/** Point `i` of the middle line of a wire whose hooks touch 0 and `length` on the x axis. */
function wireAt(c: Coil, length: number, i: number, out: Vec3): void {
  const rho = LOOP * c.r;
  const last = wireRings(c) - 1;
  if (i < HOOK || i > last - HOOK) {
    // Almost a full circle around the pin, from the axis back to it; the far hook is its twin.
    const near = i < HOOK;
    const s = ((near ? i - 5 : last - i - 5) * Math.PI) / 6;
    const along = rho * (1 - Math.cos(s));
    out[0] = near ? along : length - along;
    out[1] = rho * Math.sin(s);
    out[2] = 0;
    return;
  }
  const n = c.turns * PER_TURN;
  const k = i - HOOK + 1;
  const u = k / n;
  // The wire leaves the hook on the axis and opens out to the coil within half a turn.
  const t = Math.min(1, (2 * Math.min(k, n - k)) / PER_TURN);
  const r = c.r * t * t * (3 - 2 * t);
  const angle = Math.PI + (2 * Math.PI * k) / PER_TURN;
  out[0] = 2 * rho + (length - 4 * rho) * u;
  out[1] = r * Math.cos(angle);
  out[2] = r * Math.sin(angle);
}

const before: Vec3 = [0, 0, 0];
const here: Vec3 = [0, 0, 0];
const after: Vec3 = [0, 0, 0];

/**
 * The spring's wire as a tube of constant thickness around the x axis, from 0 to `length`: only the
 * pitch changes when it stretches. `position` / `normal` hold 3 × WIRE_SIDES × wireRings numbers.
 */
export function writeSpring(
  position: Float32Array,
  normal: Float32Array,
  c: Coil,
  length: number,
): void {
  const rings = wireRings(c);
  // The section's first axis is carried along the wire without turning about it.
  let nx = 0;
  let ny = 0;
  let nz = 1;
  let o = 0;
  for (let i = 0; i < rings; i++) {
    wireAt(c, length, Math.max(0, i - 1), before);
    wireAt(c, length, i, here);
    wireAt(c, length, Math.min(rings - 1, i + 1), after);
    let tx = after[0] - before[0];
    let ty = after[1] - before[1];
    let tz = after[2] - before[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const d = nx * tx + ny * ty + nz * tz;
    nx -= d * tx;
    ny -= d * ty;
    nz -= d * tz;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const bx = ty * nz - tz * ny;
    const by = tz * nx - tx * nz;
    const bz = tx * ny - ty * nx;
    for (let k = 0; k < WIRE_SIDES; k++) {
      const a = (2 * Math.PI * k) / WIRE_SIDES;
      const co = Math.cos(a);
      const si = Math.sin(a);
      const x = co * nx + si * bx;
      const y = co * ny + si * by;
      const z = co * nz + si * bz;
      normal[o] = x;
      normal[o + 1] = y;
      normal[o + 2] = z;
      position[o] = here[0] + c.wire * x;
      position[o + 1] = here[1] + c.wire * y;
      position[o + 2] = here[2] + c.wire * z;
      o += 3;
    }
  }
}

/** Triangles of the tube (they never change). */
export function springIndex(c: Coil): number[] {
  const index: number[] = [];
  for (let i = 0; i + 1 < wireRings(c); i++)
    for (let k = 0; k < WIRE_SIDES; k++) {
      const a = i * WIRE_SIDES + k;
      const b = i * WIRE_SIDES + ((k + 1) % WIRE_SIDES);
      index.push(a, b, a + WIRE_SIDES, b, b + WIRE_SIDES, a + WIRE_SIDES);
    }
  return index;
}
