import { temperatureClock } from '../temperature';
import { hapMarks, setHap, useHapStore } from './store';

/** The compounds of the chart on screen boil one after another; the eliminations stand still. */
export const halideAlcoholPhenolClock = temperatureClock(
  useHapStore,
  'temperatureC',
  hapMarks,
  setHap,
);
