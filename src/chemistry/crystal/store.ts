import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { CRYSTALS, type CrystalId } from './lattice';

/** `course`: the place in the story of the count (null: the whole cell, cut out). Never saved. */
export interface CrystalState extends Told {
  id: CrystalId;
}

export const useCrystalStore = create<CrystalState>(() => ({ id: 'bcc', course: null }));

/** Shows one structure, whole; anything else (an old or broken file) is ignored. */
export function selectCrystal(id: unknown): void {
  if (CRYSTALS.includes(id as CrystalId))
    useCrystalStore.setState({ id: id as CrystalId, course: null });
}
