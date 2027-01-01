/** The ecology lessons on the shared time bar (#495): endless runs, span after span (#205 C5). */
import { formatNumber } from '@/app/i18n';
import { L } from '../common';
import { useClockPlayback } from '../view3d/playback';
import { spanClock } from '../view3d/spanClock';
import { useLogistic3D } from './logistic3d/store';
import { LV_SAMPLES } from './data';
import { playSeconds } from './lv3d/binding';
import { useLv3D } from './lv3d/store';
import { useLogistic, useLv } from './store';

/** Real seconds the time span of the logistic lesson plays in. */
const LOGISTIC_SECONDS = 10;

/** The lessons' time unit is the learner's own (days, years…): none is written. */
const track = (T: number, { tEnd }: { tEnd: number }) => {
  const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  return {
    kind: 'time' as const,
    step: tEnd / 30,
    text: L(`t = ${formatNumber('vi', T, digits)}`, `t = ${formatNumber('en', T, digits)}`),
  };
};

export const logisticClock = spanClock({
  inputs: useLogistic,
  place: useLogistic3D,
  run: (s) => [s.N0, s.r, s.K, s.tEnd],
  span: (s) => s.tEnd,
  seconds: () => LOGISTIC_SECONDS,
  endless: true,
  track,
});

/** The bar stands on the computed samples: its moment is the one the picture and the chart show. */
export const lvClock = spanClock({
  inputs: useLv,
  place: useLv3D,
  run: (s) => [s.alpha, s.beta, s.delta, s.gamma, s.x0, s.y0, s.tEnd],
  span: (s) => s.tEnd,
  seconds: (s) => playSeconds(s.tEnd),
  endless: true,
  track: (T, s) => ({ ...track(T, s), step: s.tEnd / 32, fine: s.tEnd / LV_SAMPLES }),
});

export function useLogisticPlayback() {
  const span = useLogistic((s) => s.tEnd);
  return useClockPlayback(logisticClock, useLogistic3D, { span, seconds: LOGISTIC_SECONDS });
}

export function useLvPlayback() {
  const span = useLv((s) => s.tEnd);
  return useClockPlayback(lvClock, useLv3D, { span, seconds: playSeconds(span) });
}
