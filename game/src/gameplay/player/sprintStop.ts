/**
 * Stopping from a sprint (owner, 2026-12-08): the keys let go at a run, the body does not stop dead
 * but brakes over a few steps. Walking keeps the exact stop it always had. Pure: the player system
 * keeps the way it was going and asks `coastSpeed` for the speed left after each frame.
 *
 * The braking is a constant push of the feet plus a part that grows with speed (a runner brakes
 * hardest at speed, leaning back): dv/dt = −(BRAKE + DRAG·v). Solved exactly per step, so the stop
 * is the same at any frame rate: v(t) = (v₀ + B/k)·e^(−k t) − B/k, until it reaches 0.
 */

/** Faster than this share of the walking speed is a run (sprint): 2.75 m/s at the 2.2 m/s walk. */
export const SPRINT_SHARE = 1.25;
/** The feet's constant braking (m/s²). */
export const BRAKE = 4;
/** The braking that grows with speed (1/s). */
export const DRAG = 3;

/** Whether `speed` (m/s) is a run, for a walk of `walkSpeed` (m/s). */
export const isSprintSpeed = (speed: number, walkSpeed: number): boolean =>
  speed > walkSpeed * SPRINT_SHARE;

/** A coast is judged over at least this long (s): physics moves the capsule in fixed steps. */
export const COAST_WINDOW_S = 0.1;
/** Moving less than this share of what the braking should carry is an obstacle in the way. */
export const BLOCKED_SHARE = 0.3;

/**
 * Whether a coast is blocked: over a window, the capsule moved (`moved`, m) under
 * BLOCKED_SHARE of the `expected` distance (m) the braking commanded (a wall, a bench, a shelf).
 */
export const coastBlocked = (expected: number, moved: number): boolean =>
  expected > 0 && moved < expected * BLOCKED_SHARE;

/** The speed (m/s) left after braking for `dt` seconds from `speed`; 0 once stopped. */
export function coastSpeed(speed: number, dt: number, brake = BRAKE, drag = DRAG): number {
  if (speed <= 0 || dt <= 0) return Math.max(0, speed);
  const c = brake / drag;
  return Math.max(0, (speed + c) * Math.exp(-drag * dt) - c);
}

/** How long (s) braking from `speed` takes to stop. */
export function stopTime(speed: number, brake = BRAKE, drag = DRAG): number {
  if (speed <= 0) return 0;
  const c = brake / drag;
  return Math.log((speed + c) / c) / drag;
}

/** How far (m) braking from `speed` goes before it stops. */
export function stopDistance(speed: number, brake = BRAKE, drag = DRAG): number {
  if (speed <= 0) return 0;
  const c = brake / drag;
  const t = stopTime(speed, brake, drag);
  return ((speed + c) * (1 - Math.exp(-drag * t))) / drag - c * t;
}
