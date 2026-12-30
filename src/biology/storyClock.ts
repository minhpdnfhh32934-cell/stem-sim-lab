/**
 * The time bar of a lesson told in steps (#495, `view3d/primitives/story.ts`): it moves the
 * `course` of the lesson's store through the lesson's own setter. The learner's own change leaves
 * the story for its outcome, so the setter of a lesson drops the course with every other input.
 */
import { storeClock, type ModuleClock } from '@/modules/clock';
import { L } from './common';
import { stepAt, storySeconds, type StoryStep } from './view3d/primitives/story';

export interface Told {
  /** Place in the story, 0 … its number of steps (null: its end, the outcome). Never saved. */
  course: number | null;
}

/** A place in a story, unchecked; anything else is the outcome. */
export const courseOf = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

/** The 3D view is still loading, or has no picture yet: the story waits for it. */
const noPictureYet = () =>
  document.querySelector('.stage__skeleton, .bio3d__gl[data-waiting]') !== null;

export function waitsForPicture(clock: ModuleClock): ModuleClock {
  return { ...clock, advance: (dt) => noPictureYet() || clock.advance(dt) };
}

/** `stepsOf`: the story of the part on screen (null: nothing moves there). */
export function storyClock<S extends Told>(
  store: Parameters<typeof storeClock<S>>[0],
  stepsOf: (s: S) => readonly StoryStep[] | null,
  write: (patch: Partial<S>) => void,
): ModuleClock {
  return waitsForPicture(
    storeClock<S>(
      store,
      (s) => {
        const steps = stepsOf(s);
        if (!steps) return null;
        const n = steps.length;
        const i = stepAt(steps, s.course);
        const count = `${String(i + 1)}/${String(n)}`;
        return {
          kind: 'steps',
          at: Math.min(s.course ?? n, n),
          from: 0,
          to: n,
          step: 1,
          fine: 0.005,
          seconds: storySeconds(steps),
          text: steps[i]?.name ?? L(`Bước ${count}`, `Step ${count}`),
        };
      },
      (at, s) => ({ course: at >= (stepsOf(s)?.length ?? 0) ? null : at }) as Partial<S>,
      write,
    ),
  );
}
