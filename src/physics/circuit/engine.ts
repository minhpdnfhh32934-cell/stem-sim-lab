import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import { TURN_SECONDS, circuitInput, solveCircuit, turnedR1, withR1 } from './model';

/** State: main current, terminal voltage, power of the external circuit, efficiency, R₁ now. */
export const CE = { I: 0, U: 1, P: 2, H: 3, R1: 4 } as const;

/**
 * A direct-current circuit at steady state, solved again at every step for the R₁ of that moment:
 * a run turns R₁ like a rheostat (`turnedR1`) and ends at the learner's value.
 */
export class CircuitEngine implements SimulationEngine<Params> {
  readonly id = 'phys.circuit';
  readonly stateSize = 5;
  dt = 1 / 60;
  private n = 0;
  private p: Params = {};

  reset(p: Params): void {
    this.p = p;
    this.n = 0;
  }

  step(): void {
    this.n++;
  }

  time(): number {
    return this.n * this.dt;
  }

  readState(out: Float64Array): void {
    const R1 = turnedR1(this.p, this.time());
    const r = solveCircuit(withR1(circuitInput(this.p), R1));
    out[CE.I] = r.I;
    out[CE.U] = r.U;
    out[CE.P] = r.Pout;
    out[CE.H] = r.H;
    out[CE.R1] = R1;
  }

  writeState(_s: Float64Array, t: number): void {
    this.n = Math.round(t / this.dt);
  }

  input(): boolean {
    return false;
  }

  finished(): boolean {
    return this.time() >= TURN_SECONDS;
  }
}
