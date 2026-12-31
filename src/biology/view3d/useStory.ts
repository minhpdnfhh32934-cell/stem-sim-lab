import type { StoreApi, UseBoundStore } from 'zustand';
import type { ModuleClock } from '@/modules/clock';
import { useClockPlaying, useClockSpeed } from '@/modules/useClockSpeed';
import { shownTime } from '@/ui/three/loop';
import type { Told } from '../storyClock';
import { stepAt, storySeconds, storyTime, type StoryStep } from './primitives/story';

/**
 * A story of the time bar in its 3D view (#481): the scene reads the exact moment on every beat
 * (`clock`), React renders ten times a second while it plays and at once where it stands.
 */
export function useStory<S extends Told>(
  store: UseBoundStore<StoreApi<S>>,
  clock: ModuleClock,
  steps: readonly StoryStep[],
): { step: number; time: number; clock: (() => number) | undefined } {
  const playing = useClockPlaying(clock);
  // The bar gives every step the same stretch, whatever its seconds; in seconds of the real clock.
  const perStep = storySeconds(steps) / steps.length / useClockSpeed(clock);
  const course = store(({ course: c }) =>
    playing && c !== null ? shownTime({ t: c * perStep, playing }) / perStep : c,
  );
  return {
    step: stepAt(steps, course),
    time: storyTime(steps, course),
    clock: playing ? () => storyTime(steps, store.getState().course) : undefined,
  };
}
