/**
 * What the nuclear 3D views draw (pure, no three.js; tested against the models).
 *
 * - A nucleus of Bảng 21.1: A nucleons, exactly Z of them protons, in a ball of the model's radius
 *   R = r₀·A^(1/3) (21.1). The nucleons all have the same size, so a bigger A gives a bigger ball
 *   of the same density — what R ∝ A^(1/3) says. Where each nucleon sits is illustration.
 * - A sample of SAMPLE nuclei decaying: in the law, round(SAMPLE·2^(−t/T)) are left at t; in the
 *   random illustration, the counts of the 2D picture's own `randomDecay` run (same seed). Which
 *   ones have decayed is illustration; how many is the model's.
 */
import { randomDecay, remaining, seeded } from './decayModel';
import { radius } from './nucleusModel';

export type Vec3 = [number, number, number];

/** Share of the ball the nucleons fill (random close packing). */
const PACKING = 0.64;
/** 1.3247…, the plastic number: steps of 1/g and 1/g² fill a square evenly (the R₂ sequence). */
const PLASTIC = 1.324717957244746;
const part = (x: number) => x - Math.floor(x);

export interface Nucleus3D {
  /** Radius (m) of the model and of one drawn nucleon. */
  R: number;
  r: number;
  /** Nucleon centres (m) and which are protons (exactly Z). */
  at: Vec3[];
  proton: boolean[];
}

/** The last nucleus asked for: a view asks again at every render, and packing one takes a while. */
let packed: { Z: number; A: number; nucleus: Nucleus3D } | null = null;

export function nucleus3d(Z: number, A: number): Nucleus3D {
  if (packed?.Z !== Z || packed.A !== A) packed = { Z, A, nucleus: pack(Z, A) };
  return packed.nucleus;
}

function pack(Z: number, A: number): Nucleus3D {
  const R = radius(A);
  const r = R * Math.cbrt(PACKING / A);
  const reach = Math.max(0, R - r);
  const at = Array.from({ length: A }, (_, i): Vec3 => {
    // Points spread evenly through the ball: height by order, distance (by volume) and turn by the
    // R₂ sequence. The distance must not follow the height, or the ball comes out lopsided.
    const rho = A === 1 ? 0 : reach * Math.cbrt(part(0.5 + i / PLASTIC));
    const y = 1 - (2 * (i + 0.5)) / A;
    const s = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = 2 * Math.PI * part(0.5 + i / PLASTIC ** 2);
    return [rho * s * Math.cos(phi), rho * y, rho * s * Math.sin(phi)];
  });
  if (A === 4) {
    // Four lie as a tetrahedron, turned so that none hides behind another from the front.
    const c = reach / Math.sqrt(3);
    at.splice(0, 4, [c, c, c], [-c, -c, c], [-c, c, -c], [c, -c, -c]);
  } else settle(at, r, reach);
  // Exactly Z protons, mixed through the nucleus: a seeded shuffle (Fisher–Yates), the same
  // picture every time.
  const order = shuffled(A, 11);
  const proton = at.map(() => false);
  for (const i of order.slice(0, Z)) proton[i] = true;
  return { R, r, at, proton };
}

/**
 * Pushes balls that run into each other apart, inside a ball of radius `reach` for their centres,
 * until they lie side by side as packed marbles do: always the same picture.
 */
function settle(at: Vec3[], r: number, reach: number): void {
  for (let round = 0; round < 80; round++) {
    at.forEach((a, i) => {
      for (let j = i + 1; j < at.length; j++) {
        const b = at[j];
        if (!b) continue;
        const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const d = Math.hypot(x, y, z);
        if (d >= 2 * r || d === 0) continue;
        const push = (0.5 * (2 * r - d)) / d;
        a[0] -= push * x;
        a[1] -= push * y;
        a[2] -= push * z;
        b[0] += push * x;
        b[1] += push * y;
        b[2] += push * z;
      }
    });
    for (const a of at) {
      const d = Math.hypot(...a);
      if (d <= reach) continue;
      for (let k = 0; k < 3; k++) a[k as 0 | 1 | 2] *= reach / d;
    }
  }
}

/** Nuclei in the decaying sample (the 2D random picture's N₀). */
export const SAMPLE = 200;
/** The lesson's graphs show this many half-lives; the random run goes through them in STEPS steps. */
export const HALF_LIVES = 5;
export const STEPS = 50;

/** Nuclei left at t in the law N = N₀·2^(−t/T), rounded to whole nuclei. */
export const lawLeft = (t: number, T: number) => Math.round(SAMPLE * remaining(t, T));

/** The step the random run has reached at t. */
export const stepAt = (t: number, T: number) => Math.floor((t / (HALF_LIVES * T)) * STEPS + 1e-9);

/** Steps of the random run: the graph's, and on to a t typed past them. */
export const stepsTo = (t: number, T: number) => Math.max(STEPS, stepAt(t, T));

/** The random run: nuclei left after each step of a tenth of a half-life. */
export const randomRun = (T: number, seed: number, steps = STEPS) =>
  randomDecay(SAMPLE, T, (HALF_LIVES * T) / STEPS, steps, seed);

/** The order in which the sample's nuclei are drawn as decayed (illustration). */
export const decayOrder = (seed: number) => shuffled(SAMPLE, 31 + seed);

/**
 * When each nucleus of the sample decays, the first one first: in the law, when the rounded count
 * drops by one; in the random run, at the step that counts it. Infinity: not in the run.
 */
export const lawTimes = (T: number) =>
  Array.from({ length: SAMPLE }, (_, k) => T * Math.log2(SAMPLE / (SAMPLE - k - 0.5)));
export const runTimes = (run: readonly number[], T: number) =>
  Array.from({ length: SAMPLE }, (_, k) => {
    const step = run.findIndex((left) => left < SAMPLE - k);
    return step < 0 ? Infinity : (step * HALF_LIVES * T) / STEPS;
  });

/** 0 … n − 1 in a seeded random order (Fisher–Yates with the lesson's mulberry32). */
function shuffled(n: number, seed: number): number[] {
  const rnd = seeded(seed);
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j] ?? 0, a[i] ?? 0];
  }
  return a;
}
