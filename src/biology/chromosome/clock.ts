import { storyClock } from '../storyClock';
import { planOf, storyOf } from './chromosome3d/change';
import { restoreChromosome, useChromosome } from './store';

/** The structural change: break, move, join, compare. The counts and the Down table stand still. */
export const chromosomeClock = storyClock(
  useChromosome,
  ({ tab, structure }) => (tab === 'structure' ? storyOf(planOf(structure)) : null),
  restoreChromosome,
);
