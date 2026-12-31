import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { ELEMENTS, elementByZ } from '../data/elements';
import { selectElement, usePeriodicStore } from './store';

/** "Z = 26 · Fe": how the bar names an element. */
export const elementText = (z: number) => {
  const text = `Z = ${String(z)} · ${elementByZ(z)?.symbol ?? ''}`;
  return L(text, text);
};

const LAST = ELEMENTS.length;

/**
 * The chosen element runs through the table, three a second. One clock for the periodic table and
 * the electron configurations: they share the element, so an opening run cut short by going from
 * one to the other still gives the learner's element back.
 */
export const elementClock = storeClock(
  usePeriodicStore,
  ({ selected }) => ({
    kind: 'sweep',
    at: selected,
    from: 1,
    to: LAST,
    step: 1,
    fine: 1,
    seconds: (LAST - 1) / 3,
    text: elementText(selected),
  }),
  (selected) => ({ selected }),
  ({ selected }) => {
    if (selected !== undefined) selectElement(selected);
  },
);

/** The learner's own choice: the run ends, also when it was just passing that element. */
export function pickElement(z: number): void {
  elementClock.rest();
  selectElement(z);
}
