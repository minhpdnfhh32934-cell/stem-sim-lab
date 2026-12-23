import { storeClock } from '@/modules/clock';
import { L } from './card';
import { N_MAX, setFourier, useFourierStore } from './store';

/** The harmonics are added one after another, two a second: an order, not a time of the wave. */
export const fourierClock = storeClock(
  useFourierStore,
  ({ N }) => ({
    kind: 'sweep',
    at: N,
    from: 1,
    to: N_MAX,
    step: 1,
    fine: 1,
    seconds: (N_MAX - 1) / 2,
    text: L(`N = ${String(N)} họa âm`, `N = ${String(N)} harmonics`),
  }),
  (N) => {
    setFourier({ N });
  },
);
