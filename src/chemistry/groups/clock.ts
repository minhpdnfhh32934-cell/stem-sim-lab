import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { step } from '../common';
import { inSubshell, ionConfiguration, TRANSITION } from './model';
import { L } from './text';
import { temperatureClock } from '../temperature';
import {
  iaMarks,
  iiaMarks,
  setIa,
  setIia,
  useIaStore,
  useIiaStore,
  useTmStore,
  type TmState,
} from './store';

/** The metals melt, or boil, one after another on the chart of that property; the others stand still. */
export const groupIAClock = temperatureClock(useIaStore, 'temperatureC', iaMarks, setIa);
export const groupIIAClock = temperatureClock(useIiaStore, 'temperatureC', iiaMarks, setIia);

/** The subshell an atom's `k`-th lost electron comes from: 4s until it is empty, then 3d (tr. 131). */
export const lostFrom = (configuration: string, k: number): '4s' | '3d' =>
  k < inSubshell(configuration, '4s') ? '4s' : '3d';

/** One step for each electron the atom gives. Null outside the ions part. */
export function ionStory({
  tab,
  metal,
  charge,
}: Pick<TmState, 'tab' | 'metal' | 'charge'>): readonly StoryStep[] | null {
  const m = TRANSITION.find((x) => x.id === metal);
  if (tab !== 'ions' || !m || !ionConfiguration(m.configuration, charge)) return null;
  return Array.from({ length: charge }, (_, k) => {
    const from = lostFrom(m.configuration, k);
    return step(2.5, L(`Nhường 1 electron ${from}`, `One ${from} electron leaves`));
  });
}

export const transitionClock = storyClock<TmState>(useTmStore, ionStory, ({ course = null }) => {
  useTmStore.setState({ course });
});
