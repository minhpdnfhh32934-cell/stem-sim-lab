import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from './card';
import { timeUnit } from './model';
import { between, setInduction, useInductionStore } from './store';

const n = (locale: Locale, v: number, d: number) =>
  formatNumber(locale, v, { minimumFractionDigits: d, maximumFractionDigits: d });
const q = (locale: Locale, v: number) => formatNumber(locale, v, { maximumSignificantDigits: 3 });

/** Seconds one period of the generator takes on screen at ×1. */
export const PERIOD_ON_SCREEN = 4;

/**
 * Flux part: the coil goes from "before" to "after" (no law in time there, only the mean e.m.f.,
 * so no time is shown). Generator part: two periods, over and over until paused.
 */
export const inductionClock = storeClock(
  useInductionStore,
  (s) => {
    if (s.tab === 'flux') {
      const { B, alpha } = between(s);
      // What changes: the angle, the field, or both.
      const text = (locale: Locale) =>
        [
          ...(s.alpha1 !== s.alpha2 || s.B1 === s.B2 ? [`α = ${n(locale, alpha, 1)}°`] : []),
          ...(s.B1 !== s.B2 ? [`B = ${q(locale, B)} T`] : []),
        ].join(', ');
      return {
        kind: 'sweep',
        at: s.turn,
        from: 0,
        to: 1,
        step: 0.1,
        fine: 0.005,
        seconds: 4,
        text: L(text('vi'), text('en')),
      };
    }
    const T = 1 / s.f;
    const { per, unit, digits } = timeUnit(T);
    const text = (locale: Locale) => `t = ${n(locale, s.t * per, digits)} ${unit}`;
    return {
      kind: 'time',
      at: s.t,
      from: 0,
      to: 2 * T,
      step: T / 24,
      seconds: 2 * PERIOD_ON_SCREEN,
      loop: true,
      text: L(text('vi'), text('en')),
    };
  },
  (at, { tab }) => (tab === 'flux' ? { turn: at } : { t: at }),
  setInduction,
);
