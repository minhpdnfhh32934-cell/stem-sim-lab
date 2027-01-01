import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { MOVING, SUBSTANCES, type Element } from './model';

/** `course`: the place in the reaction shown on the axis (null: after it). Never saved. */
export interface NsState extends Told {
  element: Element;
  /** The substance whose card is open. */
  selected: string;
  /** The reaction shown on the axis, one of `MOVING`. */
  reaction: string;
  /** Formulas the learner placed on the axes themselves (at most 8 each). */
  extraN: string[];
  extraS: string[];
}

export const EXTRA_MAX = 8;

/** The first reaction of an element's lessons that moves it. */
const firstOf = (el: Element) => MOVING.find((r) => r.element === el)?.id ?? '';

export const useNsStore = create<NsState>()(() => ({
  element: 'N',
  selected: 'n2',
  reaction: firstOf('N'),
  extraN: [],
  extraS: [],
  course: null,
}));

const formulas = (v: unknown, old: string[]) =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0 && x.length < 40)
    ? (v as string[]).slice(-EXTRA_MAX)
    : old;

/** Applies saved or chosen values; anything else is ignored. The story is left for its end. */
export function setNs(patch: Partial<Record<Exclude<keyof NsState, 'course'>, unknown>>): void {
  const s = useNsStore.getState();
  const element: Element =
    patch.element === 'N' || patch.element === 'S' ? patch.element : s.element;
  const selected =
    typeof patch.selected === 'string' && SUBSTANCES.some((x) => x.id === patch.selected)
      ? patch.selected
      : s.selected;
  const of = (id: unknown) => MOVING.find((r) => r.id === id && r.element === element)?.id;
  useNsStore.setState({
    element,
    selected,
    reaction: of(patch.reaction) ?? of(s.reaction) ?? firstOf(element),
    course: null,
    extraN: formulas(patch.extraN, s.extraN),
    extraS: formulas(patch.extraS, s.extraS),
  });
}

/** Adds a formula the learner typed to the current element's axis (no duplicates). */
export function addFormula(formula: string): void {
  const s = useNsStore.getState();
  const f = formula.trim();
  if (!f) return;
  const key = s.element === 'N' ? 'extraN' : 'extraS';
  const list = s[key].filter((x) => x !== f);
  setNs({ [key]: [...list, f] });
}

export function removeFormula(formula: string): void {
  const s = useNsStore.getState();
  const key = s.element === 'N' ? 'extraN' : 'extraS';
  setNs({ [key]: s[key].filter((x) => x !== formula) });
}
