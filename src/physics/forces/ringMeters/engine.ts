import type { SimulationEngine } from '@/core/sim/engine';
import { CLOSE_SECONDS } from '@/physics/tension/model';
import type { Params } from '@/physics/types';
import { ringAt, ringInput, type RingMeters } from './model';
import { RING_STILL_SECONDS } from './variants';

/** State: the angles α₁, α₂ (rad) of the moment; every force and reading follows from them. */
export const RS = { a1: 0, a2: 1 } as const;

/** The meters at the moment a state shows; the learner's own angles while there is no state yet. */
export function ringNow(state: Float64Array | null, q: RingMeters): RingMeters {
  const [a1, a2] = [state?.[RS.a1] ?? 0, state?.[RS.a2] ?? 0];
  return a1 > 0 && a2 > 0 ? { ...q, a1, a2 } : q;
}

/** The ring rests on O; a run swings both meters in and out again and ends at the learner's angles. */
export class RingMetersEngine implements SimulationEngine<Params> {
  readonly id = 'phys.ringMeters';
  readonly stateSize = 2;
  dt = 1 / 60;
  private n = 0;
  private q = ringInput({});

  reset(p: Params): void {
    this.q = ringInput(p);
    this.n = 0;
  }

  step(): void {
    this.n++;
  }

  time(): number {
    return this.n * this.dt;
  }

  readState(out: Float64Array): void {
    const { a1, a2 } = ringAt(this.q, this.time());
    out[RS.a1] = a1;
    out[RS.a2] = a2;
  }

  writeState(_s: Float64Array, t: number): void {
    this.n = Math.round(t / this.dt);
  }

  input(): boolean {
    return false;
  }

  finished(): boolean {
    return this.time() >= (this.q.two ? CLOSE_SECONDS : RING_STILL_SECONDS);
  }
}
