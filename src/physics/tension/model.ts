import type { Params } from '../types';

/**
 * A lamp of mass m hangs from a knot held by one vertical string, or by two strings that make
 * angles α₁ (left) and α₂ (right) with the vertical (VL10 Bài 17: trọng lực và lực căng).
 * Everything is at rest: the tensions balance the weight at the knot.
 */
export interface Hanging {
  m: number;
  g: number;
  two: boolean;
  /** Angles with the vertical (rad), 0 ≤ α < π/2. */
  a1: number;
  a2: number;
}

export function hanging(p: Params): Hanging {
  return {
    m: p.m ?? 2,
    g: p.g ?? 9.81,
    two: Math.round(p.strings ?? 2) === 2,
    a1: p.a1 ?? Math.PI / 6,
    a2: p.a2 ?? Math.PI / 3,
  };
}

export const weight = (h: Hanging) => h.m * h.g;

/** A run with two strings: they close and open again in this many seconds. */
export const CLOSE_SECONDS = 10;

/** 1 at the start of a run, 0 halfway, exactly 1 at its end: it ends at the learner's values. */
export const backAndForth = (t: number) => Math.min(1, Math.abs(1 - (2 * t) / CLOSE_SECONDS));

/**
 * The lamp at time t of a run: both angles close to a quarter and open again, slowly enough for it
 * to balance at every moment. One string has nothing to close.
 */
export function hangingAt(h: Hanging, t: number): Hanging {
  const share = 0.25 + 0.75 * backAndForth(t);
  return h.two ? { ...h, a1: h.a1 * share, a2: h.a2 * share } : h;
}

/** Two vertical strings share the load in a way statics cannot tell (it depends on stretch). */
export const indeterminate = (h: Hanging) => h.two && h.a1 + h.a2 < 1e-9;

/** Lamy's rule: T₁ = P·sin α₂ / sin(α₁ + α₂), T₂ = P·sin α₁ / sin(α₁ + α₂). One string: T = P. */
export function tensions(h: Hanging): { T1: number; T2: number } {
  const P = weight(h);
  if (!h.two) return { T1: P, T2: 0 };
  const s = Math.sin(h.a1 + h.a2);
  return { T1: (P * Math.sin(h.a2)) / s, T2: (P * Math.sin(h.a1)) / s };
}

/**
 * Independent check: the two balance equations at the knot solved as a linear system
 * (Cramer's rule), no trigonometric identity used.
 * Horizontal: −T₁ sin α₁ + T₂ sin α₂ = 0; vertical: T₁ cos α₁ + T₂ cos α₂ = P.
 */
export function tensionsByComponents(h: Hanging): { T1: number; T2: number } | null {
  if (!h.two) return { T1: weight(h), T2: 0 };
  const [a, b, c, d] = [-Math.sin(h.a1), Math.sin(h.a2), Math.cos(h.a1), Math.cos(h.a2)];
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  const P = weight(h);
  // [a b; c d]·[T1; T2] = [0; P]
  return { T1: (0 * d - b * P) / det, T2: (a * P - c * 0) / det };
}

/**
 * The picture (m). The problem gives angles, no lengths: the knot hangs 1 m below the beam, or less
 * when flat cables would need more than 4 m of beam, so every angle is drawn true.
 */
export const HANG = { depth: 1, beam: 4, drop: 0.6, lamp: 0.24, maxAngle: 85 } as const;

/**
 * Depth of the knot below the beam and where the cables are hooked, measured from above the knot.
 * `now`: the angles of a moment of the run; the knot keeps the depth of the learner's own angles.
 */
export function hangingLayout(
  h: Hanging,
  now: Hanging = h,
): { depth: number; left: number; right: number } {
  if (!h.two) return { depth: HANG.depth, left: 0, right: 0 };
  const depth = Math.min(HANG.depth, HANG.beam / (Math.tan(h.a1) + Math.tan(h.a2)));
  return { depth, left: -depth * Math.tan(now.a1), right: depth * Math.tan(now.a2) };
}

/**
 * The angle (rad, whole degrees) that puts the hook of one cable at `x`: `hangingLayout` inverted
 * exactly, the other angle kept. With the other cable vertical the hook reaches the end of the beam
 * at 76°; steeper settings are left to the slider.
 */
export function angleOfHook(h: Hanging, side: 'left' | 'right', x: number): number {
  const out = Math.min(HANG.beam, Math.max(0, side === 'left' ? -x : x));
  const other = Math.tan(side === 'left' ? h.a2 : h.a1);
  const tan = out + other <= HANG.beam ? out : (out * other) / (HANG.beam - out);
  const deg = Math.round((Math.atan(tan) * 180) / Math.PI);
  // Two vertical cables cannot be solved: a hand never leaves both at 0°.
  return (Math.min(HANG.maxAngle, Math.max(other === 0 ? 1 : 0, deg)) * Math.PI) / 180;
}

/** Longest arrow (m): the lower cable, which carries the weight, stays longer than its own arrow. */
export const LONGEST_ARROW = 0.42;

/**
 * Metres of arrow per newton, one scale for the forces on the knot and on the lamp: the largest is
 * `longest` long, and no tension reaches its own hook. From the learner's angles, where the
 * tensions of a run are largest, it holds for the whole run.
 */
export function forceScale(h: Hanging, longest: number): number {
  const { T1, T2 } = indeterminate(h) ? { T1: 0, T2: 0 } : tensions(h);
  const { depth, left, right } = hangingLayout(h);
  const cap = (T: number, x: number) => (T > 0 ? (0.75 * Math.hypot(depth, x)) / T : Infinity);
  return Math.min(longest / Math.max(weight(h), T1, T2), cap(T1, left), cap(T2, right));
}
