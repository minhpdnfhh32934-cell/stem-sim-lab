import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { L, step } from '../common';
import { reactionById } from '../data/reactions';
import { analyzeRedox } from './redox';
import { useRedoxStore, type RedoxState } from './store';

/** One step: the electrons of the equation, one by one. Null where nothing is transferred. */
export function redoxStory(id: string): readonly StoryStep[] | null {
  const r = reactionById(id);
  const a = r && analyzeRedox(r);
  if (a?.kind !== 'redox') return null;
  return [
    step(
      Math.min(10, 3 + 0.6 * a.electrons),
      L('Nhường và nhận electron', 'Electrons given and taken'),
    ),
  ];
}

export const redoxClock = storyClock<RedoxState>(
  useRedoxStore,
  (s) => redoxStory(s.id),
  ({ course = null }) => {
    useRedoxStore.setState({ course });
  },
);
