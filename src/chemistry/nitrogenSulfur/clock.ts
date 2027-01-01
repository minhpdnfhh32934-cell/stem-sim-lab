import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { L, step } from '../common';
import { signed } from '../redox/oxidation';
import { changesOf, MOVING } from './model';
import { useNsStore, type NsState } from './store';

/** One step for each way the element goes ("S: +4 → 0", then "S: −2 → 0"). */
export function nsStory(reaction: string): readonly StoryStep[] | null {
  const r = MOVING.find((x) => x.id === reaction);
  if (!r) return null;
  return changesOf(r).map((c) => {
    const name = `${c.el}: ${signed(c.from)} → ${signed(c.to)}`;
    return step(4, L(name, name));
  });
}

export const nsClock = storyClock<NsState>(
  useNsStore,
  (s) => nsStory(s.reaction),
  ({ course = null }) => {
    useNsStore.setState({ course });
  },
);
