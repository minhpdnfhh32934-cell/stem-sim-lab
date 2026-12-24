import { Rk4 } from '@/core/ode/rk4';
import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import { BASKET_COURT, BASKETBALL } from './variants';
import { PS } from './engine';

/** Fixed runtime step; four RK4 substeps keep the quadratic-drag path stable. */
export const BASKET_DRAG_DT = 1 / 240;
export const BASKET_DRAG_SUBSTEPS = 4;

/** Point-mass basketball under gravity and Fd = 1/2 rho Cd A |v| v. */
export class BasketDragEngine implements SimulationEngine<Params> {
  readonly id = 'phys.projectileDrag';
  readonly stateSize = 7;
  dt = BASKET_DRAG_DT;

  private readonly motion = new Float64Array(4);
  private readonly substepStart = new Float64Array(4);
  private readonly trial = new Float64Array(4);
  private readonly derivative = (_t: number, state: Float64Array, out: Float64Array): void => {
    const vx = state[2] ?? 0;
    const vy = state[3] ?? 0;
    const drag = this.dragPerMass * Math.hypot(vx, vy);
    out[0] = vx;
    out[1] = vy;
    out[2] = -drag * vx;
    out[3] = -this.g - drag * vy;
  };
  private readonly rk4 = new Rk4(this.derivative, 4);
  private t = 0;
  private g = 9.81;
  private dragPerMass = 0;
  private ax = 0;
  private ay = -9.81;
  private landed = false;

  reset(p: Params): void {
    this.g = p.g ?? 9.81;
    const v0 = p.v0 ?? 0;
    const angle = p.angle ?? 0;
    const mass = p.m ?? BASKETBALL.mass;
    const dragScale = p.dragScale ?? 1;
    const radius = BASKETBALL.diameter / 2;
    const area = Math.PI * radius * radius;
    this.dragPerMass = (0.5 * BASKET_COURT.airDensity * BASKETBALL.cd * area * dragScale) / mass;
    this.motion[0] = 0;
    this.motion[1] = p.h0 ?? 0;
    this.motion[2] = v0 * Math.cos(angle);
    this.motion[3] = v0 * Math.sin(angle);
    this.t = 0;
    this.ax = -this.dragPerMass * Math.hypot(this.motion[2], this.motion[3]) * this.motion[2];
    this.ay =
      -this.g - this.dragPerMass * Math.hypot(this.motion[2], this.motion[3]) * this.motion[3];
    this.landed = false;
  }

  step(): void {
    if (this.landed) {
      this.t += this.dt;
      return;
    }
    const stepStart = this.t;
    const h = this.dt / BASKET_DRAG_SUBSTEPS;
    for (let i = 0; i < BASKET_DRAG_SUBSTEPS; i++) {
      const substepStart = stepStart + i * h;
      this.substepStart.set(this.motion);
      this.rk4.step(substepStart, this.motion, h);
      if (
        (this.substepStart[1] ?? 0) > 0 &&
        (this.motion[1] ?? 0) <= 0 &&
        (this.motion[3] ?? 0) < 0
      ) {
        let low = 0;
        let high = h;
        while (low !== high) {
          const middle = low + (high - low) / 2;
          if (middle === low || middle === high) break;
          this.trial.set(this.substepStart);
          this.rk4.step(substepStart, this.trial, middle);
          if ((this.trial[1] ?? 0) > 0) low = middle;
          else high = middle;
        }
        this.motion.set(this.substepStart);
        this.rk4.step(substepStart, this.motion, high);
        this.t = substepStart + high;
        this.motion[1] = 0;
        this.landed = true;
        break;
      }
    }
    if (!this.landed) this.t = stepStart + this.dt;
    const vx = this.motion[2] ?? 0;
    const vy = this.motion[3] ?? 0;
    const drag = this.dragPerMass * Math.hypot(vx, vy);
    this.ax = -drag * vx;
    this.ay = -this.g - drag * vy;
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out[PS.x] = this.motion[0] ?? 0;
    out[PS.y] = this.motion[1] ?? 0;
    out[PS.vx] = this.motion[2] ?? 0;
    out[PS.vy] = this.motion[3] ?? 0;
    out[PS.ax] = this.ax;
    out[PS.ay] = this.ay;
    out[PS.landed] = this.landed ? 1 : 0;
  }

  writeState(state: Float64Array, t: number): void {
    this.motion[0] = state[PS.x] ?? 0;
    this.motion[1] = state[PS.y] ?? 0;
    this.motion[2] = state[PS.vx] ?? 0;
    this.motion[3] = state[PS.vy] ?? 0;
    this.ax = state[PS.ax] ?? 0;
    this.ay = state[PS.ay] ?? -this.g;
    this.landed = (state[PS.landed] ?? 0) > 0.5;
    this.t = t;
  }

  input(msg: EngineInput): boolean {
    if (msg.kind === 'setParam' && msg.name === 'g') {
      this.g = msg.value;
      return true;
    }
    return false;
  }

  finished(): boolean {
    return this.landed;
  }
}
