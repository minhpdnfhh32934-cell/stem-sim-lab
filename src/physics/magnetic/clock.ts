import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from './card';
import { setMagnetic, useMagneticStore } from './store';

const at = (locale: Locale, alpha: number) =>
  `α = ${formatNumber(locale, alpha, { maximumFractionDigits: 1 })}°`;

/** The held wire is turned from 0° to 180° in the field; the measurement stands still. */
export const magneticClock = storeClock(
  useMagneticStore,
  ({ tab, alpha }) =>
    tab === 'force'
      ? {
          kind: 'sweep',
          at: alpha,
          from: 0,
          to: 180,
          step: 15,
          fine: 0.5,
          seconds: 9,
          text: L(at('vi', alpha), at('en', alpha)),
        }
      : null,
  (alpha) => {
    setMagnetic({ alpha });
  },
);
