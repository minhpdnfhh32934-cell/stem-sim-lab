import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { niceStep } from '../../common/chart2d';
import { HALF_LIVES } from '../nuclear3d';
import { L, UNIT_NAME } from './card';
import { setDecay, useDecayStore } from './store';

const n = (locale: Locale, v: number) => formatNumber(locale, v, { maximumSignificantDigits: 6 });

/** Five half-lives in 10 s, for the law and the random run alike; the safety part stands still. */
export const decayClock = storeClock(
  useDecayStore,
  ({ tab, t, T, unit }) =>
    tab === 'safety'
      ? null
      : {
          kind: 'time',
          at: t,
          from: 0,
          to: HALF_LIVES * T,
          step: niceStep(T / 20),
          seconds: 10,
          text: L(
            `t = ${n('vi', t)} ${UNIT_NAME[unit].vi}`,
            `t = ${n('en', t)} ${UNIT_NAME[unit].en}`,
          ),
        },
  (t) => {
    setDecay({ t });
  },
);
