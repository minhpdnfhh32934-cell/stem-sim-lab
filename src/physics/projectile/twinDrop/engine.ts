import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '@/physics/types';

/** Shared-clock free fall for two shots: [y1, v1, y2, v2, landed1, landed2]. */
export class TwinDropEngine implements SimulationEngine<Params> {
  readonly id = 'phys.twinDrop';
  readonly stateSize = 6;
  dt = 1 / 240;
  private t = 0;
  private h1 = 4;
  private h2 = 8;
  private g = 9.81;
  private t1 = 0;
  private t2 = 0;
  private endTime = 0;
  private y1 = 4;
  private y2 = 8;
  private v1 = 0;
  private v2 = 0;
  private landed1 = false;
  private landed2 = false;

  reset(p: Params): void {
    this.h1 = p.h1 ?? 4;
    this.h2 = p.h2 ?? 8;
    this.g = p.g ?? 9.81;
    this.t1 = Math.sqrt((2 * this.h1) / this.g);
    this.t2 = Math.sqrt((2 * this.h2) / this.g);
    this.endTime = Math.max(this.t1, this.t2);
    this.t = 0;
    this.y1 = this.h1;
    this.y2 = this.h2;
    this.v1 = 0;
    this.v2 = 0;
    this.landed1 = false;
    this.landed2 = false;
  }

  step(): void {
    if (this.finished()) return;
    const next = Math.min(this.t + this.dt, this.endTime);
    this.t = next;
    if (next >= this.t1) {
      this.y1 = 0;
      this.v1 = 0;
      this.landed1 = true;
    } else {
      this.y1 = this.h1 - 0.5 * this.g * next * next;
      this.v1 = this.g * next;
    }
    if (next >= this.t2) {
      this.y2 = 0;
      this.v2 = 0;
      this.landed2 = true;
    } else {
      this.y2 = this.h2 - 0.5 * this.g * next * next;
      this.v2 = this.g * next;
    }
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out[0] = this.y1;
    out[1] = this.v1;
    out[2] = this.y2;
    out[3] = this.v2;
    out[4] = this.landed1 ? 1 : 0;
    out[5] = this.landed2 ? 1 : 0;
  }

  writeState(state: Float64Array, time: number): void {
    this.y1 = state[0] ?? 0;
    this.v1 = state[1] ?? 0;
    this.y2 = state[2] ?? 0;
    this.v2 = state[3] ?? 0;
    this.landed1 = (state[4] ?? 0) > 0.5;
    this.landed2 = (state[5] ?? 0) > 0.5;
    this.t = Math.min(this.endTime, Math.max(0, time));
  }

  finished(): boolean {
    return this.t >= this.endTime;
  }
}
