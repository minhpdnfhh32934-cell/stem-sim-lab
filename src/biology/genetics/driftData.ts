/** The drift lesson's Wright–Fisher runs, shared by the 2D and 3D views and their chips. */
import { useMemo } from 'react';
import { lastResult } from '../lastResult';
import { driftRuns } from './population';
import { useDrift } from './store';

const lastRuns = lastResult(
  (N: number, p0: number, generations: number, runs: number, seed: number) =>
    driftRuns({ N, p0, generations, runs, seed }),
);

export function useDriftRuns() {
  const st = useDrift();
  return useMemo(
    () => lastRuns(st.N, st.p0, st.generations, st.runs, st.seed),
    [st.N, st.p0, st.generations, st.runs, st.seed],
  );
}
