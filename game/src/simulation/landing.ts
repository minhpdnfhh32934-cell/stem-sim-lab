import type { Vec3 } from '../core/math';

/**
 * Phase N, D2: where a launched ball first touched the ground, measured from the launcher's foot
 * (the point of the surface it stands on straight below its muzzle). The ball follows the model's
 * path until it meets anything; physics bounces it off what it met first. What the run noted on the
 * way is a flag of its record (`RunRecord.flags`, the CSV) and a red note beside the drawn
 * distance; the model and its values are never changed by it.
 */
export const LANDING_FLAGS = {
  /** It met something (a wall, furniture, a person) before it touched the ground. */
  collided: 'collided',
  /** It touched the ground at another height than the launcher's foot. */
  height: 'height',
} as const;

/** What each landing flag means for the run's values (English: the CSV is never translated). */
export const LANDING_FLAG_NOTES: Readonly<Record<string, string>> = {
  [LANDING_FLAGS.collided]:
    'the ball met something before it landed: the drawn distance is to where it landed after ' +
    "bouncing; the model's values are those of a free flight to the launcher's level",
  [LANDING_FLAGS.height]:
    "the ball landed at another height than the launcher's foot: the drawn distance is the " +
    "straight line between them; the model's range is for level ground at the launcher's foot",
};

/** A surface touched counts as the ground where it faces up within about 26° (its normal's y). */
export const GROUND_NORMAL_Y = 0.9;
/** Landing more than this (m) above or below the launcher's foot is another height. */
export const LEVEL_TOLERANCE_M = 0.02;

export interface Landing {
  /** The launcher's foot (world): below its muzzle, on the surface it stands on. */
  readonly from: Readonly<Vec3>;
  /** Where the ball first touched the ground (world): its lowest point then. */
  readonly to: Readonly<Vec3>;
  /** The straight line's length from `from` to `to` (m): measured, never adjusted. */
  readonly distance: number;
  /** It met something else first (a red note). */
  readonly collided: boolean;
  /** It landed at another height than the launcher's foot (a red note). */
  readonly heightChanged: boolean;
  /** The record's flags for it (`LANDING_FLAGS`), in that order; none for a clean landing. */
  readonly flags: readonly string[];
}

/** Whether a surface with outward unit normal `normal` is ground (faces up). */
export const isGround = (normal: Readonly<Vec3>): boolean => normal[1] >= GROUND_NORMAL_Y;

/** Whether height `y` is the level of the launcher's foot `base` (within LEVEL_TOLERANCE_M). */
export const atLevel = (y: number, base: number): boolean =>
  Math.abs(y - base) <= LEVEL_TOLERANCE_M;

/**
 * Where a ball of `radius` whose centre is at `centre` touches a surface of outward unit normal
 * `normal`: its centre less the radius along the normal, into `out`.
 */
export function touchPoint(
  centre: Readonly<Vec3>,
  radius: number,
  normal: Readonly<Vec3>,
  out: Vec3,
): Vec3 {
  for (let i = 0; i < 3; i++) out[i] = (centre[i] ?? 0) - radius * (normal[i] ?? 0);
  return out;
}

/**
 * The landing measured from the launcher's foot `from` to the touch point `to` (copied): the true
 * distance between them, and its flags — `collided` as the flight reported it, the height changed
 * when `to` is not at the foot's level.
 */
export function measureLanding(
  from: Readonly<Vec3>,
  to: Readonly<Vec3>,
  collided: boolean,
): Landing {
  const heightChanged = !atLevel(to[1], from[1]);
  const flags: string[] = [];
  if (collided) flags.push(LANDING_FLAGS.collided);
  if (heightChanged) flags.push(LANDING_FLAGS.height);
  return {
    from: [from[0], from[1], from[2]],
    to: [to[0], to[1], to[2]],
    distance: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
    collided,
    heightChanged,
    flags,
  };
}
