import { L } from '../common';
import { storyClock } from '../storyClock';
import type { StoryStep } from '../view3d/primitives/story';
import { STEPS } from './linkage3d/layout';
import { restoreLinkage, useLinkage, type LinkageState } from './store';

const NAME = {
  prophase: L('Kì đầu I: bắt đôi', 'Prophase I: pairing'),
  crossing: L('Trao đổi chéo', 'Crossing over'),
  gametes: L('Bốn loại giao tử', 'Four kinds of gamete'),
  offspring: L('Đời con Fa', 'Offspring Fa'),
} as const;
/** Without crossing over. */
const NAME_NONE = {
  ...NAME,
  crossing: L('Không trao đổi chéo', 'No crossing over'),
  gametes: L('Hai loại giao tử', 'Two kinds of gamete'),
} as const;

const told = (names: typeof NAME | typeof NAME_NONE): readonly StoryStep[] =>
  STEPS.map((s, i) => ({
    seconds: s.end - (STEPS[i - 1]?.end ?? 0),
    text: names[s.id],
    name: names[s.id],
  }));
const WITH = told(NAME);
const WITHOUT = told(NAME_NONE);

/** Meiosis of the F1 parent and the testcross, with a crossover or (the male) without one. */
export const linkageStory = ({ parent, cells }: Pick<LinkageState, 'parent' | 'cells'>) =>
  parent === 'female' && cells > 0 ? WITH : WITHOUT;

/** The counts of question 2 are a table: nothing moves there. */
export const linkageClock = storyClock(
  useLinkage,
  (s) => (s.tab === 'testcross' ? linkageStory(s) : null),
  restoreLinkage,
);
