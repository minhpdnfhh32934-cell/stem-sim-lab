import { storeClock } from '@/modules/clock';
import { PERIOD3_ROWS } from '../data/period3';
import { elementText } from '../periodic/clock';
import { selectPeriod3Element, usePeriodTrendStore } from './store';

const FIRST = Math.min(...PERIOD3_ROWS.map((r) => r.z));
const LAST = Math.max(...PERIOD3_ROWS.map((r) => r.z));

/** Na to Cl, one card after the other as if each were pressed, 1.5 s each to read it. */
export const periodTrendClock = storeClock(
  usePeriodTrendStore,
  ({ z }) => ({
    kind: 'sweep',
    at: z,
    from: FIRST,
    to: LAST,
    step: 1,
    fine: 1,
    seconds: (LAST - FIRST) * 1.5,
    text: elementText(z),
  }),
  (z) => ({ z }),
  ({ z }) => {
    selectPeriod3Element(z);
  },
);
