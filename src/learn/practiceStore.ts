import { create } from 'zustand';
import type { Verdict } from './practice';

/**
 * The practice card of the open lesson (#477): which problem is shown, the numbers typed and what
 * the last check said of them. In memory only: it outlives the tab, never the lesson.
 */
interface PracticeState {
  card: number;
  /** Text of each number box ("problem id/answer id"). */
  typed: Record<string, string>;
  /** Last check of each box, with the text it was about: typing again makes it out of date. */
  checked: Record<string, { text: string; verdict: Verdict }>;
}

const START: PracticeState = { card: 0, typed: {}, checked: {} };

export const usePracticeStore = create<PracticeState>()(() => START);

/** Another lesson opens (`sim.open`). */
export function forgetPractice(): void {
  usePracticeStore.setState(START);
}
