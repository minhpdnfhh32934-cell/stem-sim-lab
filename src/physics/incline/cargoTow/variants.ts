import type { Params } from '../../types';
import { thirdLawInput } from '../../thirdlaw/model';
import { inclineInput } from '../engine';
import type { InclineInput } from '../model';

export const EMPTY_CART_MASS = thirdLawInput({}).m1;
export const CARGO_TOW_DEFAULTS = { m: 5, F: 20, length: 20, g: 9.81 } as const;
export const EMPTY_CART_REFERENCE_FORCE = CARGO_TOW_DEFAULTS.F;

export function cargoInput(p: Params): InclineInput {
  return inclineInput({
    ...p,
    theta: 0,
    beta: 0,
    muS: 0,
    muK: 0,
    s0: 0,
    v0: 0,
    F: p.F ?? CARGO_TOW_DEFAULTS.F,
    length: p.length ?? CARGO_TOW_DEFAULTS.length,
  });
}

export function cargoEngineParams(p: Params): Params {
  const q = cargoInput(p);
  return {
    m: q.m,
    g: q.g,
    theta: 0,
    beta: 0,
    muS: 0,
    muK: 0,
    s0: 0,
    v0: 0,
    F: q.F,
    length: q.length,
    tEnd: q.F > 0 ? (arrivalTime(q.m, q.F, q.length) ?? 30) : 30,
  };
}

export function arrivalTime(mass: number, force: number, length: number): number | null {
  if (force <= 0 || mass <= 0 || length <= 0) return null;
  return Math.sqrt((2 * length * mass) / force);
}

export const cargoArrival = (p: Params): number | null => {
  const q = cargoInput(p);
  return arrivalTime(q.m, q.F, q.length);
};

export const emptyReferenceArrival = (p: Params): number | null =>
  arrivalTime(EMPTY_CART_MASS, EMPTY_CART_REFERENCE_FORCE, p.length ?? CARGO_TOW_DEFAULTS.length);
