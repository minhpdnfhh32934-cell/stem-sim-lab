import { temperatureClock } from '../temperature';
import { AMINE_MARKS, setAmine, useAmineStore } from './store';

/** The amines of Bảng 8.1 boil one after another; names and isomers stand still. */
export const amineClock = temperatureClock(
  useAmineStore,
  'temperatureC',
  ({ tab }) => (tab === 'properties' ? AMINE_MARKS : []),
  setAmine,
);
