import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { orbitalById } from './hydrogen';

export type OrbitalMode = 'psi' | 'density';

/** `course`: the place in the story of the measurements (null: the whole orbital). Never saved. */
export interface OrbitalState extends Told {
  n: number;
  orbital: string;
  mode: OrbitalMode;
}

export const useOrbitalStore = create<OrbitalState>()(() => ({
  n: 2,
  orbital: 'pz',
  mode: 'psi',
  course: null,
}));

export const MAX_ORBITAL_N = 6;

/** The learner's (or a file's) orbital, shown whole: the story of the one before it is left. */
export function showOrbital(patch: Partial<Omit<OrbitalState, 'course'>>): void {
  useOrbitalStore.setState({ ...patch, course: null });
}

/** n one step up or down, keeping l < n (the orbital falls back to s, as the tray's own n field). */
export function stepN(n: number, orbital: string, by: number): { n: number; orbital: string } {
  const nn = Math.min(MAX_ORBITAL_N, Math.max(1, n + by));
  return { n: nn, orbital: orbitalById(orbital).l < nn ? orbital : 's' };
}
