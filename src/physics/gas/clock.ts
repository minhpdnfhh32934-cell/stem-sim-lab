import { storeClock } from '@/modules/clock';
import { L } from './card';
import { setGas, statesOf, useGasStore } from './store';

/** From state 1 to state 2 along the drawn process: an order of states, the book gives no time. */
export const gasClock = storeClock(
  useGasStore,
  (s) => {
    if (s.tab !== 'process' || !statesOf(s).s2) return null;
    const share = String(Math.round(s.along * 100));
    return {
      kind: 'sweep',
      at: s.along,
      from: 0,
      to: 1,
      step: 0.05,
      seconds: 6,
      text:
        s.along <= 0
          ? L('Trạng thái 1', 'State 1')
          : s.along >= 1
            ? L('Trạng thái 2', 'State 2')
            : L(`Từ 1 sang 2: ${share} %`, `From 1 to 2: ${share} %`),
    };
  },
  (along) => {
    setGas({ along });
  },
);
