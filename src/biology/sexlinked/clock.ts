import { L } from '../common';
import { storyClock } from '../storyClock';
import type { StoryStep } from '../view3d/primitives/story';
import { STEPS } from './sexlinked3d/layout';
import { restoreSexLinked, useSexLinked } from './store';

const NAME = {
  parents: L('Bố mẹ', 'Parents'),
  gametes: L('Giao tử', 'Gametes'),
  fertilisation: L('Thụ tinh', 'Fertilisation'),
  children: L('Đời con', 'Offspring'),
} as const;

export const CROSS_STORY: readonly StoryStep[] = STEPS.map((s, i) => ({
  seconds: s.end - (STEPS[i - 1]?.end ?? 0),
  text: NAME[s.id],
  name: NAME[s.id],
}));

/** From the parents to their gametes, the four pairs of egg and sperm and their children. */
export const crossClock = storyClock(useSexLinked, () => CROSS_STORY, restoreSexLinked);
