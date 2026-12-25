import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import { MODE, fieldAtPoint, fieldSetup, plateField, type FieldSetup } from './model';
import { FE, TRIP_SECONDS, probeAt, probePath, type ProbePath } from './probe';

/**
 * Electrostatics: the charges and their field stand still. A run carries point M along a straight
 * path and back (`probePath`) and gives E where it is; it ends where the learner put M, the point
 * the solution, POE and challenges read. Nothing can be dragged.
 */
export class FieldEngine implements SimulationEngine<Params> {
  readonly id = 'phys.field';
  readonly stateSize = 5;
  dt = 1 / 60;
  private n = 0;
  private s: FieldSetup = fieldSetup({});
  private path: ProbePath = probePath({});

  reset(p: Params): void {
    this.s = fieldSetup(p);
    this.path = probePath(p);
    this.n = 0;
  }

  step(): void {
    this.n++;
  }

  time(): number {
    return this.n * this.dt;
  }

  readState(out: Float64Array): void {
    const { s } = this;
    const { x, y } = probeAt(this.path, this.time());
    const [ex, ey] =
      s.mode === MODE.plates ? plateField(s.plates, x, y) : fieldAtPoint(s.charges, s.k, x, y);
    out[FE.ex] = ex;
    out[FE.ey] = ey;
    out[FE.e] = Math.hypot(ex, ey);
    out[FE.x] = x;
    out[FE.y] = y;
  }

  writeState(_s: Float64Array, t: number): void {
    this.n = Math.round(t / this.dt);
  }

  input(): boolean {
    return false;
  }

  finished(): boolean {
    return this.time() >= TRIP_SECONDS;
  }
}
