import type { Quat, Vec3 } from '../../core/math';
import { headingOf } from '../interaction/hold';

// Which pieces are "by" an apparatus (owner's feedback 2026-12-04: the assembly view works with the
// pieces the player has brought and set down near the main apparatus). Pure, no allocation.

/**
 * AFFORDANCE: how far (m, across the floor) from an apparatus's box a piece counts as brought for
 * it — on its bench or on the floor beside it: an arm's reach and a step from anywhere round it,
 * measured from its box, so a 1.8 m air track has its pieces counted along its whole length.
 */
export const NEAR_M = 1.5;

/**
 * How far (m) above its box's top or below its box's bottom such a piece may be (the same floor).
 * Measured from the box, not its centre: a timer on the floor at the foot of the 3.3 m free-fall
 * tower lies 1.6 m below the tower's centre, and is by it.
 */
export const NEAR_HEIGHT_M = 1.6;

/** The gap (m) up or down from `point` to the heights a box of `size` at `position` spans; 0 in it. */
export function heightGap(
  position: Readonly<Vec3>,
  size: Readonly<Vec3>,
  point: Readonly<Vec3>,
): number {
  return Math.max(0, Math.abs(point[1] - position[1]) - size[1] / 2);
}

/**
 * The gap (m) across the floor from `point` to the footprint of a box of `size` at `position`,
 * turned by `rotation` (its heading: an apparatus stands upright); 0 over it.
 */
export function footprintGap(
  position: Readonly<Vec3>,
  rotation: Readonly<Quat>,
  size: Readonly<Vec3>,
  point: Readonly<Vec3>,
): number {
  const yaw = headingOf(rotation);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = point[0] - position[0];
  const dz = point[2] - position[2];
  // Into the box's frame: a turn of yaw about +y maps (x, z) to (x·c + z·s, −x·s + z·c).
  const x = dx * c - dz * s;
  const z = dx * s + dz * c;
  const ox = Math.max(0, Math.abs(x) - size[0] / 2);
  const oz = Math.max(0, Math.abs(z) - size[2] / 2);
  return Math.hypot(ox, oz);
}

/** Whether `point` is by the box: within `radius` of its footprint, NEAR_HEIGHT_M of its height. */
export function isNear(
  position: Readonly<Vec3>,
  rotation: Readonly<Quat>,
  size: Readonly<Vec3>,
  point: Readonly<Vec3>,
  radius = NEAR_M,
): boolean {
  return (
    heightGap(position, size, point) <= NEAR_HEIGHT_M &&
    footprintGap(position, rotation, size, point) <= radius
  );
}
