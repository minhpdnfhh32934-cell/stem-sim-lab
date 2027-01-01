import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock, type ModuleClock } from '@/modules/clock';
import { L } from '../common';
import { moveEq, resetEq, useEqStore } from './eqStore';

/** Seconds of the reaction shown in one second at ×1. */
const RATE = 2;
/** The bar's range grows by this much as the run goes on (s). */
const WINDOW = 30;

const words = (locale: Locale, t: number) =>
  `t = ${formatNumber(locale, t, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

const clock = storeClock(
  useEqStore,
  ({ t, reached }) => {
    // Always ahead of the run: it has no end.
    const to = WINDOW * (Math.floor((Math.max(t, reached) + 1) / WINDOW) + 1);
    return {
      kind: 'time',
      at: t,
      from: 0,
      to,
      step: 1,
      seconds: to / RATE,
      loop: true,
      text: L(words('vi', t), words('en', t)),
    };
  },
  (t) => ({ t }),
  ({ t = 0 }) => {
    try {
      moveEq(t);
    } catch {
      // A message instead of an error in the shell's loop.
      useEqStore.setState({ stalled: true });
    }
  },
);

/** The reversible reaction: it runs until paused; "Đặt lại" starts it anew, undisturbed. */
export const eqClock: ModuleClock = {
  ...clock,
  play: (on) => {
    if (on) useEqStore.setState({ stalled: false });
    clock.play(on);
  },
  reset: () => {
    clock.play(false);
    resetEq();
  },
  advance: (dt) => {
    if (!clock.advance(dt)) return false;
    if (!useEqStore.getState().stalled) return true;
    clock.play(false);
    return false;
  },
};
