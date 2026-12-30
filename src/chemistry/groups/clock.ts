import { temperatureClock } from '../temperature';
import { iaMarks, iiaMarks, setIa, setIia, useIaStore, useIiaStore } from './store';

/** The metals melt, or boil, one after another on the chart of that property; the others stand still. */
export const groupIAClock = temperatureClock(useIaStore, 'temperatureC', iaMarks, setIa);
export const groupIIAClock = temperatureClock(useIiaStore, 'temperatureC', iiaMarks, setIia);
