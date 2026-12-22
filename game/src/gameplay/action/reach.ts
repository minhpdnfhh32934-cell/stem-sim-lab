/**
 * How high a standing hand really reaches, and whether an elevated target (e.g. the inclined
 * plane's knob) requires climbing onto a nearby bench (`gameplay/player/climb.ts`). Pure; the
 * ActionSystem walks the player next to the bench, climbs up via the real kinematic climb, works
 * the target while standing on the bench, and climbs back down.
 */

/** How far (m) over the eye a standing hand works comfortably (not the interaction distance). */
export const ARM_UP = 0.45;
/** The most height (m) a bench climb can add (matches `CLIMB_MAX_HEIGHT`). */
export const CLIMB_MAX = 1.2;
/** Seconds the ramp's arm takes to be pulled or pushed to its next detent (the sequence's pull). */
export const KNOB_PULL_S = 0.9;

/** The highest point (m) a hand works standing with feet at `feetY`, eye `eyeHeight` over them. */
export const reachTop = (feetY: number, eyeHeight: number): number => feetY + eyeHeight + ARM_UP;

/** How far (m, 0…CLIMB_MAX) the player must climb to work a point at height `y`; 0 within reach. */
export function climbNeeded(y: number, feetY: number, eyeHeight: number): number {
  const over = y - reachTop(feetY, eyeHeight);
  return over <= 0 ? 0 : Math.min(CLIMB_MAX, over);
}

/** Eased 0…1 (smoothstep). */
export const smooth01 = (t: number): number => {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};
