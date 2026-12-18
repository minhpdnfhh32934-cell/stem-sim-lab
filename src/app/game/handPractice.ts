/**
 * A short practice before SimLab 3D is played by hand (user decision 18/12/2026, "thêm bước làm
 * quen"): the player shows each sign once and sees that the camera reads it. It only checks and
 * teaches. Nothing of it is kept or sent, and the sign net is never tuned to the player (decided
 * 18/12/2026).
 */

/** The signs asked for, in order; 'rest': the arm let down, no hand left in the picture. */
export type PracticeStep = 'walk' | 'back' | 'look' | 'use' | 'rest';
export const PRACTICE_STEPS: readonly PracticeStep[] = ['walk', 'back', 'look', 'use', 'rest'];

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
   * `shown`: what the camera reads for each hand slot in this picture, taken at `t` (s). The same
   * view comes back while nothing it shows has changed.
   */
  read(shown: readonly (PracticeStep | null)[], t: number): PracticeView;
  /** Forget evidence for slots occupied by new hands; other slots keep their own evidence. */
  reset(slots: readonly boolean[]): void;
} {
  let view = PRACTICE_START;
  let index = 0;
  /** When the step began (its first picture). */
  let begun: number | null = null;
  /** Each hand slot keeps its own evidence, so separate hands cannot add their time together. */
  let attempts: (Attempt | null)[] = [];
  return {
    reset(slots) {
      slots.forEach((changed, i) => {
        if (changed) attempts[i] = null;
      });
    },
    read(shown, t) {
      const step = PRACTICE_STEPS[index];
      if (!step) return view;
      begun ??= t;
      for (let i = 0; i < Math.max(shown.length, attempts.length); i++) {
        const matches = shown[i] === step;
        let attempt = attempts[i] ?? null;
        if (attempt && t - attempt.lastMatch > GAP) attempt = null;
        if (!attempt && matches) {
          attempt = { since: t, lastMatch: t, matches: 0, readings: 0, pairs: 0, previous: false };
        }
        if (attempt) {
          attempt.readings++;
          if (matches) {
            if (attempt.previous) attempt.pairs++;
            attempt.matches++;
            attempt.lastMatch = t;
          }
          attempt.previous = matches;
        }
        attempts[i] = attempt;
      }
      const candidates = attempts.filter((attempt): attempt is Attempt => attempt !== null);
      const best = candidates.reduce<Attempt | null>(
        (winner, attempt) =>
          !winner || attempt.matches / attempt.readings > winner.matches / winner.readings
            ? attempt
            : winner,
        null,
      );
      const quality = best ? best.matches / best.readings : 0;
      const held = best
        ? Math.min(0.95, Math.min(1, (best.lastMatch - best.since) / STEADY) * Math.min(1, quality / 0.5))
        : 0;
      let next: PracticeView = { step, held, tip: t - begun >= TIP };
      const passed = candidates.some(
        (attempt) =>
          attempt.lastMatch - attempt.since >= STEADY &&
          attempt.matches / attempt.readings >= 0.5 &&
          attempt.pairs > 0,
      );
      if (passed) {
        index++;
        begun = t;
        attempts = [];
        next = { step: PRACTICE_STEPS[index] ?? null, held: 0, tip: false };
      }
      if (next.step !== view.step || next.held !== view.held || next.tip !== view.tip) view = next;
      return view;
    },
  };
}

interface Attempt {
  since: number;
  lastMatch: number;
  matches: number;
  readings: number;
  pairs: number;
  previous: boolean;
}
