/** The genetics lessons on the shared time bar (#495): step after step, generation after generation. */
import { storeClock } from '@/modules/clock';
import { afterPicture, heardFrom, withStops } from '@/modules/clockParts';
import { L } from '../common';
import { useClockPlayback } from '../view3d/playback';
import { spanClock } from '../view3d/spanClock';
import { generationAt as driftGeneration } from './drift3d/binding';
import { useDrift3D } from './drift3d/store';
import { HW_GENERATIONS, generationAt as hwGeneration } from './hw3d/binding';
import { useHw3D } from './hw3d/store';
import { MENDEL_STEPS, MENDEL_TOTAL, STEP_SECONDS, stepEnd, stepIndexAt } from './mendel3d/binding';
import { STEP_NAME } from './mendel3d/components';
import { currentMendel, useMendel3D } from './mendel3d/store';
import { useDrift, useHw, useMendel } from './store';

/** Real seconds per generation of the Hardy–Weinberg lesson. */
const SECONDS_PER_GENERATION = 1.6;
/** Real seconds to play every generation of drift (about 12 s for the default 150). */
const driftSeconds = (generations: number) => Math.min(24, Math.max(8, generations * 0.08));

/** An order of generations: how long one lasts is not in the model, so no time is written. */
const words = (g: number, generations: number) =>
  L(`Thế hệ ${g}/${generations}`, `Generation ${g}/${generations}`);

export const hwClock = spanClock({
  inputs: useHw,
  place: useHw3D,
  run: (s) => [s.AA, s.Aa, s.aa, s.N, s.seed],
  span: () => HW_GENERATIONS,
  seconds: () => HW_GENERATIONS * SECONDS_PER_GENERATION,
  endless: false,
  track: (t) => ({ kind: 'steps', step: 1, text: words(hwGeneration(t), HW_GENERATIONS) }),
});

export const driftClock = spanClock({
  inputs: useDrift,
  place: useDrift3D,
  run: (s) => [s.N, s.p0, s.generations, s.runs, s.seed],
  span: (s) => s.generations,
  seconds: (s) => driftSeconds(s.generations),
  endless: false,
  track: (t, { generations }) => ({
    kind: 'steps',
    step: 1,
    text: words(driftGeneration(t, generations), generations),
  }),
});

export const useHwPlayback = () =>
  useClockPlayback(hwClock, useHw3D, {
    span: HW_GENERATIONS,
    seconds: HW_GENERATIONS * SECONDS_PER_GENERATION,
    counts: hwGeneration,
  });

export function useDriftPlayback() {
  const span = useDrift((s) => s.generations);
  return useClockPlayback(driftClock, useDrift3D, {
    span,
    seconds: driftSeconds(span),
    counts: (t) => driftGeneration(t, span),
  });
}

/** The generation of drift on the time bar. */
export function useDriftGeneration(): number {
  const span = useDrift((s) => s.generations);
  return useDrift3D((s) => driftGeneration(s.t, span));
}

/** "Di truyền Mendel": from the parents to their offspring, an illustration in four steps. */
export const mendelClock = afterPicture(
  withStops(
    storeClock<{ t: number }>(
      { getState: useMendel3D.getState, subscribe: heardFrom(useMendel3D, useMendel) },
      ({ t }) => {
        if (!currentMendel(useMendel.getState()).ok) return null;
        const k = stepIndexAt(t);
        const { vi, en } = STEP_NAME[MENDEL_STEPS[k] ?? 'offspring'];
        const n = `${k + 1}/${MENDEL_STEPS.length}`;
        return {
          kind: 'steps',
          at: t,
          from: 0,
          to: MENDEL_TOTAL,
          step: STEP_SECONDS,
          fine: STEP_SECONDS / 250,
          seconds: MENDEL_TOTAL,
          text: L(`${vi} · ${n}`, `${en} · ${n}`),
        };
      },
      (t) => ({ t }),
      useMendel3D.setState,
    ),
    () => MENDEL_STEPS.map((_, k) => stepEnd(k)),
  ),
);
