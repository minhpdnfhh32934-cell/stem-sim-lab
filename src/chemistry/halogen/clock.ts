import { temperatureClock } from '../temperature';
import { HX_MARKS, setHalogenTemperature, useHalogenStore, X2_MARKS } from './store';

/** F₂ to I₂ melt, then boil; the hydrogen halides boil, HF long after the others. */
export const halogensClock = temperatureClock(
  useHalogenStore,
  'temperatureC',
  () => X2_MARKS,
  setHalogenTemperature,
);
export const hydrogenHalidesClock = temperatureClock(
  useHalogenStore,
  'hxTemperatureC',
  () => HX_MARKS,
  setHalogenTemperature,
);
