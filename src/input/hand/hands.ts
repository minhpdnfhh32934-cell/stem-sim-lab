import { HAND, type HandFrame } from './types';

/** How many hands the tracker looks for: the lessons use both, the recording page one. */
export type HandCount = 1 | 2;

/** Where a pointer's hand was last seen, in picture widths. */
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
/**
 * Farther than a hand usually moves between two frames (about 0.15). A lone hand is the one that
 * was nearer than this, whatever its label says; farther away, the label decides.
 */
const STRIDE = 0.18;

export const placeOf = (hand: HandFrame, aspect: number): HandPlace => ({
  x: hand.image[HAND.WRIST]?.x ?? 0,
  y: (hand.image[HAND.WRIST]?.y ?? 0) / aspect,
  handedness: hand.handedness,
});

const gap = (a: HandPlace, b: HandPlace): number => Math.hypot(a.x - b.x, a.y - b.y);

const cost = (a: HandPlace, b: HandPlace | null, label = LABEL_COST): number =>
  b ? gap(a, b) + (a.handedness === b.handedness ? 0 : label) : 0;

/**
 * Which pointer each hand of this frame moves (null: no hand); `last`: where each pointer's hand was
 * last seen (null: never). MediaPipe's order can swap between
 * two frames, and a swap would hand a held body over to the other hand. The nearest hand keeps the
 * pointer; the left / right label decides when the hands are close (crossing), not when they are
 * apart, since MediaPipe sometimes gets a label wrong.
 * shortcut: a hand that vanishes in the very frame the other one comes back next to it looks the same
 * as a wrong label, and hands over what it held; ask for a few frames if that is ever seen.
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
    const another = (p: HandPlace) => p.handedness !== place.handedness && gap(p, place) > STRIDE;
    // Another hand took over in one frame: the free pointer, so that the body held is let go.
    if (first && !second) return another(first) ? [null, a] : [a, null];
    if (second && !first) return another(second) ? [a, null] : [null, a];
    const nearer = cost(place, second, STRIDE) < cost(place, first, STRIDE);
    return nearer ? [null, a] : [a, null];
  }
  const other = placeOf(b, aspect);
  const kept = cost(place, last[0]) + cost(other, last[1]);
  const swapped = cost(other, last[0]) + cost(place, last[1]);
  return swapped < kept ? [b, a] : [a, b];
}
