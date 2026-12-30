import { temperatureClock } from '../temperature';
import { applyBonding, HYDRIDE_MARKS, useBondingStore } from './store';

/** The hydrides boil one after another, those with hydrogen bonds later than their group's trend. */
export const intermolecularForcesClock = temperatureClock(
  useBondingStore,
  'temperatureC',
  () => HYDRIDE_MARKS,
  applyBonding,
  (s) => s.unit,
);
