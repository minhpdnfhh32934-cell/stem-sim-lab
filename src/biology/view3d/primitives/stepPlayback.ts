/** The playback of an illustrated process in steps (`StepPlayer` draws its controls). */
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/ui/three/availability';
import { usePlayback, type Playback } from '../playback';

/**
 * `total` seconds that play once when the view opens and again for every new `run` of the model.
 * Another `value` of the same run (a slider being dragged) shows the finished picture at once, and
 * so does reduced motion.
 */
export function useStepPlayback(total: number, run: string, value = 0): Playback {
  const playback = usePlayback(total, {
    seconds: total,
    start: prefersReducedMotion() ? total : 0,
    autoplay: true,
  });
  const played = useRef({ run, value });
  useEffect(() => {
    const before = played.current;
    if (before.run === run && before.value === value) return;
    played.current = { run, value };
    if (before.run === run || prefersReducedMotion()) playback.setT(total);
    else playback.replay();
  }, [run, value, total, playback]);
  return playback;
}
