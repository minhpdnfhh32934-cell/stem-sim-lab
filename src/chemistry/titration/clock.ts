import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from '../common';
import {
  VOLUME_STEPS,
  addedVolume,
  maxVolume,
  setTitration,
  useTitrationStore,
  volumeDecimals,
} from './store';

/** The burette runs from 0 to its end (twice the equivalence volume): a volume, not a time. */
export const titrationClock = storeClock(
  useTitrationStore,
  (s) => {
    const to = maxVolume(s);
    const vb = addedVolume(s);
    const d = volumeDecimals(to);
    const text = (locale: Locale) =>
      `V(NaOH) = ${formatNumber(locale, vb, { minimumFractionDigits: d, maximumFractionDigits: d })} mL`;
    return {
      kind: 'sweep',
      at: vb,
      from: 0,
      to,
      step: to / 40,
      fine: to / VOLUME_STEPS,
      seconds: 12,
      text: L(text('vi'), text('en')),
    };
  },
  (vb) => ({ vb }),
  setTitration,
);
