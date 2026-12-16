import { HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

interface Wrist {
  x: number;
  y: number;
}

export const wristOf = (hand: HandFrame): Wrist => hand.image[HAND.WRIST] ?? { x: 0, y: 0 };

const distance = (a: Wrist, b: Wrist | null): number => (b ? Math.hypot(a.x - b.x, a.y - b.y) : 0);

/**
 * Which pointer each hand of this frame moves: the one whose hand was nearest in the last frame
 * (null: no hand). MediaPipe's order and its left / right labels can swap between two frames, and
 * a swap would hand a held body over to the other hand.
 */
export function assignHands(
  hands: readonly HandFrame[],
  last: readonly [Wrist | null, Wrist | null],
): [HandFrame | null, HandFrame | null] {
  const [a, b] = hands;
  if (!a) return [null, null];
  const wrist = wristOf(a);
  if (!b) {
    const second = last[1] && (!last[0] || distance(wrist, last[1]) < distance(wrist, last[0]));
    return second ? [null, a] : [a, null];
  }
  const other = wristOf(b);
  const kept = distance(wrist, last[0]) + distance(other, last[1]);
  const swapped = distance(other, last[0]) + distance(wrist, last[1]);
  return swapped < kept ? [b, a] : [a, b];
}
