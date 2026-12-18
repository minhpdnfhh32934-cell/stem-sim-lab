import { create } from 'zustand';

export interface LogisticState {
  N0: number;
  r: number;
  K: number;
  tEnd: number;
}

export const useLogistic = create<LogisticState>()(() => ({ N0: 10, r: 0.5, K: 1000, tEnd: 30 }));

export interface LvState {
  alpha: number;
  beta: number;
  delta: number;
  gamma: number;
  x0: number;
  y0: number;
  tEnd: number;
}

/**
 * The largest start a click on the phase plane sets, and that a project file may restore: the
 * same bound on both sides, so every saved start reopens. The plot reaches 1.1 × the run's largest
 * value and each click can widen it; the equilibrium is at most γ/δ = 600, α/β = 300.
 */
export const LV_START_MAX = 1e4;

/** The start a click at (x, y) on the phase plane sets: 3 significant digits, at most the bound. */
export function phaseClickStart(x: number, y: number): { x0: number; y0: number } {
  const keep = (v: number) => Number(Math.min(v, LV_START_MAX).toPrecision(3));
  return { x0: keep(x), y0: keep(y) };
}

export const useLv = create<LvState>()(() => ({
  alpha: 1,
  beta: 0.1,
  delta: 0.075,
  gamma: 1.5,
  x0: 10,
  y0: 5,
  tEnd: 30,
}));
