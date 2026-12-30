/**
 * A short story told once by a 3D lesson that has states but no law in time (a repressor letting
 * go of its operator, a piece of a chromosome turning round): it plays when the view opens and
 * when the learner chooses another state, then rests on the outcome; it can be paused, scrubbed
 * and played again. With reduced motion the outcome stands there at once. The order of the steps is
 * the lesson's; their lengths are illustration, so no time is ever shown.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { LocalizedText } from '@/core/data/dataset';
import { prefersReducedMotion } from '@/ui/three/availability';
import { usePlayback, type Playback } from '../playback';

export interface StoryStep {
  /** Real seconds the step plays in (illustration). */
  seconds: number;
  text: LocalizedText;
}

export const storySeconds = (steps: readonly StoryStep[]): number =>
  steps.reduce((sum, s) => sum + s.seconds, 0);

/** Index of the step at t (the last one at the end). */
export function stepAt(steps: readonly StoryStep[], t: number): number {
  let end = 0;
  for (let i = 0; i < steps.length; i++) {
    end += steps[i]?.seconds ?? 0;
    if (t < end) return i;
  }
  return Math.max(0, steps.length - 1);
}

/** Plays `steps` once now, and once more whenever `key` (the lesson's inputs) changes. */
export function useStory(steps: readonly StoryStep[], key: string): Playback & { step: number } {
  const span = storySeconds(steps);
  const still = prefersReducedMotion();
  const playback = usePlayback(span, { seconds: span, start: still ? span : 0, autoplay: true });
  const latest = useRef(playback);
  useLayoutEffect(() => {
    latest.current = playback;
  });
  const told = useRef(key);
  useEffect(() => {
    if (told.current === key) return;
    told.current = key;
    if (prefersReducedMotion()) latest.current.setT(span);
    else latest.current.replay();
  }, [key, span]);
  return { ...playback, step: stepAt(steps, playback.t) };
}
