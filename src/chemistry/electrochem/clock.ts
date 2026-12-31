import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { step } from '../common';
import { L } from './card';
import { useMetalStore, type MetalState } from './metalStore';
import { cell, couple, metalWith, reaction } from './model';
import { useElectrochemStore, type ElectrochemState } from './store';

const ALPHA = [step(4, L('Theo quy tắc α', 'By the α rule'))];
const CELL = [
  step(3, L('Kim loại ở anode tan ra', 'The anode dissolves')),
  step(4, L('Electron đi qua dây dẫn', 'Electrons in the wire')),
  step(3, L('Ion ở cathode nhận electron', 'The cathode’s ions take them')),
];
const LEAVES = step(3, L('Kim loại nhường electron', 'The metal gives electrons'));
const HYDROGEN = step(4, L('Khí H₂ thoát ra', 'H₂ gas comes off'));
const PLATED = step(4, L('Kim loại mới bám vào', 'The new metal is deposited'));

/** The α drawn along its way, or one round of the cell's reaction. Null for two equal choices. */
export function electrochemStory({
  tab,
  a,
  b,
  x,
  y,
}: Pick<ElectrochemState, 'tab' | 'a' | 'b' | 'x' | 'y'>): readonly StoryStep[] | null {
  if (tab === 'series') return reaction(couple(a), couple(b)) ? ALPHA : null;
  return cell(couple(x), couple(y)) ? CELL : null;
}

/** The test on screen, as the page shows it; null where the lesson does not try it. */
export function metalTest({
  metal,
  reagent,
  salt,
}: Pick<MetalState, 'metal' | 'reagent' | 'salt'>) {
  const m = couple(metal);
  if (reagent === 'salt' && m.reacts_with_water_lesson !== undefined) return null;
  return metalWith(m, reagent, couple(salt));
}

/** E° < the limit, but the metal is hardly seen to react: the book's rule alone decides here. */
export function onlyMayReact(s: Pick<MetalState, 'metal' | 'reagent' | 'salt'>): boolean {
  const { id, reacts_with_water_lesson: lesson } = couple(s.metal);
  return (
    (metalTest(s)?.reacts ?? false) &&
    ((s.reagent === 'water' && lesson === undefined && id !== 'Mg') ||
      (s.reagent === 'acid' && id === 'Pb'))
  );
}

/** Null when nothing reacts, or hardly anything would be seen to: nothing moves then. */
export function metalStory(s: MetalState): readonly StoryStep[] | null {
  if (s.tab !== 'reactions' || !metalTest(s)?.reaction || onlyMayReact(s)) return null;
  return [LEAVES, s.reagent === 'salt' ? PLATED : HYDROGEN];
}

export const electrochemClock = storyClock<ElectrochemState>(
  useElectrochemStore,
  electrochemStory,
  ({ course = null }) => {
    useElectrochemStore.setState({ course });
  },
);
export const metalClock = storyClock<MetalState>(useMetalStore, metalStory, ({ course = null }) => {
  useMetalStore.setState({ course });
});
