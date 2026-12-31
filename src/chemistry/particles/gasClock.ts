import { formatNumber, type Locale } from '@/app/i18n';
import { clockWrites, storeClock } from '@/modules/clock';
import { frameClock } from '@/perf/frames';
import { L } from '../common';
import { GAS_STEP, gasRuntime, moveGas, useGasStore, type GasState } from './gasStore';

/** Reduced time shown in one second at ×1. */
const TAU_PER_SECOND = 6;
/** The bar's range grows by this much as the run goes on (reduced time). */
const WINDOW = 60;
/** The chips and the chart while it plays: four times a second (the picture draws every frame). */
const UI_MS = 250;

const words = (locale: Locale, t: number) =>
  `t = ${formatNumber(locale, t, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} τ`;

let lastUi = 0;

const clock = storeClock<GasState & { time?: number }>(
  useGasStore,
  () => {
    const g = gasRuntime.gas;
    if (!g) return null;
    // Always ahead of the gas: the run has no end.
    const to = WINDOW * (Math.floor((g.time + TAU_PER_SECOND) / WINDOW) + 1);
    return {
      kind: 'time',
      at: g.time,
      from: 0,
      to,
      step: 1,
      fine: GAS_STEP,
      seconds: to / TAU_PER_SECOND,
      loop: true,
      text: L(words('vi', g.time), words('en', g.time)),
    };
  },
  (time) => ({ time }),
  ({ time = 0 }) => {
    moveGas(time);
    const now = frameClock();
    if (clockWrites() && now - lastUi < UI_MS && now >= lastUi) return;
    lastUi = now;
    useGasStore.setState((s) => ({ version: s.version + 1 }));
  },
);

/** The hard-disk gas of both particle lessons: it runs until paused, and only forward. */
export const gasClock: typeof clock = {
  ...clock,
  play: (on) => {
    clock.play(on);
    // The panels follow a few times a second: paused, they show the moment the gas stands at.
    if (!on) useGasStore.setState((s) => ({ version: s.version + 1 }));
  },
};
