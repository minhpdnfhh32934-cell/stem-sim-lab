import type { Locale } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { sci } from '@/ui/sciNumber';
import { L } from '../common';
import { C_RANGE, setAqueous, strongPH, useAqueousStore } from './store';

/** −lg C: 0 (never −0) at 1 mol/L, one more at every tenfold dilution. */
const dilution = (c: number) => 0 - Math.log10(c);

/**
 * A strong acid or base is diluted from the most to the least concentrated solution of the lesson,
 * tenfold a second (Step: tenfold). A pH or an ion concentration that was given stands still: how
 * such a solution takes a dilution depends on what is dissolved in it.
 */
export const aqueousClock = storeClock(
  useAqueousStore,
  ({ given, solute, c }) => {
    if (given !== 'solution') return null;
    const text = (locale: Locale) => `C(${solute}) = ${sci(locale, c)} mol/L`;
    return {
      kind: 'sweep',
      at: dilution(c),
      from: dilution(C_RANGE.max),
      to: dilution(C_RANGE.min),
      step: 1,
      fine: 0.02,
      seconds: 8,
      text: L(text('vi'), text('en')),
    };
  },
  // 12 digits: 0.035 mol/L typed is 0.035 again after an opening run.
  (at, { solute }) => {
    const c = Number((10 ** -at).toPrecision(12));
    return { c, pH: strongPH(solute, c) };
  },
  setAqueous,
);
