/** The ecology lessons' model data, shared by the 2D and 3D views and their chips. */
import { useMemo } from 'react';
import { lastResult } from '../lastResult';
import {
  exponential,
  logistic,
  logisticInflection,
  lotkaVolterra,
  lvDrift,
  lvEquilibrium,
} from './ecology';
import { advanceLvRun, type LvEndless } from './lv3d/binding';
import { useLv3D } from './lv3d/store';
import { useLogistic, useLv } from './store';

/** Top of the N(t) chart: above K, and above the start when N₀ > K (the curve falls to K). */
export const logisticTop = (N0: number, K: number): number => Math.max(1.3 * K, 1.05 * N0);

/** The exponential shown on the logistic chart; once it leaves the y range it has no chart value. */
export function logisticExponentialAt(
  N0: number,
  r: number,
  t: number,
  top: number,
): number | null {
  const value = exponential(N0, r, t);
  return value <= top ? value : null;
}

export function useLogisticData(page = 0) {
  const st = useLogistic();
  return useMemo(() => {
    const n = 300;
    const t = Array.from({ length: n + 1 }, (_, i) => page * st.tEnd + (i * st.tEnd) / n);
    const logi = t.map((x) => logistic(st.N0, st.r, st.K, x));
    const top = logisticTop(st.N0, st.K);
    // The exponential curve leaves the chart quickly; cut it at the chart's top.
    const expo = t.map((x) => logisticExponentialAt(st.N0, st.r, x, top));
    const tStar = logisticInflection(st.N0, st.r, st.K);
    return { t, logi, expo, tStar };
  }, [st.N0, st.r, st.K, st.tEnd, page]);
}

/** Computed samples of a predator–prey run over its span. */
export const LV_SAMPLES = 800;

const lastLv = lastResult(
  (
    alpha: number,
    beta: number,
    delta: number,
    gamma: number,
    x0: number,
    y0: number,
    tEnd: number,
  ) => {
    const p = { alpha, beta, delta, gamma };
    const traj = lotkaVolterra(p, x0, y0, tEnd, LV_SAMPLES);
    return { p, traj, drift: lvDrift(p, traj), eq: lvEquilibrium(p) };
  },
);

export function useLvData() {
  const st = useLv();
  return useMemo(
    () => lastLv(st.alpha, st.beta, st.delta, st.gamma, st.x0, st.y0, st.tEnd),
    [st.alpha, st.beta, st.delta, st.gamma, st.x0, st.y0, st.tEnd],
  );
}

const endlessRun = (() => {
  let run: LvEndless | null = null;
  return (want: Parameters<typeof advanceLvRun>[1]) => (run = advanceLvRun(run, want));
})();

/**
 * The endless run (#205 C5) at the span on the time bar: computed once by DOPRI5 from the last
 * sample of the span before, for the habitat, the plots and the chips.
 */
export function useLvRun(): LvEndless {
  const st = useLv();
  const { p, traj, drift } = useLvData();
  const page = useLv3D((s) => s.page);
  const key = JSON.stringify([st.alpha, st.beta, st.delta, st.gamma, st.x0, st.y0, st.tEnd]);
  return useMemo(
    () => endlessRun({ key, page, p, first: traj, firstDrift: drift }),
    [key, page, p, traj, drift],
  );
}
