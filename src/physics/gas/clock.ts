import { formatNumber } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from './card';
import { FLIGHT_END } from './molecules';
import { setGas, statesOf, useGasStore } from './store';

/**
 * From state 1 to state 2 along the drawn process: an order of states, the book gives no time. The
 * molecules fly in time, 5 ps a second; the textbook's tables are measurements and stand still.
 */
export const gasClock = storeClock(
  useGasStore,
  (s) => {
    if (s.tab === 'molecules') {
      const t = formatNumber('vi', s.flight, { maximumFractionDigits: 0 });
      return {
        kind: 'time',
        at: s.flight,
        from: 0,
        to: FLIGHT_END,
        step: 5,
        fine: 0.05,
        seconds: FLIGHT_END / 5,
        text: L(`t = ${t} ps`, `t = ${t} ps`),
      };
    }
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
  (at, { tab }) => {
    setGas(tab === 'molecules' ? { flight: at } : { along: at });
  },
);
