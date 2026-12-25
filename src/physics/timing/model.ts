/**
 * Two short falls from rest that measure something (#454): g with a light gate and a timer
 * ('gravityTiming'), and a reaction time with a falling ruler ('reactionRuler'). Pure numbers in SI,
 * heights upward; the pictures (2D and 3D) and the lessons read them from here.
 */
import { PS } from '../projectile/engine';

/** Time (s) to fall the distance `s` (m) from rest. */
export const fallTime = (s: number, g: number): number => Math.sqrt((2 * s) / g);

/** Time since the release (s), from a state of phys.projectile started at rest. */
export const elapsed = (state: Float64Array, g: number): number => Math.abs(state[PS.vy] ?? 0) / g;

/**
 * The stand of the g measurement: heights (m) above the bottom of the catch box, where the body
 * lands. The sizes of the body, the magnet and the box are drawn sizes, not inputs of the motion.
 */
export const STAND = {
  /** The body's lower end while the magnet holds it, and the zero mark of the ruler. */
  release: 1,
  bodyLength: 0.05,
  bodyRadius: 0.015,
  /** Lower face of the electromagnet: the top of the hanging body. */
  magnet: 1.05,
  magnetHeight: 0.05,
  boxHeight: 0.06,
  /** The light gate slides between these distances below the release (m). */
  sMin: 0.05,
  sMax: 0.9,
} as const;

/** Height (m) of the light beam for the gate distance `s`. */
export const gateHeight = (s: number): number => STAND.release - s;

/** The body blocks the beam: its lower end (height `y`) is past the gate and its top is not yet. */
export const beamBroken = (y: number, s: number): boolean =>
  y <= gateHeight(s) && y + STAND.bodyLength >= gateHeight(s);

/** `t` as a timer of smallest division `tau` (0.001 or 0.01 s) shows it: the nearest division. */
export function toDivision(t: number, tau: number): number {
  // k / 1000, not k · 0.001: the second one is off by a round-off that would show in g′.
  // A tie is rounded up whatever round-off made of it (0.0125 / 0.001 = 12.499999999999998).
  return Math.round((t / tau) * (1 + 1e-12)) / Math.round(1 / tau);
}

/** The smallest divisions (s) a timer of this lesson can have. */
export const DIVISIONS: readonly number[] = [0.001, 0.01];

/** Decimals of a reading with the division `tau`: 3 for 0.001 s, 2 for 0.01 s. */
export const decimalsOf = (tau: number): number => (tau < 0.005 ? 3 : 2);

/** What the timer shows `t` seconds after the release: it stops when the body reaches the gate. */
export const timerReading = (t: number, s: number, g: number, tau: number): number =>
  toDivision(Math.min(t, fallTime(s, g)), tau);

export interface Measurement {
  /** Time to the gate (s) and speed there (m/s). */
  t: number;
  v: number;
  /** The timer's reading (s) and g worked out from it (m/s²). */
  reading: number;
  gRead: number;
  /** (g′ − g)/g, and the largest size the division allows: |t − t′| ≤ τ/2, so |g′/g − 1| ≤ (1 + τ/2t′)² − 1. */
  deviation: number;
  maxDeviation: number;
}

export function measure(s: number, g: number, tau: number): Measurement {
  const t = fallTime(s, g);
  const reading = toDivision(t, tau);
  const gRead = (2 * s) / reading ** 2;
  const deviation = gRead / g - 1;
  return {
    t,
    v: g * t,
    reading,
    gRead,
    // Round-off of a reading that is exactly right.
    deviation: Math.abs(deviation) < 1e-12 ? 0 : deviation,
    maxDeviation: (1 + tau / (2 * reading)) ** 2 - 1,
  };
}

/** The falling ruler (m): marks 0 … `length`, zero at its lower end, caught between dMin and dMax. */
export const RULER = { length: 0.5, dMin: 0.01, dMax: 0.5 } as const;

/** How far (m) the ruler has fallen; the engine's height is that of the mark `d` above the fingers. */
export const rulerFallen = (state: Float64Array, d: number): number => d - (state[PS.y] ?? 0);

/** Marks of a centimetre ruler that stay apart on screen: a tick and a number every … cm. */
export function markSteps(pxPerMetre: number): { tick: number; label: number } {
  const every = (px: number, steps: number[]) =>
    steps.find((cm) => (cm / 100) * pxPerMetre >= px) ?? 100;
  return { tick: every(2.5, [1, 5, 10, 50]), label: every(19, [5, 10, 20, 50]) };
}
