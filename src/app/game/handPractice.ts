/**
 * A short practice before SimLab 3D is played by hand (user decision 18/12/2026, "thêm bước làm
 * quen"): the player shows each sign once and sees that the camera reads it. It only checks and
 * teaches. Nothing of it is kept or sent, and the sign net is never tuned to the player: tuned to
 * each of 13 people it had not learnt from, it lost more than 2 points for 4 of them (18/12/2026).
 */

/** The signs asked for, in order; 'rest': the arm let down, no hand left in the picture. */
export type PracticeStep = 'walk' | 'look' | 'use' | 'rest';
export const PRACTICE_STEPS: readonly PracticeStep[] = ['walk', 'look', 'use', 'rest'];

/** A step passes once its sign has been read this long (s). */
const STEADY = 0.5;
/**
 * Not read for longer than this (s), the sign starts its time again: at 10 readings a second, two
 * missed or misread ones in a row do not.
 */
const GAP = 0.35;
/** Not passed after this long (s), a step shows a tip. */
const TIP = 4;

export interface PracticeView {
  /** The step to show; null: every step has passed. */
  step: PracticeStep | null;
  /** How much of its time the sign asked for has been read, 0..1. */
  held: number;
  tip: boolean;
}

export const PRACTICE_START: PracticeView = { step: 'walk', held: 0, tip: false };

export function createHandPractice(): {
  /**
   * `shown`: what the camera reads in this picture, taken at `t` (s). The same view comes back while
   * nothing it shows has changed.
   */
  read(shown: readonly PracticeStep[], t: number): PracticeView;
} {
  let view = PRACTICE_START;
  let index = 0;
  /** When the step began (its first picture), and since when and until when its sign was read. */
  let begun: number | null = null;
  let since = 0;
  let last = Number.NEGATIVE_INFINITY;
  return {
    read(shown, t) {
      const step = PRACTICE_STEPS[index];
      if (!step) return view;
      begun ??= t;
      if (shown.includes(step)) {
        if (t - last > GAP) since = t;
        last = t;
      }
      const held = t - last > GAP ? 0 : Math.min(1, (last - since) / STEADY);
      let next: PracticeView = { step, held, tip: t - begun >= TIP };
      if (held >= 1) {
        index++;
        begun = t;
        last = Number.NEGATIVE_INFINITY;
        next = { step: PRACTICE_STEPS[index] ?? null, held: 0, tip: false };
      }
      if (next.step !== view.step || next.held !== view.held || next.tip !== view.tip) view = next;
      return view;
    },
  };
}
