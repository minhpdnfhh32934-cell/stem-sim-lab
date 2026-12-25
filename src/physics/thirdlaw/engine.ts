import type { SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import {
  contactTime,
  finalVelocities,
  stateAt,
  stopTimes,
  thirdLawInput,
  type ThirdLawInput,
} from './model';

/**
 * State: [x1, v1, x2, v2, force on cart 1 (from cart 2), force on cart 2 (from cart 1),
 * a1, a2, rolling resistance on cart 1, on cart 2]. Forces and accelerations are signed along +x.
 */
export const TL = {
  x1: 0,
  v1: 1,
  x2: 2,
  v2: 3,
  F21: 4,
  F12: 5,
  a1: 6,
  a2: 7,
  f1: 8,
  f2: 9,
} as const;

/** Rest shown after the last cart stops, before the run ends (s). */
export const REST_HOLD = 0.6;
/** Longest roll shown after the push (s): a nearly smooth track would take minutes to stop. */
export const MAX_ROLL = 12;

/**
 * After the push: on rough stretches, until both carts have stopped (plus REST_HOLD), at most
 * MAX_ROLL; on a smooth track, long enough for the faster cart to coast about half a metre (farther,
 * the carts would be small in a picture of the whole run), at least 0.2 s and at most three.
 */
export function runLength(q: ThirdLawInput): number {
  const { T1, T2 } = stopTimes(q);
  if (Number.isFinite(T1)) return contactTime(q) + Math.min(MAX_ROLL, Math.max(T1, T2) + REST_HOLD);
  const { v1, v2 } = finalVelocities(q);
  const fastest = Math.max(Math.abs(v1), Math.abs(v2), 1e-9);
  return contactTime(q) + Math.min(3, Math.max(0.2, 0.5 / fastest));
}

/** Values in the state (`TL`). */
const STATE_SIZE = 10;

/** The engine's state at time t (s), in closed form. */
export function thirdLawState(q: ThirdLawInput, t: number, out: Float64Array): Float64Array {
  const s = stateAt(q, t);
  out[TL.x1] = s.x1;
  out[TL.v1] = s.v1;
  out[TL.x2] = s.x2;
  out[TL.v2] = s.v2;
  // The spring pushes cart 1 to the left (−x) and cart 2 to the right (+x).
  out[TL.F21] = -s.F;
  out[TL.F12] = s.F;
  out[TL.f1] = s.f1;
  out[TL.f2] = s.f2;
  out[TL.a1] = (s.f1 - s.F) / q.m1;
  out[TL.a2] = (s.F + s.f2) / q.m2;
  return out;
}

/** `PhysicsScene.exactState` of the scenes this engine runs. */
export const exactThirdLawState = (p: Params, t: number) =>
  thirdLawState(thirdLawInput(p), t, new Float64Array(STATE_SIZE));

/** Two carts pushed apart by a spring: every step is the closed form at t = steps·dt (exact). */
export class ThirdLawEngine implements SimulationEngine<Params> {
  readonly id = 'phys.thirdLaw';
  readonly stateSize = STATE_SIZE;
  dt = 1 / 240;
  private steps = 0;
  private q: ThirdLawInput = thirdLawInput({});
  private tEnd = 1;

  reset(p: Params): void {
    this.q = thirdLawInput(p);
    this.steps = 0;
    this.tEnd = p.tEnd ?? runLength(this.q);
  }

  step(): void {
    this.steps++;
  }

  time(): number {
    return this.steps * this.dt;
  }

  readState(out: Float64Array): void {
    thirdLawState(this.q, this.time(), out);
  }

  writeState(_s: Float64Array, t: number): void {
    // The state is a function of time only: restoring a time restores the state.
    this.steps = Math.round(t / this.dt);
  }

  diagnostics() {
    const s = stateAt(this.q, this.time());
    const stretch = Math.max(0, s.F / this.q.k);
    // Only the energy ½kd² is watched, counting what the rough stretches took (momentum stays 0
    // only on the smooth part: a relative drift of 0 is meaningless anyway).
    return {
      invariants: {
        energy:
          0.5 * this.q.m1 * s.v1 ** 2 +
          0.5 * this.q.m2 * s.v2 ** 2 +
          0.5 * this.q.k * stretch ** 2 +
          s.heat,
      },
    };
  }

  finished(): boolean {
    return this.time() >= this.tEnd;
  }
}
