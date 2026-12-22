import { dopri5 } from '@/core/ode/dopri5';
import { numericStop } from '../../common/stop';
import type { Params } from '../../types';
import { INCLINE_DT, inclineInput, subInterval } from '../engine';
import { accelFor, type InclineInput } from '../model';

export const BAG_SLIDE_DEFAULTS = {
  v0: 4,
  mu: 0.4,
  m: 1,
  L: 3,
  g: 9.81,
} as const;

/** Length of the court (m): also the farthest the bag may slide. */
export const BAG_COURT_LENGTH = 8;
export const BAG_SIZE = { length: 0.22, height: 0.1, width: 0.18 } as const;

function stoppingDistance(p: Params): number {
  const v0 = p.v0 ?? BAG_SLIDE_DEFAULTS.v0;
  const mu = p.mu ?? BAG_SLIDE_DEFAULTS.mu;
  const g = p.g ?? BAG_SLIDE_DEFAULTS.g;
  return (v0 * v0) / (2 * mu * g);
}

/** The painted court extends beyond the stop, so its end is never an engine event. */
export function bagCourtLength(p: Params): number {
  return Math.max(BAG_COURT_LENGTH, stoppingDistance(p) + 0.5, (p.L ?? BAG_SLIDE_DEFAULTS.L) + 0.5);
}

export function bagInput(p: Params): InclineInput {
  const mu = p.mu ?? BAG_SLIDE_DEFAULTS.mu;
  return inclineInput({
    m: p.m ?? BAG_SLIDE_DEFAULTS.m,
    g: p.g ?? BAG_SLIDE_DEFAULTS.g,
    theta: 0,
    F: 0,
    beta: 0,
    muS: mu,
    muK: mu,
    s0: 0,
    v0: p.v0 ?? BAG_SLIDE_DEFAULTS.v0,
    length: p.length ?? bagCourtLength(p),
  });
}

export function bagStopDistance(p: Params): number {
  const q = bagInput(p);
  return (q.v0 * q.v0) / (2 * q.muK * q.g);
}

/** Right end of the current framing: the target and stopping point both stay visible. */
export function bagPictureEnd(p: Params): number {
  return Math.max((p.L ?? BAG_SLIDE_DEFAULTS.L) + 0.25, bagStopDistance(p) + 0.2);
}

/** When it stops (s): v₀/(μg), by the engine's own acceleration; Infinity if nothing slows it. */
export function bagStopTime(p: Params): number {
  const q = bagInput(p);
  return q.v0 === 0 ? 0 : Math.abs(q.v0 / accelFor(q, q.v0).a);
}

/**
 * Whether the bag has stopped at time t: one rule for the replay, the 3D picture and its timer.
 * Within a step of the stop it repeats the engine's own steps: a stop that falls on the end of a
 * step is decided by their rounding, and the recorded samples must say the same.
 */
export function bagStopped(p: Params, t: number): boolean {
  const q = bagInput(p);
  const stop = bagStopTime(p);
  if (q.v0 === 0 || t >= stop + INCLINE_DT) return true;
  if (!(t >= stop - INCLINE_DT)) return false;
  const { a } = accelFor(q, q.v0);
  let v = q.v0;
  let start = 0;
  while (start < stop && !subInterval(v, a, INCLINE_DT).stops) {
    v += a * INCLINE_DT;
    start += INCLINE_DT;
  }
  return t > start && t >= Math.min(stop * (1 - 1e-9), start + INCLINE_DT);
}

/** Whether the bag stays on the court; a stop exactly at its end does, whatever the last digit. */
export function bagStaysOnCourt(p: Params): boolean {
  return bagStopDistance(p) <= BAG_COURT_LENGTH * (1 + 1e-9);
}

export function bagDeceleration(p: Params): number {
  const q = bagInput(p);
  return q.muK * q.g;
}

export function bagPassesLine(p: Params): boolean {
  const distance = bagStopDistance(p);
  const line = p.L ?? BAG_SLIDE_DEFAULTS.L;
  return distance - line > 1e-10 * Math.max(distance, line, 1);
}

export function bagEngineParams(p: Params): Params {
  return {
    ...bagInput(p),
    mu: p.mu ?? BAG_SLIDE_DEFAULTS.mu,
    // One engine step past the stop, so that the last frame is the bag at rest.
    tEnd: bagStopTime(p) + 1 / 240,
  };
}

/** Independent line crossing velocity, integrated until the target line with DOPRI5. */
export function numericBagLineSpeed(input: InclineInput, line: number): number | null {
  if (!(input.v0 > 0) || !(line > 0)) return null;
  const deceleration = input.muK * input.g;
  const stop = numericStop(deceleration, input.v0);
  if (!stop || stop.s - line <= 1e-10 * Math.max(stop.s, line, 1)) return null;
  const result = dopri5(
    (_t, y, dy) => {
      dy[0] = y[1] ?? 0;
      dy[1] = -deceleration;
    },
    [0, input.v0],
    0,
    stop.t,
    {
      rtol: 1e-12,
      atol: 1e-13,
      events: [{ id: 'line', g: (_t, y) => (y[0] ?? 0) - line, direction: 1, terminal: true }],
    },
  );
  return result.stoppedBy === 'line' ? (result.y[1] ?? 0) : null;
}

/** Numerical friction work through the stop event. */
export function numericBagWork(input: InclineInput): number | null {
  if (!(input.v0 > 0)) return null;
  const stop = numericStop(input.muK * input.g, input.v0);
  if (!stop) return null;
  const result = dopri5(
    (_t, y, dy) => {
      const v = y[1] ?? 0;
      dy[0] = v;
      dy[1] = -input.muK * input.g;
      dy[2] = -input.muK * input.m * input.g * v;
    },
    [0, input.v0, 0],
    0,
    stop.t * 2 + 1,
    {
      rtol: 1e-12,
      atol: 1e-13,
      events: [{ id: 'rest', g: (_t, y) => y[1] ?? 0, direction: -1, terminal: true }],
    },
  );
  return result.stoppedBy === 'rest' ? (result.y[2] ?? 0) : null;
}
