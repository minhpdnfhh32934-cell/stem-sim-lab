import type { Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from '../common';
import {
  VOLUME_STEPS,
  addedVolume,
  fixedText,
  maxVolume,
  setTitration,
  useTitrationStore,
  volumePlaces,
} from './store';

/** The burette runs from 0 to its end (twice the equivalence volume): a volume, not a time. */
export const titrationClock = storeClock(
  useTitrationStore,
  (s) => {
    const to = maxVolume(s);
    const vb = addedVolume(s);
    const d = volumePlaces(s);
    const text = (locale: Locale) => `V(NaOH) = ${fixedText(locale, vb, d)} mL`;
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
