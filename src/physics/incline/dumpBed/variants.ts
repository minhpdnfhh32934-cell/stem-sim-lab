import { dopri5 } from '@/core/ode/dopri5';
import type { Params } from '../../types';
import { accelFor, forces, type InclineInput } from '../model';
import { inclineInput } from '../engine';

export const DUMP_BED_DEFAULTS = {
  theta: (25 * Math.PI) / 180,
  muS: 0.4,
  muK: 0.3,
  m: 40,
  d: 2.4,
  g: 9.81,
} as const;

export const DUMP_BED_LENGTH = 3.4;
export const DUMP_CRATE = { length: 0.6, width: 0.5, height: 0.6 } as const;

export function dumpInput(p: Params): InclineInput {
  const theta = p.theta ?? DUMP_BED_DEFAULTS.theta;
  const muS = p.muS ?? DUMP_BED_DEFAULTS.muS;
  // tan(atan(μs)) can round one ulp below μs. Keep the mathematical threshold static.
  const critical = Math.atan(muS);
  const engineMuS =
    Math.abs(theta - critical) <= 8 * Number.EPSILON ? Math.max(muS, Math.tan(theta)) : muS;
  return inclineInput({
    m: p.m ?? DUMP_BED_DEFAULTS.m,
    g: p.g ?? DUMP_BED_DEFAULTS.g,
    theta,
    F: 0,
    beta: 0,
    muS: engineMuS,
    muK: p.muK ?? DUMP_BED_DEFAULTS.muK,
    s0: p.d ?? DUMP_BED_DEFAULTS.d,
    v0: 0,
    length: p.d ?? DUMP_BED_DEFAULTS.d,
  });
}

export function dumpCriticalAngle(p: Params): number {
  return Math.atan(p.muS ?? DUMP_BED_DEFAULTS.muS);
}

export function dumpSlides(p: Params): boolean {
  return (p.theta ?? DUMP_BED_DEFAULTS.theta) > dumpCriticalAngle(p);
}

export function dumpAcceleration(p: Params): number {
  if (!dumpSlides(p)) return 0;
  const q = dumpInput(p);
  return Math.max(0, q.g * (Math.sin(q.theta) - q.muK * Math.cos(q.theta)));
}

export function dumpEdgeTime(p: Params): number | null {
  const a = dumpAcceleration(p);
  const d = p.d ?? DUMP_BED_DEFAULTS.d;
  return a > 0 ? Math.sqrt((2 * d) / a) : null;
}

export function dumpEdgeSpeed(p: Params): number | null {
  const a = dumpAcceleration(p);
  const d = p.d ?? DUMP_BED_DEFAULTS.d;
  return a > 0 ? Math.sqrt(2 * a * d) : null;
}

/** Numerical edge event from the force components, with friction work accumulated by DOPRI5. */
export function numericDumpEdge(
  input: InclineInput,
  distance: number,
): { t: number; v: number; heat: number } | null {
  const motion = accelFor(input, 0);
  if (motion.regime === 'static' || !(motion.a < 0) || !(distance > 0)) return null;
  const normal = forces(input).N;
  const stopAt = Math.sqrt((2 * distance) / -motion.a) * 2 + 1;
  const result = dopri5(
    (_t, y, dy) => {
      const v = y[1] ?? 0;
      dy[0] = v;
      dy[1] = motion.a;
      dy[2] = input.muK * normal * Math.abs(v);
    },
    [distance, 0, 0],
    0,
    stopAt,
    {
      rtol: 1e-12,
      atol: 1e-13,
      events: [{ id: 'tail', g: (_t, y) => y[0] ?? 0, direction: -1, terminal: true }],
    },
  );
  if (result.stoppedBy !== 'tail') return null;
  return { t: result.t, v: result.y[1] ?? 0, heat: result.y[2] ?? 0 };
}

/** Force-component bisection, independent of the closed-form atan used by the answer. */
export function forceCriticalAngle(p: Params): number {
  const muS = p.muS ?? DUMP_BED_DEFAULTS.muS;
  if (muS === 0) return 0;
  let lo = 0;
  let hi = Math.PI / 2;
  for (let i = 0; i < 64; i++) {
    const theta = (lo + hi) / 2;
    const f = forces({ ...dumpInput(p), theta, muS });
    if (Math.abs(f.drive) > f.staticMax) hi = theta;
    else lo = theta;
  }
  return (lo + hi) / 2;
}

/** True only at the first integer-degree slider step that exceeds the threshold. */
export function isFirstSlidingStep(p: Params): boolean {
  const theta = p.theta ?? DUMP_BED_DEFAULTS.theta;
  return dumpSlides(p) && theta - Math.PI / 180 <= dumpCriticalAngle(p);
}

export function dumpEngineParams(p: Params): Params {
  return {
    ...dumpInput(p),
    theta: dumpInput(p).theta,
    restFor: Number.POSITIVE_INFINITY,
    tEnd: dumpSlides(p) ? 60 : 2,
  };
}
