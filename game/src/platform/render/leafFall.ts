/**
 * A walk-through door's leaf kicked in, as drawn (Phú 2026-12-01: the fire brigade kicks in the
 * Physics Lab's door). It tips over its bottom edge on the far side of the kick and lands flat on
 * the floor beyond the doorway, falling faster and faster (FALL_S); the leaf the kick struck lands
 * on the other, a little skewed and pushed on. Mended (the call over), it stands up again into its
 * slot (MEND_S). Pure numbers in the leaf entity's frame (its mesh is centred on it, +x its slide,
 * +z through the wall), so a test needs no WebGL.
 */

/** Seconds from standing to flat on the floor, and from the floor up again once mended. */
export const FALL_S = 0.55;
export const MEND_S = 1.4;
/** The struck leaf, lying on the other: propped a little (rad), kicked on farther (m). */
const PROP_RAD = 0.05;
const PUSH_M = 0.15;
/** Each leaf a little out of square once down (rad about the vertical; m along the slide). */
const SKEW_STRUCK = 0.09;
const SKEW_UNDER = -0.05;
const SLIDE_STRUCK = 0.07;
const SLIDE_UNDER = -0.05;

/** The mesh's place (m) and turn (rad: `tilt` about +x, then `yaw` about +y, order YXZ). */
export interface LeafPose {
  x: number;
  y: number;
  z: number;
  tilt: number;
  yaw: number;
}

/**
 * The leaf `u` of the way down (0 standing … 1 flat) towards its `side` (+z or −z), `standX` its
 * slide while standing, `size` its box (width, height, thickness). Writes and returns `out`.
 */
export function leafPose(
  u: number,
  standX: number,
  size: readonly number[],
  side: 1 | -1,
  struck: boolean,
  out: LeafPose,
): LeafPose {
  const h = size[1] ?? 0;
  const d = size[2] ?? 0;
  const v = Math.min(1, Math.max(0, u));
  const e = v * v; // let go: faster and faster
  const tilt = side * (Math.PI / 2 - (struck ? PROP_RAD : 0)) * e;
  // Turned about its bottom edge on the side it falls to: (y, z) = (−h/2, side·d/2).
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const y = -h / 2 + (h / 2) * c + ((side * d) / 2) * s + (struck ? d * e : 0);
  const z = (side * d) / 2 + (h / 2) * s - ((side * d) / 2) * c + (struck ? side * PUSH_M * e : 0);
  const x = standX * (1 - e) + (struck ? SLIDE_STRUCK : SLIDE_UNDER) * e;
  const yaw = side * (struck ? SKEW_STRUCK : SKEW_UNDER) * e;
  // The skew about the entity's vertical: its place turned with it.
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  out.x = x * cy + z * sy;
  out.y = y;
  out.z = -x * sy + z * cy;
  out.tilt = tilt;
  out.yaw = yaw;
  return out;
}
