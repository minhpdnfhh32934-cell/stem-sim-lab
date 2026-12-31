import { formatNumber, type Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { temperatureClock, temperatureTrack } from '../temperature';
import { C_MAX, C_MIN } from './model';
import { caMarks, hapMarks, setCa, setHap, useCaStore, useHapStore, type CaState } from './store';

/** The compounds of the chart on screen boil one after another; the eliminations stand still. */
export const halideAlcoholPhenolClock = temperatureClock(
  useHapStore,
  'temperatureC',
  hapMarks,
  setHap,
);

const concentration = (locale: Locale, C: number) =>
  `C = ${formatNumber(locale, C, { maximumSignificantDigits: 3 })} mol/L`;

/**
 * The compounds of the chart on screen boil one after another; the acid is diluted from 1 M, tenfold
 * in each unit of the bar.
 */
export const carbonylAcidClock = storeClock<CaState>(
  useCaStore,
  (s) =>
    s.tab === 'acid'
      ? {
          kind: 'sweep',
          at: -Math.log10(s.C / C_MAX),
          from: 0,
          to: Math.log10(C_MAX / C_MIN),
          step: 0.5,
          fine: 0.02,
          seconds: 10,
          text: L(concentration('vi', s.C), concentration('en', s.C)),
        }
      : temperatureTrack(caMarks(s), s.temperatureC),
  // 12 digits: 0.1234 mol/L typed is 0.1234 again after an opening run.
  (at, { tab }) =>
    tab === 'acid' ? { C: Number((C_MAX * 10 ** -at).toPrecision(12)) } : { temperatureC: at },
  setCa,
);
