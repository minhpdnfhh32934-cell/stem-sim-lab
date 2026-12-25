/**
 * What the pictures of "Định luật II Kepler" draw, the 3D view first (pure, no three.js; tested against the model):
 * the orbit laid in a horizontal plane (model x → world x, model y → world −z), the N slices the
 * planet sweeps in equal times (the 2D picture's, each an arc of the model's own positions), and
 * which slice is being swept at time t.
 */
import { A, arc, stateAt, type Orbit } from './model';

export type Vec3 = [number, number, number];

export const toWorld = (x: number, y: number): Vec3 => [x, 0, -y];

/** Arc points per slice (the 2D picture's 48). */
export const SLICE_STEPS = 48;

/** The equal-time slices: each the arc from k·T/N to (k+1)·T/N, in model coordinates. */
export const slices = (o: Orbit) =>
  Array.from({ length: o.N }, (_, k) =>
    arc(o, (k * o.T) / o.N, ((k + 1) * o.T) / o.N, SLICE_STEPS),
  );

/** The slice being swept at time t (any t, the motion repeats every T). */
export function sliceAt(o: Orbit, t: number): number {
  const slice = o.T / o.N;
  return Math.min(o.N - 1, Math.floor((((t % o.T) + o.T) % o.T) / slice));
}

/** How far into slice `k` time t is: 0 at its start, 1 at its end. */
export function sliceShare(o: Orbit, t: number, k = sliceAt(o, t)): number {
  const turn = ((t % o.T) + o.T) % o.T;
  return Math.min(1, Math.max(0, (turn * o.N) / o.T - k));
}

/** Length of v⃗ drawn per unit of speed: 0,45a at perihelion, one scale all round the orbit. */
export function velocityScale(o: Orbit): number {
  const v = stateAt(o, 0);
  return (0.45 * A) / Math.hypot(v.vx, v.vy);
}

/**
 * The side of the planet its name stands on (unit vector): outside the orbit and behind the
 * planet, so neither the orbit nor v⃗ ever runs through it.
 */
export function nameSide(o: Orbit, x: number, y: number, vx: number, vy: number) {
  const out = Math.hypot(x + A * o.e, y) || 1;
  const v = Math.hypot(vx, vy) || 1;
  const dx = (x + A * o.e) / out - vx / v;
  const dy = y / out - vy / v;
  const l = Math.hypot(dx, dy) || 1;
  return { x: dx / l, y: dy / l };
}
