import { create } from 'zustand';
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
}));

const VALID: { [K in Exclude<keyof BondingState, 'temperatureC'>]: readonly string[] } = {
  octet: OCTET_MOLECULES,
  covalent: COVALENT_MOLECULES,
  metal: CATIONS.map((i) => i.element),
  nonmetal: ANIONS.map((i) => i.element),
  unit: ['C', 'K'],
};

/** Restores saved inputs; a value outside the lists (an old or broken file) is ignored. */
export function applyBonding({ temperatureC, ...names }: Partial<BondingState>): void {
  const ok = Object.fromEntries(
    Object.entries(names).filter(([k, v]) => VALID[k as keyof typeof VALID].includes(v)),
  );
  const old = useBondingStore.getState().temperatureC;
  useBondingStore.setState({
    ...ok,
    temperatureC: checkedTemperature(HYDRIDE_MARKS, temperatureC, old),
  });
}
