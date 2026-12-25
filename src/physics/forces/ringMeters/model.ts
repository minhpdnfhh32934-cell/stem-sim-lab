/**
 * Two force meters hold a small ring against a stretched rubber cord, then one meter does it alone
 * (VL10 Bài 22, #477). The ring stays on the mark O: only statics, in the plane of the board, with
 * O as origin, x to the right and y up; the cord pulls straight down.
 */
import type { Params } from '@/physics/types';
import { backAndForth } from '@/physics/tension/model';
import { toDivision } from '@/physics/timing/model';
import { forceSet, resultant, resultantByAngles } from '@/physics/forces/model';
import { RING_ANGLE, RING_METER, RING_METERS_DEFAULTS, RING_SIZE } from './variants';

export interface RingMeters {
  /** Both meters on the ring, or one in their place. */
  two: boolean;
  /** Angles (rad) of meters 1 (left) and 2 (right) from the line opposite to the cord. */
  a1: number;
  a2: number;
  /** Pull of the cord while the ring is on O (N). */
  Fc: number;
  /** Smallest division of the meters (N). */
  div: number;
}

export function ringInput(p: Params): RingMeters {
  const d = RING_METERS_DEFAULTS;
  return {
    two: Math.round(p.pull ?? d.pull) === 2,
    a1: p.a1 ?? d.a1,
    a2: p.a2 ?? d.a2,
    Fc: p.Fc ?? d.Fc,
    div: p.div ?? d.div,
  };
}

/**
 * The meters at time t of a run: both swing in to the smallest angle and out again, slowly enough
 * for the ring to balance on O at every moment. One meter has nothing to swing.
 */
export function ringAt(q: RingMeters, t: number): RingMeters {
  const least = (RING_ANGLE.min * Math.PI) / 180;
  const inwards = 1 - backAndForth(t);
  const swing = (a: number) => a - (a - least) * inwards;
  return q.two ? { ...q, a1: swing(q.a1), a2: swing(q.a2) } : q;
}

/** Decimals a reading is written with: 0.05 N needs two. */
export const readingDecimals = (div: number): number => (div < 0.1 ? 2 : 1);

/** The two forces by the sine rule in the triangle of forces. */
export function meterForces(q: RingMeters): { F1: number; F2: number } {
  const s = Math.sin(q.a1 + q.a2);
  return { F1: (q.Fc * Math.sin(q.a2)) / s, F2: (q.Fc * Math.sin(q.a1)) / s };
}

/**
 * The same two forces from the balance along each axis, solved as a linear system (Cramer):
 * −F₁ sin α₁ + F₂ sin α₂ = 0, F₁ cos α₁ + F₂ cos α₂ = F_c.
 */
export function meterForcesByComponents(q: RingMeters): { F1: number; F2: number } {
  const [a, b] = [-Math.sin(q.a1), Math.sin(q.a2)];
  const [c, d] = [Math.cos(q.a1), Math.cos(q.a2)];
  const det = a * d - b * c;
  return { F1: (-b * q.Fc) / det, F2: (a * q.Fc) / det };
}

/** Two forces of the meters as arrows from O, for `resultant` (components) and its check. */
const pair = (q: RingMeters, F1: number, F2: number) =>
  forceSet({ count: 2, F1, F2, a1: Math.PI / 2 + q.a1, a2: Math.PI / 2 - q.a2 });

export interface RingReadings {
  /** What the meters show: 1 and 2 together, and one alone in their place (N). */
  r1: number;
  r2: number;
  r: number;
  /** The resultant built from r1 and r2: its components and its size (N). */
  x: number;
  y: number;
  R: number;
  /** R − r, and the largest size it can have: half a division for each of the three readings. */
  difference: number;
  bound: number;
}

export function readings(q: RingMeters): RingReadings {
  const { F1, F2 } = meterForces(q);
  const [r1, r2, r] = [F1, F2, q.Fc].map((F) => toDivision(F, q.div)) as [number, number, number];
  const { x, y } = resultant(pair(q, r1, r2));
  const R = resultantByAngles(pair(q, r1, r2));
  // Only the round-off of readings that agree exactly.
  const difference = Math.abs(R - r) < 1e-12 ? 0 : R - r;
  return { r1, r2, r, x, y, R, difference, bound: 1.5 * q.div };
}

/**
 * Distances (m) from O along a meter that pulls with `F`. Its rod slides out of the tube by F/k and
 * takes the pointer along, so the tube moves away from O and the pointer runs down its scale.
 */
export function meterLine(F: number) {
  const { ring, string, hook, neck, tube, zero } = RING_SIZE;
  const stretch = F / RING_METER.stiffness;
  const hookAt = ring + string + hook;
  const inner = hookAt + hook + neck + stretch;
  const outer = inner + tube;
  return {
    string: [ring, ring + string] as const,
    hook: hookAt,
    inner,
    pointer: outer - zero - stretch,
    outer,
    foot: outer + hook,
  };
}

/** Unit vector from O along meter 1 (`side` −1, on the left) or 2 (+1). */
export const meterDirection = (side: -1 | 1, a: number) =>
  [side * Math.sin(a), Math.cos(a)] as const;

/** The meters on the board now: how each is turned, what pulls it and what it shows. */
export function metersOnBoard(q: RingMeters) {
  const { F1, F2 } = meterForces(q);
  const { r1, r2, r } = readings(q);
  return q.two
    ? [
        { side: -1 as const, a: q.a1, F: F1, reading: r1, symbol: 'r_1' },
        { side: 1 as const, a: q.a2, F: F2, reading: r2, symbol: 'r_2' },
      ]
    : [{ side: 1 as const, a: 0, F: q.Fc, reading: r, symbol: 'r' }];
}

/** The angle (rad) a meter takes when its outer end is pulled to (x, y): whole degrees, in range. */
export function angleOfHandle(side: -1 | 1, x: number, y: number): number {
  const deg = (Math.atan2(side * x, y) * 180) / Math.PI;
  return (Math.min(RING_ANGLE.max, Math.max(RING_ANGLE.min, Math.round(deg))) * Math.PI) / 180;
}
