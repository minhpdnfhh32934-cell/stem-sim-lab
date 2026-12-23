import type { Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { niceStep } from '../common/chart2d';
import { L, durationText } from './card';
import { heatingPlan, totalTime } from './model';
import { setThermal, useThermalStore } from './store';

/** The whole heating is shown in this many seconds, whatever its real length. */
export const HEAT_SHOWN = 10;

const at = (locale: Locale, tau: number) => `τ = ${durationText(locale, tau)}`;

/** The heating from its start to the end of the book's data; the other two parts stand still. */
export const heatClock = storeClock(
  useThermalStore,
  (s) => {
    if (s.tab !== 'heat') return null;
    const end = totalTime(heatingPlan(s));
    const tau = Math.min(s.tau, end);
    return {
      kind: 'time',
      at: tau,
      from: 0,
      to: end,
      step: niceStep(end / 40),
      seconds: HEAT_SHOWN,
      text: L(at('vi', tau), at('en', tau)),
    };
  },
  (tau) => {
    setThermal({ tau });
  },
);
