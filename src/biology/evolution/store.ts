import { create } from 'zustand';
import { courseOf, type Told } from '../storyClock';
import { GEOLOGIC } from './model';

export const EVOLUTION_TABS = ['molecular', 'timescale'] as const;
export type EvolutionTab = (typeof EVOLUTION_TABS)[number];

/** `course`: periods gone by since the oldest began (null: the period picked begins). */
export interface EvolutionState extends Told {
  tab: EvolutionTab;
  /** The period shown in detail on the timescale. */
  period: string;
}

/** Opens on Bảng 19.1; the timescale on the Cretaceous, the end of the dinosaurs. */
export const useEvolution = create<EvolutionState>()(() => ({
  tab: 'molecular',
  period: 'cretaceous',
  course: null,
}));

/** The periods in the order they passed, the oldest first (Bảng 22.1 lists the latest first). */
export const OLDEST_FIRST = [...GEOLOGIC].reverse();

/**
 * The learner's change, a file's (untrusted) inputs or the clock's place on the strip. Another part
 * of the lesson leaves the course alone: the clock still knows it for its own and ends its run.
 */
export function restoreEvolution(patch: Partial<Record<keyof EvolutionState, unknown>>): void {
  const s = useEvolution.getState();
  useEvolution.setState({
    tab: EVOLUTION_TABS.includes(patch.tab as EvolutionTab) ? (patch.tab as EvolutionTab) : s.tab,
    period: GEOLOGIC.some((p) => p.id === patch.period) ? (patch.period as string) : s.period,
    course:
      patch.period === undefined && patch.course === undefined ? s.course : courseOf(patch.course),
  });
}
