import type { Params } from '../../types';
import { inclineInput } from '../engine';
import type { InclineInput } from '../model';

export const COASTING_CART_DEFAULTS = { m: 5, v0: 5, length: 20, g: 9.81 } as const;

export function coastingInput(p: Params): InclineInput {
  return inclineInput({
    ...p,
    theta: 0,
    F: 0,
    beta: 0,
    muS: 0,
    muK: 0,
    s0: 0,
    v0: p.v0 ?? COASTING_CART_DEFAULTS.v0,
    length: p.length ?? COASTING_CART_DEFAULTS.length,
  });
}

export function coastingEngineParams(p: Params): Params {
  const q = coastingInput(p);
  return {
    m: q.m,
    g: q.g,
    theta: 0,
    F: 0,
    beta: 0,
    muS: 0,
    muK: 0,
    s0: 0,
    v0: q.v0,
    length: q.length,
    tEnd: q.v0 > 0 ? q.length / q.v0 : 0,
  };
}

export const coastingArrival = (p: Params): number | null => {
  const q = coastingInput(p);
  return q.v0 > 0 ? q.length / q.v0 : null;
};
