import { create } from 'zustand';

/** Selected hydrogen transition (nUpper → nLower) in the Bohr module. */
export const useBohrStore = create<{ nLower: number; nUpper: number; turn: number }>()(() => ({
  nLower: 2,
  nUpper: 3,
  /** Where the electrons are on their way round, 0…1 (an illustration): at 1 all are back. */
  turn: 0,
}));

export const MAX_N = 7;
