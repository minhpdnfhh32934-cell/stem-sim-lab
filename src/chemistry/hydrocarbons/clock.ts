import { temperatureClock } from '../temperature';
import { hcMarks, setHc, useHcStore } from './store';

/** The members of the chosen series melt, then boil, one after another. */
export const hydrocarbonsClock = temperatureClock(useHcStore, 'temperatureC', hcMarks, setHc);
