/**
 * Electrons counted from a giver to a taker, one after another (an illustration of the count, not
 * of their path): where each of `n` is at `u` (0…1), 0 still at its giver, 1 at its taker.
 */
export function hops(n: number, u: number): number[] {
  const span = n > 1 ? 1 / 3 : 1;
  const late = n > 1 ? (1 - span) / (n - 1) : 0;
  return Array.from({ length: n }, (_, k) =>
    u >= 1 ? 1 : Math.min(1, Math.max(0, (u - k * late) / span)),
  );
}
