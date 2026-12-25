import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import {
  CLOSE_SECONDS,
  hanging,
  hangingAt,
  indeterminate,
  tensions,
  weight,
  type Hanging,
} from './model';

/** State: T₁, T₂, P (N) and the angles α₁, α₂ (rad) of the moment. */
export const TS = { T1: 0, T2: 1, P: 2, a1: 3, a2: 4 } as const;

/** One string: nothing changes in a run, so it is short (s). */
const STILL_SECONDS = 5;

/** The lamp at the moment a state shows; the learner's own angles while there is no state yet. */
export function hangingNow(state: Float64Array | null, h: Hanging): Hanging {
  const [a1, a2] = [state?.[TS.a1] ?? 0, state?.[TS.a2] ?? 0];
  // Two vertical strings are refused, so a real state never has both angles at 0.
  return a1 + a2 > 0 ? { ...h, a1, a2 } : h;
}

/**
 * A hanging lamp in balance, solved again at every step for the angles of that moment: a run closes
 * the two strings and opens them again (`hangingAt`), and ends at the learner's angles.
 */
export class TensionEngine implements SimulationEngine<Params> {
  readonly id = 'phys.tension';
  readonly stateSize = 5;
  dt = 1 / 60;
  private n = 0;
  private h = hanging({});

  reset(p: Params): void {
    this.h = hanging(p);
    this.n = 0;
  }

  step(): void {
    this.n++;
  }

  time(): number {
    return this.n * this.dt;
  }

  readState(out: Float64Array): void {
    const h = hangingAt(this.h, this.time());
    // Two vertical strings: `validate` stops the scene; no NaN reaches the runner.
    const { T1, T2 } = indeterminate(h) ? { T1: 0, T2: 0 } : tensions(h);
    out[TS.T1] = T1;
    out[TS.T2] = T2;
    out[TS.P] = weight(h);
    out[TS.a1] = h.a1;
    out[TS.a2] = h.a2;
  }

  writeState(_s: Float64Array, t: number): void {
    this.n = Math.round(t / this.dt);
  }

  input(): boolean {
    return false;
  }

  finished(): boolean {
    return this.time() >= (this.h.two ? CLOSE_SECONDS : STILL_SECONDS);
  }
}
