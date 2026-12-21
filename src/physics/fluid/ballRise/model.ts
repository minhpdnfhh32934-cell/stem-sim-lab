import { numericFall } from '@/physics/fluid/scenes';
import {
  direction,
  dragB,
  fallInput,
  inertia,
  motionAt,
  netWeight,
  reynolds,
  startAccel,
  terminalSpeed,
  travelTime,
  volume,
  vacuumAt,
  type FallInput,
} from '@/physics/fluid/model';
import type { Params } from '@/physics/types';
import { BALL_RISE_CD, BALL_RISE_RADIUS, BALL_RISE_WATER } from './variants';

export function ballRiseInput(p: Params): FallInput {
  return fallInput({ ...p, fluid: BALL_RISE_WATER, r: BALL_RISE_RADIUS, cd: BALL_RISE_CD });
}

export interface BallRiseResult {
  terminalSpeed: number;
  upthrustExcess: number;
  startAcceleration: number;
  surfaceTime: number;
  surfaceSpeed: number;
  terminalShare: number;
  reynolds: number;
}

export interface BallRiseCheck {
  terminalSpeed: number;
  upthrustExcess: number;
  startAcceleration: number;
  surfaceTime: number;
  surfaceSpeed: number;
  terminalShare: number;
}

/** Closed-form values for the upward run. H is distance travelled until the ball top meets water. */
export function solveBallRise(q: FallInput): BallRiseResult {
  const vt = terminalSpeed(q);
  const t = travelTime(q);
  const v = motionAt(q, t).v;
  const weight = q.m * q.g;
  const upthrust = q.fluid.rho * volume(q) * q.g;
  return {
    terminalSpeed: vt,
    upthrustExcess: upthrust - weight,
    startAcceleration: startAccel(q),
    surfaceTime: t,
    surfaceSpeed: v,
    terminalShare: v / vt,
    reynolds: reynolds(q, vt),
  };
}

/** DOPRI5 gives the crossing and the late speed; the drag there gives the force left at the start. */
export function checkBallRise(q: FallInput): BallRiseCheck {
  const numeric = numericFall(q);
  if (!numeric || direction(q) >= 0)
    throw new Error('The rising-ball DOPRI5 check requires a ball that rises in water');
  // The drag at the integrated terminal speed balances what is left of the upthrust.
  const excess = dragB(q) * numeric.vt * numeric.vt;
  return {
    terminalSpeed: numeric.vt,
    upthrustExcess: excess,
    startAcceleration: excess / inertia(q),
    surfaceTime: numeric.t,
    surfaceSpeed: numeric.v,
    terminalShare: numeric.v / numeric.vt,
  };
}

/** The exact state written by the unchanged fluid engine, including its unused vacuum comparison slots. */
export function ballRiseState(q: FallInput, time: number): Float64Array {
  const t = Math.max(0, Math.min(time, travelTime(q)));
  const dir = direction(q);
  const { s, v } = motionAt(q, t);
  const drag = dir === 0 ? 0 : dir * dragB(q) * v * v;
  const vacuum = vacuumAt(q, t);
  return new Float64Array([
    dir < 0 ? s : q.H - s,
    -dir * v,
    (-netWeight(q) + drag) / inertia(q),
    drag,
    s,
    q.H - vacuum.s,
    -vacuum.v,
  ]);
}
