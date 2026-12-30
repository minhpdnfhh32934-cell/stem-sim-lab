import { create } from 'zustand';
import { courseOf, type Told } from '../storyClock';
import type { OperonInput, PartState } from './model';

export type OperonState = OperonInput & Told;

/** Opens on the control batch of Monod and Jacob: no lactose, nothing damaged (tr. 18). */
export const useOperon = create<OperonState>()(() => ({
  lactose: false,
  lacI: 'normal',
  operator: 'normal',
  course: null,
}));

const part = (v: unknown, keep: PartState): PartState =>
  v === 'normal' || v === 'broken' ? v : keep;

/** The learner's change, a file's (untrusted) inputs or the clock's place in the story. */
export function restoreOperon(patch: Partial<Record<keyof OperonState, unknown>>): void {
  const s = useOperon.getState();
  useOperon.setState({
    lactose: typeof patch.lactose === 'boolean' ? patch.lactose : s.lactose,
    lacI: part(patch.lacI, s.lacI),
    operator: part(patch.operator, s.operator),
    course: courseOf(patch.course),
  });
}
