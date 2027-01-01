/**
 * How the balancer's answer is reached on the page: from one of each substance, the ones still
 * missing are added one at a time until every element (and the charge) agrees. The answer is
 * `balance`'s exact one; only the order of adding is chosen here.
 */
import { storyClock } from '@/biology/storyClock';
import { gone, type StoryStep } from '@/biology/view3d/primitives/story';
import { balance, conservationMatrix, parseEquation } from '../balance';
import { L, step } from '../common';
import { formatFormula } from '../formula';
import { useReactionStore, type ReactionState } from './store';

/** shortcut: an equation that needs more additions stands balanced at once; group them if asked for. */
const MOST = 60;

/** `rows`: the conservation matrix (products negative); `c`: the balanced coefficients. */
export function addingOrder(rows: readonly (readonly number[])[], c: readonly number[]): number[] {
  const n = c.map(() => 1);
  const order: number[] = [];
  const total = c.reduce((s, x) => s + x - 1, 0);
  while (order.length < total) {
    const gaps = rows.map((row) => row.reduce((s, a, i) => s + a * (n[i] ?? 0), 0));
    let best = -1;
    let least = Infinity;
    for (const [i, target] of c.entries()) {
      if ((n[i] ?? 0) >= target) continue;
      const gap = rows.reduce((s, row, k) => s + Math.abs((gaps[k] ?? 0) + (row[i] ?? 0)), 0);
      if (gap < least) [best, least] = [i, gap];
    }
    n[best] = (n[best] ?? 0) + 1;
    order.push(best);
  }
  return order;
}

export interface BalanceRun {
  order: readonly number[];
  steps: readonly StoryStep[];
}

let last: { text: string; run: BalanceRun | null } | null = null;

/** Null: nothing to add (it is balanced as written, cannot be, or cannot be read). */
export function balanceRun(text: string): BalanceRun | null {
  if (last?.text === text) return last.run;
  let run: BalanceRun | null = null;
  try {
    const eq = parseEquation(text);
    const result = balance(eq);
    if (result.kind === 'balanced') {
      const missing = result.coefficients.reduce((s, x) => s + x - 1, 0);
      const order =
        missing > MOST ? [] : addingOrder(conservationMatrix(eq).rows, result.coefficients);
      const names = [...eq.reactants, ...eq.products].map((s) => formatFormula(s.text));
      if (order.length)
        run = {
          order,
          steps: order.map((i) =>
            step(
              Math.min(1.2, 12 / order.length),
              L(`Thêm 1 ${names[i] ?? ''}`, `Add 1 ${names[i] ?? ''}`),
            ),
          ),
        };
    }
  } catch {
    // Not an equation yet: the page says what cannot be read.
  }
  last = { text, run };
  return run;
}

/** The coefficients at a place in the story: whole ones, and the growing ones of the bars. */
export function coefficientsAt(
  c: readonly number[],
  run: BalanceRun | null,
  course: number | null,
): { whole: number[]; growing: number[] } {
  if (course === null || !run) return { whole: [...c], growing: [...c] };
  const growing = c.map(() => 1);
  const whole = c.map(() => 1);
  for (const [k, i] of run.order.entries()) {
    const u = gone(course, k);
    growing[i] = (growing[i] ?? 0) + u;
    if (u >= 0.5) whole[i] = (whole[i] ?? 0) + 1;
  }
  return { whole, growing };
}

export const balanceClock = storyClock<ReactionState>(
  useReactionStore,
  (s) => balanceRun(s.equation)?.steps ?? null,
  ({ course = null }) => {
    useReactionStore.setState({ course });
  },
);
