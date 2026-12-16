import { HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

/** Where a pointer's hand was in the last frame, in picture widths. */
export interface HandPlace {
  x: number;
  y: number;
  handedness: HandFrame['handedness'];
}

/**
 * What a changed left / right label counts for, as a distance in picture widths.
 * shortcut: hands that cross by more than this between two frames swap what they hold; follow
 * their speed if that is ever seen.
 */
const LABEL_COST = 0.3;
/** Less for a lone hand: a wrong label alone must not move it to the other pointer. */
const LONE_LABEL_COST = 0.15;
/** A lone hand this far from the last one, with the other label, is another hand. */
const JUMP = 0.3;

export const placeOf = (hand: HandFrame, aspect: number): HandPlace => ({
  x: hand.image[HAND.WRIST]?.x ?? 0,
  y: (hand.image[HAND.WRIST]?.y ?? 0) / aspect,
  handedness: hand.handedness,
});

const gap = (a: HandPlace, b: HandPlace): number => Math.hypot(a.x - b.x, a.y - b.y);

const cost = (a: HandPlace, b: HandPlace | null, label = LABEL_COST): number =>
  b ? gap(a, b) + (a.handedness === b.handedness ? 0 : label) : 0;

/**
 * Which pointer each hand of this frame moves (null: no hand). MediaPipe's order can swap between
 * two frames, and a swap would hand a held body over to the other hand. The nearest hand keeps the
 * pointer; the left / right label decides when the hands are close (crossing), not when they are
 * apart, since MediaPipe sometimes gets a label wrong.
 */
export function assignHands(
  hands: readonly HandFrame[],
  last: readonly [HandPlace | null, HandPlace | null],
  aspect: number,
): [HandFrame | null, HandFrame | null] {
  const [a, b] = hands;
  if (!a) return [null, null];
  const place = placeOf(a, aspect);
  if (!b) {
    const [first, second] = last;
    const another = (p: HandPlace) => p.handedness !== place.handedness && gap(p, place) > JUMP;
    // Another hand took over in one frame: the free pointer, so that the body held is let go.
    if (first && !second) return another(first) ? [null, a] : [a, null];
    if (second && !first) return another(second) ? [a, null] : [null, a];
    const nearer = cost(place, second, LONE_LABEL_COST) < cost(place, first, LONE_LABEL_COST);
    return nearer ? [null, a] : [a, null];
  }
  const other = placeOf(b, aspect);
  const kept = cost(place, last[0]) + cost(other, last[1]);
  const swapped = cost(other, last[0]) + cost(place, last[1]);
  return swapped < kept ? [b, a] : [a, b];
}
