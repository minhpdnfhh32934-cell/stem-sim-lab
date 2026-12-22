import type { Quat } from '../../core/math';

/**
 * An item's box seen from above (x, z): its centre, half sizes along its own axes and its turn
 * about the vertical. Filled in place (`footprintInto`), read without allocation.
 */
export interface Footprint {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  cos: number;
  sin: number;
}

/** A footprint to fill in later. */
export const emptyFootprint = (): Footprint => ({ x: 0, z: 0, halfX: 0, halfZ: 0, cos: 1, sin: 0 });

/**
 * The footprint of a box centred at `position`, sized `size` (x, y, z) and turned `rotation` (a
 * turn about the vertical, as placements have), into `out`.
 */
export function footprintInto(
  position: Readonly<number[]>,
  size: Readonly<number[]>,
  rotation: Readonly<Quat>,
  out: Footprint,
): Footprint {
  const yaw = 2 * Math.atan2(rotation[1], rotation[3]);
  out.x = position[0] ?? 0;
  out.z = position[2] ?? 0;
  out.halfX = (size[0] ?? 0) / 2;
  out.halfZ = (size[2] ?? 0) / 2;
  out.cos = Math.cos(yaw);
  out.sin = Math.sin(yaw);
  return out;
}

/** The squared distance (m²) from (x, z) to the footprint: 0 over it. */
export function footprintDistanceSq(f: Footprint, x: number, z: number): number {
  const dx = x - f.x;
  const dz = z - f.z;
  // Into the box's own axes (a turn by −yaw about +y).
  const along = Math.abs(dx * f.cos - dz * f.sin) - f.halfX;
  const across = Math.abs(dx * f.sin + dz * f.cos) - f.halfZ;
  const ex = along > 0 ? along : 0;
  const ez = across > 0 ? across : 0;
  return ex * ex + ez * ez;
}
