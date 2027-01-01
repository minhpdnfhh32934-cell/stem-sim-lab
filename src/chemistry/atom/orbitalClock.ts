import { storyClock } from '@/biology/storyClock';
import { gone } from '@/biology/view3d/primitives/story';
import { L, step } from '../common';
import { useOrbitalStore, type OrbitalState } from './orbitalStore';

export const ORBITAL_STORY = [
  step(5, L('Từng phép đo một', 'One measurement at a time')),
  step(6, L('Rất nhiều phép đo', 'A great many measurements')),
] as const;

/** The first step is slow enough to see the dots come one by one. */
const FIRST = 40;

/** How many of `total` measured positions are there at a place in the story. */
export const measured = (course: number | null, total: number): number =>
  Math.floor(FIRST * gone(course, 0) + Math.max(0, total - FIRST) * gone(course, 1) ** 2 + 1e-9);

export const orbitalClock = storyClock<OrbitalState>(
  useOrbitalStore,
  () => ORBITAL_STORY,
  ({ course = null }) => {
    useOrbitalStore.setState({ course });
  },
);
