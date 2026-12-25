import type { Params } from '../types';

/**
 * A light ring on a smooth horizontal table pulled by two or three horizontal forces
 * (VL10 Bài 13: tổng hợp và phân tích lực, cân bằng lực). Seen from above: x to the right,
 * y up the page. The ring stays at rest only when the forces balance; otherwise it moves with
 * a = R/m along the resultant.
 */
export interface ForceSet {
  /** Magnitudes (N). */
  F: number[];
  /** Directions (rad), measured from +x counter-clockwise. */
  a: number[];
  m: number;
}

export function forceSet(p: Params): ForceSet {
  const three = Math.round(p.count ?? 3) === 3;
  const F = [p.F1 ?? 3, p.F2 ?? 4];
  const a = [p.a1 ?? 0, p.a2 ?? Math.PI / 2];
  if (three) {
    F.push(p.F3 ?? 4);
    a.push(p.a3 ?? (-127 * Math.PI) / 180);
  }
  return { F, a, m: p.m ?? 1 };
}

/**
 * Resultant by components: R = ΣF (N). `balanced`: the forces cancel, only the rounding of their
 * sum is left, and the resultant is 0. Relative to the forces, so a tiny resultant of tiny forces is still one.
 */
export function resultant(s: ForceSet): {
  x: number;
  y: number;
  size: number;
  angle: number;
  balanced: boolean;
} {
  let x = 0;
  let y = 0;
  s.F.forEach((F, i) => {
    const a = s.a[i] ?? 0;
    x += F * Math.cos(a);
    y += F * Math.sin(a);
  });
  const size = Math.hypot(x, y);
  const balanced = size <= 16 * Number.EPSILON * s.F.reduce((sum, F) => sum + Math.abs(F), 0);
  if (balanced) return { x: 0, y: 0, size: 0, angle: 0, balanced };
  return { x, y, size, angle: Math.atan2(y, x), balanced };
}

/**
 * Independent size of the resultant from the forces' sizes and the angles between them only (no x and
 * y): the law of cosines, one force after the other. It is used through the half-angle h = α/2,
 * R² = ((R₁ + F)cos h)² + ((F − R₁)sin h)², the same R₁² + F² + 2R₁F·cos α that keeps its digits near
 * balance; the two terms also give the direction of the sum so far.
 */
export function resultantByAngles(s: ForceSet): number {
  let size = 0;
  let direction = 0;
  s.F.forEach((F, i) => {
    const half = ((s.a[i] ?? 0) - direction) / 2;
    const p = (size + F) * Math.cos(half);
    const q = (F - size) * Math.sin(half);
    size = Math.hypot(p, q);
    direction += half + Math.atan2(q, p);
  });
  return size;
}

/** Run length: until the ring has moved 1.5 m (at most 3 s); 2 s when it stays at rest. */
export function runLength(s: ForceSet): number {
  const R = resultant(s);
  return R.balanced ? 2 : Math.min(3, Math.sqrt((2 * 1.5 * s.m) / R.size));
}
