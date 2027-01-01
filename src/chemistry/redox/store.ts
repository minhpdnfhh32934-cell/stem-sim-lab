import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { reactionById } from '../data/reactions';

/** `course`: the place in the story of the electrons (null: all of them have gone). Never saved. */
export interface RedoxState extends Told {
  id: string;
  equation: string;
}

/** "Phản ứng oxi hóa – khử": the library reaction shown, and an equation typed to look it up. */
export const useRedoxStore = create<RedoxState>(() => ({
  // The book opens Bài 15 with the blast furnace reaction (SGK tr. 71).
  id: 'fe2o3-co',
  equation: '',
  course: null,
}));

export function selectRedoxReaction(id: unknown): void {
  if (typeof id === 'string' && reactionById(id)) useRedoxStore.setState({ id, course: null });
}
