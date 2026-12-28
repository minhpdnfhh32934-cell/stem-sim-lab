/**
 * What the 3D view of "Con lắc đơn" draws (pure, no three.js; tested): the bob at angle θ from the
 * vertical (pivot at the origin, the swing in the x–y plane, y up), the swing arc between the
 * model's turning points, the arrow scales, and what the pendulum of this length hangs from.
 */
import type { PendulumInput } from './engine';
import { arrowScales, maxAngle } from './scenes';

export type Vec3 = [number, number, number];

export const bobAt = (q: PendulumInput, th: number): Vec3 => [
  q.L * Math.sin(th),
  -q.L * Math.cos(th),
  0,
];

/** Height of the bench top (m). */
export const BENCH = 0.75;
/** Longest pendulum under the retort stand on the bench and under the workshop's gantry (m). */
export const LONGEST = { bench: 1, gantry: 2.5 } as const;

export type Support = 'bench' | 'gantry' | 'tower';

/** What it hangs from: real sizes, from a stand on the bench to a tower outdoors. */
export const supportFor = (L: number): Support =>
  L <= LONGEST.bench ? 'bench' : L <= LONGEST.gantry ? 'gantry' : 'tower';

export function pendulum3d(q: PendulumInput) {
  const tm = maxAngle(q);
  const arc: Vec3[] =
    tm === null ? [] : Array.from({ length: 41 }, (_, i) => bobAt(q, -tm + (2 * tm * i) / 40));
  const { kv, kf } = arrowScales(q);
  // Shorter than on the 2D picture (one factor for every force): the tip of the weight stays over
  // the bench or the ground.
  const forces = 0.6 * kf;
  const support = supportFor(q.L);
  const full = tm === null || tm > Math.PI / 2 + 1e-9;
  // Larger where the picture has to show the whole circle.
  const r = Math.min(0.42, Math.max(0.009, (full ? 0.068 : 0.052) * q.L));
  const weight = q.m * q.g * forces;
  const clear = { bench: 0.03, gantry: 0.3, tower: 0.7 }[support];
  return {
    arc,
    kv: 0.7 * kv,
    kf: forces,
    support,
    /** Radius of the drawn bob (m): an illustration. */
    r,
    /** It goes higher than the pivot: the protractor is a whole circle. */
    full,
    /** Height of the pivot above the floor (m). */
    pivot: (support === 'bench' ? BENCH : 0) + q.L + Math.max(1.4 * r, r + weight) + clear,
    /** Widest reach of the bob's centre to a side (m). */
    reach: q.L * Math.sin(Math.min(tm ?? Math.PI, Math.PI / 2)),
    /** Highest point of the bob's centre over the pivot (m; 0 below it). */
    over: Math.max(0, -q.L * Math.cos(tm ?? Math.PI)),
  };
}
