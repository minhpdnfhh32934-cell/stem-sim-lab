import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from './card';
import { SHOWN_PERIOD } from './emwave3d';
import { RUN_PERIODS, setEm, useEmStore } from './store';

const text = (locale: Locale, t: number) =>
  `t = ${formatNumber(locale, t, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}T`;

/** The wave travels until paused; its time is counted in its own periods T = 1/f. */
export const emClock = storeClock(
  useEmStore,
  ({ t }) => ({
    kind: 'time',
    at: t,
    from: 0,
    to: RUN_PERIODS,
    step: 1 / 8,
    fine: 1 / 400,
    seconds: RUN_PERIODS * SHOWN_PERIOD,
    loop: true,
    text: L(text('vi', t), text('en', t)),
  }),
  (t) => {
    setEm({ t });
  },
);
