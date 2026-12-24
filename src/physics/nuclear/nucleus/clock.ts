import { storeClock } from '@/modules/clock';
import { sidesOf } from './arrange';
import { L } from './card';
import { setNucleus, useNucleusStore } from './store';

/** Which arrangement is on screen; between two of them the nucleons are on their way. */
const words = (step: number, last: number) =>
  step <= 0
    ? L('Trước phản ứng', 'Before the reaction')
    : step >= last
      ? L('Sau phản ứng', 'After the reaction')
      : step === 1
        ? L('Hạt nhân X', 'Nucleus X')
        : L('Các nucleon sắp xếp lại', 'The nucleons rearrange');

/** The reactions, side after side: no time, the book gives none. The other parts stand still. */
export const nucleusClock = storeClock(
  useNucleusStore,
  ({ tab, reaction, step }) => {
    if (tab !== 'reactions') return null;
    const last = sidesOf(reaction).length - 1;
    return {
      kind: 'steps',
      at: Math.min(step, last),
      from: 0,
      to: last,
      step: 1,
      fine: 0.01,
      seconds: 4 * last,
      text: words(step, last),
    };
  },
  (step) => {
    setNucleus({ step });
  },
);
