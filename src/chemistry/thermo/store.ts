import { create } from 'zustand';
import { ENTHALPY_REACTION_IDS } from './enthalpy';

/** "Biến thiên enthalpy …": the library reaction shown (the book's methane example by default). */
export const useEnthalpyStore = create<{
  id: string;
  /** The share of the reactants that has reacted, 0 … 1; never saved. */
  reacted: number;
}>(() => ({ id: 'ch4-combustion', reacted: 1 }));

export function selectEnthalpyReaction(id: unknown): void {
  if (typeof id === 'string' && ENTHALPY_REACTION_IDS.includes(id))
    useEnthalpyStore.setState({ id, reacted: 1 });
}

export function setReacted({ reacted }: { reacted?: number }): void {
  if (reacted !== undefined && Number.isFinite(reacted))
    useEnthalpyStore.setState({ reacted: Math.min(1, Math.max(0, reacted)) });
}
