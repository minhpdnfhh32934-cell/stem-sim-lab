import type { Locale } from '@/app/i18n/types';
import { fmtQty } from '../../common/tex';
import type { Params } from '../../types';
import { TL } from '../engine';
import { thirdLawInput, type ThirdLawInput } from '../model';

export const SPRING_LAUNCHER_DEFAULTS = { m1: 1, m2: 2, k: 20, d: 0.1, g: 9.81 } as const;

/** The two bodies' names: in the Inspector and on the stage. */
export const LAUNCHER_NAMES = {
  platform: { vi: 'Bệ phóng', en: 'Launcher' },
  toy: { vi: 'Xe đồ chơi', en: 'Toy cart' },
} as const;

/** Two opposite momenta cancel to rounding error (10⁻¹⁷ kg·m/s), which is shown as 0. */
export function totalMomentum(p1: number, p2: number): number {
  const sum = p1 + p2;
  return Math.abs(sum) <= 1e-12 * Math.max(Math.abs(p1), Math.abs(p2)) ? 0 : sum;
}

/** What the stage writes, in 2D and 3D: each body with its mass, the momenta and their sum. */
export function launcherTexts(locale: Locale, q: ThirdLawInput, state: Float64Array | null) {
  const [p1, p2] = [q.m1 * (state?.[TL.v1] ?? 0), q.m2 * (state?.[TL.v2] ?? 0)];
  const kg = (m: number) => fmtQty(locale, m, 'kg', 3);
  const P = (p: number) => fmtQty(locale, p, 'kg*m/s', 3);
  return {
    platform: `${LAUNCHER_NAMES.platform[locale]}: ${kg(q.m1)}`,
    toy: `${LAUNCHER_NAMES.toy[locale]}: ${kg(q.m2)}`,
    momenta: [`p₁ = ${P(p1)}`, `p₂ = ${P(p2)}`, `p₁ + p₂ = ${P(totalMomentum(p1, p2))}`],
  };
}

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
