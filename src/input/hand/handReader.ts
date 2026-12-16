import type { HandFrame } from './types';

/** With one hand in view, every n-th frame also looks for a second one. */
export const SECOND_EVERY = 6;

/**
 * Which tracker reads a frame when the lessons look for two hands. Looking for two, MediaPipe
 * searches the whole picture again in every frame that shows fewer: about twice the time with one
 * hand. So one hand is followed by a tracker for one, and the tracker for two reads the frame
 * when no hand or both were in view, when the other lost its hand, and every `SECOND_EVERY`
 * frames.
 */
export function createHandReader(): (
  one: () => HandFrame[],
  two: () => HandFrame[],
) => HandFrame[] {
  let inView = 0;
  let alone = 0;
  return (one, two) => {
    let hands: HandFrame[] = [];
    if (inView === 1 && ++alone % SECOND_EVERY !== 0) hands = one();
    if (hands.length === 0) hands = two();
    inView = hands.length;
    if (inView !== 1) alone = 0;
    return hands;
  };
}
