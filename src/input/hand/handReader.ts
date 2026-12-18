import { sameHand } from './convert';
import type { HandCount } from './hands';
import { HAND, type HandFrame } from './types';

/** With one hand in view and two looked for, every n-th frame also looks for the second. */
export const SECOND_EVERY = 6;
/**
 * After two hands, the tracker for all goes on for this many frames: one is often only missed. Also
 * after the tracker for one followed a hand that is not kept: it would go on following that hand.
 * The wide tracker, too, reads this many frames after someone else's hand filled the one for all.
 */
export const KEEP_TWO = 12;
/** Farther than a hand moves between two frames (picture sizes): it may be another hand. */
const FAR = 0.15;

/** Whether `now` can be the hand `was` of the frame before: joint by joint, whatever its label. */
export const follows = (now: HandFrame, was: HandFrame, aspect: number): boolean => {
  if (sameHand(was, now, aspect)) return true;
  const [p, q] = [now.image[HAND.WRIST], was.image[HAND.WRIST]];
  if (!p || !q || now.handedness !== was.handedness) return false;
  return Math.hypot(p.x - q.x, p.y - q.y) <= FAR;
};

/**
 * Which tracker reads a frame, `count` hands kept at most. Looking for more hands than it follows,
 * MediaPipe searches the whole picture again in every frame: about twice the time with one hand. So
 * one hand is followed by a tracker for one, and the tracker for all reads the frame when no hand or
 * two were kept a moment ago, and every `SECOND_EVERY` frames when two are looked for. Each
 * remembers the hands it saw last, so either may miss one or follow another one: a hand in view is
 * gone only when neither sees it. `keep` leaves only the player's hands (`nearest.ts`), given those
 * kept in the frame before; only those choose.
 *
 * Following as many hands as it looks for, a tracker searches no more: someone else's hand there
 * would keep the player's out. `wide` looks for more hands than `all`; it reads instead of `all`
 * once `all` found `count` hands and one was not kept, and for `KEEP_TWO` frames: a search of the
 * whole picture in each, paid only while someone else's hand is in the way. Without it, `all`
 * itself looks for more hands than are kept.
 */
export function createHandReader(
  count: HandCount = 2,
): (
  one: () => HandFrame[],
  all: () => HandFrame[],
  aspect: number,
  keep: (found: HandFrame[], before: HandFrame[]) => HandFrame[],
  wide?: () => HandFrame[],
) => HandFrame[] {
  let before: HandFrame[] = [];
  let frames = 0;
  /** Frames since two hands were kept, or since the tracker for one followed a hand not kept. */
  let sinceTwo = Infinity;
  /** Frames left for the wide tracker. */
  let wideFor = 0;
  return (one, all, aspect, keep, wide) => {
    const own = (hands: HandFrame[]) => keep(hands, before);
    if (wideFor > 0) wideFor--;
    const search = () => {
      if (!wide) return all();
      if (wideFor > 0) return wide();
      const found = all();
      if (found.length < count || own(found).length === found.length) return found;
      wideFor = KEEP_TWO;
      return wide();
    };
    /** What the tracker for one found in this frame, kept or not. */
    let followed: HandFrame[] = [];
    const quickly = () => own((followed = one()));
    const missing = (hands: HandFrame[]) =>
      // By number too: a wrong label can make one hand fit both.
      hands.length < before.length ||
      before.some((was) => !hands.some((now) => follows(now, was, aspect)));
    const alone = before.length === 1 && sinceTwo > KEEP_TWO;
    let quick = alone && (count === 1 || ++frames % SECOND_EVERY !== 0) ? quickly() : null;
    let hands = quick ?? [];
    if (!quick || missing(quick)) {
      hands = own(search());
      if (hands.length < 2 && (quick || missing(hands))) {
        quick ??= quickly();
        hands = own([...hands, ...quick.filter((q) => !hands.some((h) => sameHand(h, q, aspect)))]);
      }
    }
    // Someone else's hand, which MediaPipe's tracker for one keeps following while it is in view.
    const elsewhere = followed.some((q) => !hands.some((h) => sameHand(h, q, aspect)));
    before = hands;
    if (hands.length !== 1) frames = 0;
    sinceTwo = hands.length === 2 || elsewhere ? 0 : sinceTwo + 1;
    return hands;
  };
}
