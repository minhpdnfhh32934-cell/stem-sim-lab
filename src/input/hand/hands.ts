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

/** For each pointer, null while it has no known hand. */
export type HandPlaces = readonly [HandPlace | null, HandPlace | null];

const gap = (a: HandPlace, b: HandPlace): number => Math.hypot(a.x - b.x, a.y - b.y);

const cost = (a: HandPlace, b: HandPlace | null): number =>
  b ? gap(a, b) + (a.handedness === b.handedness ? 0 : LABEL_COST) : 0;

/**
 * For a lone hand, from best to worst: its own label or a near place; a pointer that never had a
 * hand; another label far away (another hand, which must not inherit the body held).
 */
const loneCost = (a: HandPlace, b: HandPlace | null): number => {
  if (!b) return 10;
  const d = gap(a, b);
  if (a.handedness === b.handedness) return d;
  return d + (d > STRIDE ? 20 : STRIDE);
};

/**
 * Which pointer each hand of this frame moves (null: no hand); `last`: where each pointer's hand was
 * last seen (null: never). MediaPipe's order can swap between two frames, and a swap would hand a
 * held body over to the other hand. The nearest hand keeps the pointer; the left / right label
 * decides when the hands are close (crossing), not when they are apart, since MediaPipe sometimes
 * gets a label wrong.
 * shortcut: a hand that vanishes in the very frame the other one comes back next to it looks the same
 * as a wrong label, and hands over what it held; ask for a few frames if that is ever seen.
 */
export function assignHands(
  hands: readonly HandFrame[],
  last: HandPlaces,
  aspect: number,
): [HandFrame | null, HandFrame | null] {
  const [a, b] = hands;
  if (!a) return [null, null];
  const place = placeOf(a, aspect);
  if (!b) {
    return loneCost(place, last[1]) < loneCost(place, last[0]) ? [null, a] : [a, null];
  }
  const other = placeOf(b, aspect);
  const kept = cost(place, last[0]) + cost(other, last[1]);
  const swapped = cost(other, last[0]) + cost(place, last[1]);
  return swapped < kept ? [b, a] : [a, b];
}

/**
 * Where each pointer's hand was last seen, after this frame. A hidden hand keeps its last place, so
 * that it is known again when it comes back, unless the hand in view bears its label: then it was
 * that same hand.
 */
export function rememberHands(
  assigned: readonly [HandFrame | null, HandFrame | null],
  last: HandPlaces,
  aspect: number,
): HandPlaces {
  const place = (i: 0 | 1, other: 0 | 1) => {
    if (assigned[i]) return placeOf(assigned[i], aspect);
    return last[i]?.handedness === assigned[other]?.handedness ? null : last[i];
  };
  return [place(0, 1), place(1, 0)];
}
