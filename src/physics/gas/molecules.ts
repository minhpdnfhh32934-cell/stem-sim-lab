import { jitter } from '../common/jitter';
import { numberDensity } from './model';

/**
 * The picture of the "Phân tử khí" part (pure): a cube of gas with as many molecules as the number
 * density μ = p/kT puts in it, each flying at √(v̄²) and bouncing off the walls. An illustration:
 * one speed for all, no collisions between the molecules, places and directions fixed at random.
 */

/** Edge of the cube (nm): about 35 molecules at 10⁵ Pa and 273 K, few enough to follow. */
export const BOX = 11;
/** More dots than this are not drawn (the picture says so). */
export const MAX_DRAWN = 400;
/** The picture runs over this long (ps). */
export const FLIGHT_END = 300;

/** The mean number of molecules in the cube: μ·a³. */
export const inBox = (p: number, T: number) => numberDensity(p, T) * (BOX * 1e-9) ** 3;

/** One coordinate after flying straight between two walls 0 and `a`: where, and which way now. */
function fold(x: number, a: number): { at: number; way: 1 | -1 } {
  const u = ((x % (2 * a)) + 2 * a) % (2 * a);
  return u <= a ? { at: u, way: 1 } : { at: 2 * a - u, way: -1 };
}

/** Molecule k after `t` ps at `v` m/s: its place (nm) and velocity (nm/ps) in the picture's plane. */
export function moleculeAt(k: number, v: number, t: number) {
  const a = 2 * Math.PI * jitter(k, 3);
  const speed = v * 1e-3; // 1 m/s = 10⁻³ nm/ps
  const [vx, vy] = [speed * Math.cos(a), speed * Math.sin(a)];
  const x = fold(BOX * jitter(k, 1) + vx * t, BOX);
  const y = fold(BOX * jitter(k, 2) + vy * t, BOX);
  return { x: x.at, y: y.at, vx: x.way * vx, vy: y.way * vy };
}
