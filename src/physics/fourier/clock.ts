import { storeClock } from '@/modules/clock';
import { L } from './card';
import { orderStep, setFourier, topOrder, useFourierStore } from './store';

/** The wave's harmonics are added one after another, two a second: an order, not a time of it. */
export const fourierClock = storeClock(
  useFourierStore,
  ({ N, wave }) => ({
    kind: 'sweep',
    at: N,
    from: 1,
    to: topOrder(wave),
    step: orderStep(wave),
    fine: orderStep(wave),
    seconds: (topOrder(wave) - 1) / orderStep(wave) / 2,
    text: L(`đến bậc N = ${String(N)}`, `up to order N = ${String(N)}`),
  }),
  (N) => {
    setFourier({ N });
  },
);
