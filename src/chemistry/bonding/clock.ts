import { storyClock } from '@/biology/storyClock';
import type { StoryStep } from '@/biology/view3d/primitives/story';
import { L, step } from '../common';
import { moleculeById } from '../data/molecules';
import { temperatureClock } from '../temperature';
import { applyBonding, HYDRIDE_MARKS, useBondingStore, type BondingState } from './store';

/** The hydrides boil one after another, those with hydrogen bonds later than their group's trend. */
export const intermolecularForcesClock = temperatureClock(
  useBondingStore,
  'temperatureC',
  () => HYDRIDE_MARKS,
  applyBonding,
  (s) => s.unit,
);

const TOGETHER = step(2.5, L('Các nguyên tử lại gần nhau', 'The atoms come together'));

export const OCTET_STORY = [
  TOGETHER,
  step(3, L('Góp thành cặp dùng chung', 'Electrons pair up')),
  step(4, L('Đếm quanh từng nguyên tử', 'Counted atom by atom')),
] as const;

/** σ first, then π, as many as the molecule's highest bond order asks for. */
export function covalentStory(covalent: string): readonly StoryStep[] {
  const order = Math.max(1, ...(moleculeById(covalent)?.bonds ?? []).map((b) => b.order));
  return [
    TOGETHER,
    step(3, L('Liên kết σ hình thành', 'The σ bonds form')),
    step(3, L('Liên kết π hình thành', 'The π bonds form')),
    step(3, L('Liên kết π thứ hai', 'The second π bond')),
  ].slice(0, 1 + order);
}

export const IONIC_STORY = [
  step(4, L('Nhường và nhận electron', 'Electrons given and taken')),
  step(3, L('Ion trái dấu hút nhau', 'Opposite ions attract')),
] as const;

/** Each lesson keeps its own place: leaving one in the middle does not start another there. */
const clockOf = (
  key: 'octetCourse' | 'ionicCourse' | 'covalentCourse',
  story: (s: BondingState) => readonly StoryStep[],
) =>
  storyClock(
    {
      getState: () => {
        const s = useBondingStore.getState();
        return { ...s, course: s[key] };
      },
      subscribe: useBondingStore.subscribe,
    },
    story,
    ({ course = null }) => {
      useBondingStore.setState({ [key]: course });
    },
  );

export const octetClock = clockOf('octetCourse', () => OCTET_STORY);
export const ionicClock = clockOf('ionicCourse', () => IONIC_STORY);
export const covalentClock = clockOf('covalentCourse', (s) => covalentStory(s.covalent));
