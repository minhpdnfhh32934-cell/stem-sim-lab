import { storyClock } from '../storyClock';
import { operon } from './model';
import { storyOf } from './operon3d/layout';
import { restoreOperon, useOperon } from './store';

/** How the state asked for comes about, step by step: the repressor, then RNA polymerase. */
export const operonClock = storyClock(useOperon, (s) => storyOf(operon(s)), restoreOperon);
