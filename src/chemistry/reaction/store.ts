import { create } from 'zustand';
import type { Told } from '@/biology/storyClock';
import { reactionById, type ReactionCategory } from '../data/reactions';

/** `course`: the place in the balancer's story (null: balanced). Never saved. */
export interface ReactionState extends Told {
  id: string;
  /**
   * Position on the time bar: the mechanism's frame (fractional between two), or without a
   * mechanism how many substances of the equation are counted.
   */
  t: number;
  /** Pause briefly on every key frame while playing. */
  stepPause: boolean;
  arrows: boolean;
  labels: boolean;
  query: string;
  category: ReactionCategory | 'all' | 'mechanism';
  /** Equation typed in the balancer. */
  equation: string;
}

export const useReactionStore = create<ReactionState>()(() => ({
  id: 'sn2-ch3br',
  t: 0,
  stepPause: true,
  arrows: true,
  labels: true,
  query: '',
  category: 'all',
  equation: 'Fe + O2 -> Fe2O3',
  course: null,
}));

/** An equation typed or picked: its own answer, the story of the one before it is left. */
export function writeEquation(equation: string): void {
  useReactionStore.setState({ equation, course: null });
}

/** The last position: the products of the mechanism, or every substance counted. */
export function lastPosition(id: string): number {
  const r = reactionById(id);
  if (!r) return 0;
  return r.mechanism ? r.mechanism.frames.length - 1 : r.reactants.length + r.products.length;
}

/** A mechanism starts at the reactants; an equation stands with all its atoms counted. */
export function selectReaction(id: string): void {
  useReactionStore.setState({ id, t: reactionById(id)?.mechanism ? 0 : lastPosition(id) });
}
