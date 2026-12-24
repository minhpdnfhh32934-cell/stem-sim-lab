const DEG = Math.PI / 180;

/** Illustrative start values; the teacher's review is pending (DATA_REVIEW LES-L10F-*). */
export const RING_METERS_DEFAULTS = {
  pull: 2,
  a1: 30 * DEG,
  a2: 45 * DEG,
  Fc: 4,
  div: 0.1,
} as const;

/** Angles a meter can be set to, from the line opposite to the cord (rad). */
export const RING_ANGLE = { min: 15, max: 75 } as const;

/** The force meters: range (N), spring (N/m) and the smallest divisions (N) to choose from. */
export const RING_METER = { range: 10, stiffness: 50, divisions: [0.05, 0.1, 0.2] } as const;

/** Sizes on the board (m), and the length of an arrow of 1 N. */
export const RING_SIZE = {
  /** Outer radius of the steel ring. */
  ring: 0.015,
  string: 0.15,
  /** Radius of the little hooks at both ends of a meter. */
  hook: 0.012,
  /** The rod between hook and tube when the meter reads 0. */
  neck: 0.01,
  tube: 0.35,
  /** The pointer at 0 N, from the outer end of the tube. */
  zero: 0.07,
  cord: 0.2,
  protractor: 0.12,
  board: { width: 1.6, height: 1.1, belowO: 0.3 },
  arrowPerNewton: 0.08,
} as const;

/** One meter: nothing changes in a run, so it is short (s). */
export const RING_STILL_SECONDS = 2;
