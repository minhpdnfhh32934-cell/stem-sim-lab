import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '@/physics/types';

/** Shared-clock free fall for two bodies: [yA, vA, yB, vB, landedA, landedB]. */
export class TwinDropEngine implements SimulationEngine<Params> {
  readonly id = 'phys.twinDrop';
  readonly stateSize = 6;
  dt = 1 / 240;
  private t = 0;
  private hA = 8;
  private hB = 15;
  private g = 9.81;
  private tA = 0;
  private tB = 0;
  private endTime = 0;
  private yA = 8;
  private yB = 15;
  private vA = 0;
  private vB = 0;
  private landedA = false;
  private landedB = false;

  reset(p: Params): void {
    this.hA = p.hA ?? 8;
    this.hB = p.hB ?? 15;
    this.g = p.g ?? 9.81;
    this.tA = Math.sqrt((2 * this.hA) / this.g);
    this.tB = Math.sqrt((2 * this.hB) / this.g);
    this.endTime = Math.max(this.tA, this.tB);
    this.t = 0;
    this.yA = this.hA;
    this.yB = this.hB;
    this.vA = 0;
    this.vB = 0;
    this.landedA = false;
    this.landedB = false;
  }

  step(): void {
    if (this.finished()) return;
    const next = Math.min(this.t + this.dt, this.endTime);
    this.t = next;
    if (next >= this.tA) {
      this.yA = 0;
      this.vA = 0;
      this.landedA = true;
    } else {
      this.yA = this.hA - 0.5 * this.g * next * next;
      this.vA = this.g * next;
    }
    if (next >= this.tB) {
      this.yB = 0;
      this.vB = 0;
      this.landedB = true;
    } else {
      this.yB = this.hB - 0.5 * this.g * next * next;
      this.vB = this.g * next;
    }
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out[0] = this.yA;
    out[1] = this.vA;
    out[2] = this.yB;
    out[3] = this.vB;
    out[4] = this.landedA ? 1 : 0;
    out[5] = this.landedB ? 1 : 0;
  }

  writeState(state: Float64Array, time: number): void {
    this.yA = state[0] ?? 0;
    this.vA = state[1] ?? 0;
    this.yB = state[2] ?? 0;
    this.vB = state[3] ?? 0;
    this.landedA = (state[4] ?? 0) > 0.5;
    this.landedB = (state[5] ?? 0) > 0.5;
    this.t = Math.min(this.endTime, Math.max(0, time));
  }

  finished(): boolean {
    return this.t >= this.endTime;
  }
}
