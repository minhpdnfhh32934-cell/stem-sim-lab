import { HAND, type HandFrame } from './types';

/** With one hand in view, every n-th frame also looks for a second one. */
export const SECOND_EVERY = 6;
/** Farther than a hand moves between two frames (picture sizes): it may be another hand. */
const FAR = 0.15;

const far = (a: HandFrame, b: HandFrame): boolean => {
  const [p, q] = [a.image[HAND.WRIST], b.image[HAND.WRIST]];
  return !p || !q || Math.hypot(p.x - q.x, p.y - q.y) > FAR;
};

/**
 * Which tracker reads a frame when the lessons look for two hands. Looking for two, MediaPipe
 * searches the whole picture again in every frame that shows fewer: about twice the time with one
 * hand. So one hand is followed by a tracker for one. The tracker for two reads the frame when no
 * hand or both were in view, every `SECOND_EVERY` frames, and when the other lost its hand or
 * follows another one: it remembers the hand it saw last, which may come back.
 */
export function createHandReader(): (
  one: () => HandFrame[],
  two: () => HandFrame[],
) => HandFrame[] {
  /** The only hand in view. */
  let alone: HandFrame | null = null;
  let frames = 0;
  return (one, two) => {
    const was = alone;
    let quick = was && ++frames % SECOND_EVERY !== 0 ? one() : null;
    const [hand] = quick ?? [];
    let hands = quick ?? [];
    if (!was || !hand || far(hand, was) || hand.handedness !== was.handedness) {
      hands = two();
      // It lost the hand in view: the quick one may still see it.
      if (was && hands.length < 2 && hands.every((h) => far(h, was))) {
        quick ??= one();
        hands = [...hands, ...quick.filter((q) => hands.every((h) => far(h, q)))];
      }
    }
    alone = hands.length === 1 ? (hands[0] ?? null) : null;
    if (!alone) frames = 0;
    return hands;
  };
}
