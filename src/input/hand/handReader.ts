import { sameHand } from './convert';
import { HAND, type HandFrame } from './types';

/** With one hand in view, every n-th frame also looks for a second one. */
export const SECOND_EVERY = 6;
/** After two hands, the tracker for two goes on for this many frames: one is often only missed. */
export const KEEP_TWO = 12;
/** Farther than a hand moves between two frames (picture sizes): it may be another hand. */
const FAR = 0.15;

/** Whether `now` can be the hand `was` of the frame before: joint by joint, whatever its label. */
const follows = (now: HandFrame, was: HandFrame, aspect: number): boolean => {
  if (sameHand(was, now, aspect)) return true;
  const [p, q] = [now.image[HAND.WRIST], was.image[HAND.WRIST]];
  if (!p || !q || now.handedness !== was.handedness) return false;
  return Math.hypot(p.x - q.x, p.y - q.y) <= FAR;
};

/**
 * Which tracker reads a frame when the lessons look for two hands. Looking for two, MediaPipe
 * searches the whole picture again in every frame that shows fewer: about twice the time with one
 * hand. So one hand is followed by a tracker for one, and the tracker for two reads the frame when
 * no hand or both were in view a moment ago, and every `SECOND_EVERY` frames. Each remembers the
 * hands it saw last, so either may miss one or follow another one: a hand in view is gone only when
 * neither sees it.
 */
export function createHandReader(): (
  one: () => HandFrame[],
  two: () => HandFrame[],
  aspect: number,
) => HandFrame[] {
  let before: HandFrame[] = [];
  let frames = 0;
  /** Frames since two hands were in view. */
  let sinceTwo = Infinity;
  return (one, two, aspect) => {
    const missing = (hands: HandFrame[]) =>
      // By number too: a wrong label can make one hand fit both.
      hands.length < before.length ||
      before.some((was) => !hands.some((now) => follows(now, was, aspect)));
    const alone = before.length === 1 && sinceTwo > KEEP_TWO;
    let quick = alone && ++frames % SECOND_EVERY !== 0 ? one() : null;
    let hands = quick ?? [];
    if (!quick || missing(quick)) {
      hands = two();
      if (hands.length < 2 && (quick || missing(hands))) {
        quick ??= one();
        hands = [...hands, ...quick.filter((q) => !hands.some((h) => sameHand(h, q, aspect)))];
      }
    }
    before = hands;
    if (hands.length !== 1) frames = 0;
    sinceTwo = hands.length === 2 ? 0 : sinceTwo + 1;
    return hands;
  };
}
