import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { checkedTemperature, sweepRange } from '../temperature';
import {
  ANIONS,
  GROUP_IA,
  GROUP_IIA,
  IIA_SALT_METALS,
  TRANSITION,
  type Anion,
  type SBlockMetal,
} from './model';

const one = <T extends string>(list: readonly T[], v: unknown, keep: T): T =>
  list.includes(v as T) ? (v as T) : keep;
const num = (v: unknown, lo: number, hi: number, keep: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : keep;

/* ───────── Group IA (Bài 24) ───────── */

export const IA_PROPS = ['radius', 'E', 'mp', 'bp', 'density', 'hardness'] as const;
export type IaProp = (typeof IA_PROPS)[number];

/** The temperatures (°C) a trend chart shows: none when it shows another quantity. */
const marksOf = (metals: readonly SBlockMetal[], prop: IaProp): readonly number[] =>
  prop === 'mp' ? metals.map((m) => m.mp_C) : prop === 'bp' ? metals.map((m) => m.bp_C) : [];

export interface IaState {
  prop: IaProp;
  /** t° of the melting and boiling charts, °C. */
  temperatureC: number;
}

export const iaMarks = ({ prop }: Pick<IaState, 'prop'>) => marksOf(GROUP_IA, prop);

/** Opens on question 1 (tr. 109): the atomic radius down the group. */
export const useIaStore = create<IaState>()(() => ({
  prop: 'radius',
  temperatureC: sweepRange(iaMarks({ prop: 'mp' })).rest,
}));

export function setIa(patch: Partial<Record<keyof IaState, unknown>>): void {
  const s = useIaStore.getState();
  const prop = one(IA_PROPS, patch.prop, s.prop);
  useIaStore.setState({
    prop,
    temperatureC: checkedTemperature(iaMarks({ prop }), patch.temperatureC, s.temperatureC),
  });
}

/* ───────── Group IIA (Bài 25) ───────── */

export const IIA_TABS = ['trends', 'solubility', 'thermal'] as const;
export type IiaTab = (typeof IIA_TABS)[number];
export const IIA_PROPS = ['radius', 'E', 'mp', 'bp', 'density'] as const;
export type IiaProp = (typeof IIA_PROPS)[number];
export const SALTS = ['carbonate', 'nitrate'] as const;
export type Salt = (typeof SALTS)[number];

export interface IiaState {
  tab: IiaTab;
  prop: IiaProp;
  /** The compound picked in the solubility table. */
  metal: (typeof IIA_SALT_METALS)[number];
  anion: Anion;
  salt: Salt;
  /** t° of the melting and boiling charts, °C. */
  temperatureC: number;
}

export const iiaMarks = ({ tab, prop }: Pick<IiaState, 'tab' | 'prop'>) =>
  tab === 'trends' ? marksOf(GROUP_IIA, prop) : [];

/** Opens on CaSO₄ in the solubility table (the experiment of tr. 120). */
export const useIiaStore = create<IiaState>()(() => ({
  tab: 'trends',
  prop: 'radius',
  metal: 'Ca',
  anion: 'SO4',
  salt: 'carbonate',
  temperatureC: sweepRange(iiaMarks({ tab: 'trends', prop: 'mp' })).rest,
}));

export function setIia(patch: Partial<Record<keyof IiaState, unknown>>): void {
  const s = useIiaStore.getState();
  const tab = one(IIA_TABS, patch.tab, s.tab);
  const prop = one(IIA_PROPS, patch.prop, s.prop);
  useIiaStore.setState({
    tab,
    prop,
    metal: one(IIA_SALT_METALS, patch.metal, s.metal),
    anion: one(ANIONS, patch.anion, s.anion),
    salt: one(SALTS, patch.salt, s.salt),
    temperatureC: checkedTemperature(iiaMarks({ tab, prop }), patch.temperatureC, s.temperatureC),
  });
}

/* ───────── Transition metals (Bài 27) ───────── */

export const TM_TABS = ['trends', 'ions', 'titration'] as const;
export type TmTab = (typeof TM_TABS)[number];
export const TM_PROPS = ['mp', 'density', 'conductivity', 'thermal', 'hardness'] as const;
export type TmProp = (typeof TM_PROPS)[number];
export const TM_IDS = TRANSITION.map((m) => m.id);

/** `course`: the place in the story of the ion (null: the ion). Never saved. */
export interface TmState extends Told {
  tab: TmTab;
  prop: TmProp;
  metal: string;
  charge: number;
  /** Volume of KMnO₄ 0,02 M used (mL). */
  v: number;
}

/** Opens on the melting points (question 1a) and on Fe²⁺ (tr. 131). */
export const useTmStore = create<TmState>()(() => ({
  tab: 'trends',
  prop: 'mp',
  metal: 'Fe',
  charge: 2,
  v: 5,
  course: null,
}));

export function setTm(patch: Partial<Record<Exclude<keyof TmState, 'course'>, unknown>>): void {
  const s = useTmStore.getState();
  useTmStore.setState({
    tab: one(TM_TABS, patch.tab, s.tab),
    prop: one(TM_PROPS, patch.prop, s.prop),
    metal: one(TM_IDS, patch.metal, s.metal),
    charge: Math.round(num(patch.charge, 1, 7, s.charge)),
    v: num(patch.v, 0, 25, s.v),
    course: null,
  });
}
