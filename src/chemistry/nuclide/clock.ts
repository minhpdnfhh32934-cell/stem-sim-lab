import { storeClock } from '@/modules/clock';
import { elementText } from '../periodic/clock';
import { Z_MAX, Z_MIN } from './composition';
import { shownAtom, useCompositionStore } from './store';

/**
 * The learner's atom is built from hydrogen on, two elements a second: a proton more each time,
 * with the neutrons and electrons of that element's own atom. Hydrogen itself has nothing before it.
 */
export const compositionClock = storeClock(
  useCompositionStore,
  (s) =>
    s.z === Z_MIN
      ? null
      : {
          kind: 'sweep',
          at: Math.min(s.at, s.z),
          from: Z_MIN,
          to: s.z,
          step: 1,
          fine: 0.02,
          seconds: (s.z - Z_MIN) / 2,
          text: elementText(shownAtom(s).z),
        },
  (at, { z }) => ({ at: at >= z ? Z_MAX : at }),
  (patch) => {
    useCompositionStore.setState(patch);
  },
);
