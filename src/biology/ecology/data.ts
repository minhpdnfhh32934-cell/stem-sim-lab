/** The ecology lessons' model data, shared by the 2D and 3D views and their chips. */
import { useMemo } from 'react';
import {
  exponential,
  logistic,
  logisticInflection,
  lotkaVolterra,
  lvDrift,
  lvEquilibrium,
} from './ecology';
import { useLogistic, useLv } from './store';

/** Top of the N(t) chart: above K, and above the start when N₀ > K (the curve falls to K). */
export const logisticTop = (N0: number, K: number): number => Math.max(1.3 * K, 1.05 * N0);

export function useLogisticData() {
  const st = useLogistic();
  return useMemo(() => {
    const n = 300;
    const t = Array.from({ length: n + 1 }, (_, i) => (i * st.tEnd) / n);
    const logi = t.map((x) => logistic(st.N0, st.r, st.K, x));
    const top = logisticTop(st.N0, st.K);
    // The exponential curve leaves the chart quickly; cut it at the chart's top.
    const expo = t.map((x) => {
      const v = exponential(st.N0, st.r, x);
      return v > top ? null : v;
    });
    const tStar = logisticInflection(st.N0, st.r, st.K);
    return { t, logi, expo, tStar };
  }, [st.N0, st.r, st.K, st.tEnd]);
}

export function useLvData() {
  const st = useLv();
  return useMemo(() => {
    const p = { alpha: st.alpha, beta: st.beta, delta: st.delta, gamma: st.gamma };
    const traj = lotkaVolterra(p, st.x0, st.y0, st.tEnd, 800);
    return { p, traj, drift: lvDrift(p, traj), eq: lvEquilibrium(p) };
  }, [st.alpha, st.beta, st.delta, st.gamma, st.x0, st.y0, st.tEnd]);
}
