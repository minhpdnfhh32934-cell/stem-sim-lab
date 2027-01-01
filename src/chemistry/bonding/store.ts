import { create } from 'zustand';
import { courseOf } from '@/biology/storyClock';
import { HYDRIDES } from '../data/hydrides';
import { checkedTemperature, sweepRange } from '../temperature';
import { COVALENT_MOLECULES } from './covalent';
import { boilingPointIn } from './hydrides';
import { ANIONS, CATIONS } from './ionic';
import { OCTET_MOLECULES } from './octet';

export type TempUnit = 'C' | 'K';

/** Inputs of the four "Liên kết hóa học" topics (Bài 10–13). */
export interface BondingState {
  octet: string;
  covalent: string;
  metal: string;
  nonmetal: string;
  unit: TempUnit;
  /** t° of the hydrides' chart, °C whatever the unit shown. */
  temperatureC: number;
  /** Places in the stories of Bài 10–12 (null: the finished molecule or ions). Never saved. */
  octetCourse: number | null;
  ionicCourse: number | null;
  covalentCourse: number | null;
}

/** The hydrides' boiling points, °C; one without a sourced value has none here. */
export const HYDRIDE_MARKS = HYDRIDES.flatMap((h) => boilingPointIn(h, 'C') ?? []);

export const useBondingStore = create<BondingState>(() => ({
  octet: 'h2o',
  covalent: 'c2h4',
  metal: 'Na',
  nonmetal: 'Cl',
  unit: 'C',
  temperatureC: sweepRange(HYDRIDE_MARKS).rest,
  octetCourse: null,
  ionicCourse: null,
  covalentCourse: null,
}));

const VALID: { [K in 'octet' | 'covalent' | 'metal' | 'nonmetal' | 'unit']: readonly string[] } = {
  octet: OCTET_MOLECULES,
  covalent: COVALENT_MOLECULES,
  metal: CATIONS.map((i) => i.element),
  nonmetal: ANIONS.map((i) => i.element),
  unit: ['C', 'K'],
};

/**
 * The learner's choice, saved inputs (a value outside the lists, from an old or broken file, is
 * ignored) or the clock's place. A new choice is shown finished: its story is left.
 */
export function applyBonding({
  temperatureC,
  octetCourse,
  ionicCourse,
  covalentCourse,
  ...names
}: Partial<BondingState>): void {
  const ok = Object.fromEntries(
    Object.entries(names).filter(
      ([k, v]) => k in VALID && VALID[k as keyof typeof VALID].includes(v),
    ),
  );
  const old = useBondingStore.getState().temperatureC;
  useBondingStore.setState({
    ...ok,
    temperatureC: checkedTemperature(HYDRIDE_MARKS, temperatureC, old),
    octetCourse: courseOf(octetCourse),
    ionicCourse: courseOf(ionicCourse),
    covalentCourse: courseOf(covalentCourse),
  });
}
