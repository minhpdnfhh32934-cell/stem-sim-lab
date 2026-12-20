import type { Params } from '../../types';
import { thirdLawInput, type ThirdLawInput } from '../model';

export const SPRING_LAUNCHER_DEFAULTS = { m1: 1, m2: 2, k: 20, d: 0.1, g: 9.81 } as const;

export function springLauncherInput(p: Params): ThirdLawInput {
  return thirdLawInput({
    ...p,
    m1: p.m1 ?? SPRING_LAUNCHER_DEFAULTS.m1,
    m2: p.m2 ?? SPRING_LAUNCHER_DEFAULTS.m2,
    k: p.k ?? SPRING_LAUNCHER_DEFAULTS.k,
    d: p.d ?? SPRING_LAUNCHER_DEFAULTS.d,
    mu: 0,
    g: p.g ?? SPRING_LAUNCHER_DEFAULTS.g,
  });
}

export function springLauncherEngineParams(p: Params): Params {
  const q = springLauncherInput(p);
  return { m1: q.m1, m2: q.m2, k: q.k, d: q.d, l0: q.l0, mu: 0, g: q.g };
}
