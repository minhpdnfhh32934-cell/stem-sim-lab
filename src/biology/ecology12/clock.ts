import { storeClock } from '@/modules/clock';
import { fieldText } from '@/ui/fieldText';
import { L } from '../common';
import { storyClock } from '../storyClock';
import type { StoryStep } from '../view3d/primitives/story';
import { PYRAMIDS, zoneAt, type Pyramid } from './model';
import { T_RANGE, restorePyramid, restoreTolerance, usePyramid, useTolerance } from './store';

/** The temperature rises through the zones of the tolerance curve. */
export const toleranceClock = storeClock(
  useTolerance,
  ({ t }) => ({
    kind: 'sweep',
    at: t,
    from: T_RANGE[0],
    to: T_RANGE[1],
    step: 5,
    seconds: 15,
    text: L(`t° = ${fieldText('vi', t, zoneAt)} °C`, `t° = ${fieldText('en', t, zoneAt)} °C`),
  }),
  (t) => ({ t }),
  restoreTolerance,
);

/** What the producers hold, then what each level passes on to the next. */
export const energyStory = (p: Pyramid): readonly StoryStep[] =>
  p.levels.map(({ level }) => {
    const name =
      level === 1
        ? L('Bậc 1', 'Level 1')
        : L(
            `Bậc ${String(level - 1)} → ${String(level)}`,
            `Level ${String(level - 1)} → ${String(level)}`,
          );
    return { seconds: level === 1 ? 1.5 : 3, text: name, name };
  });

/** Only an energy pyramid says what goes up: the counts and the biomass stand still. */
export const pyramidClock = storyClock(
  usePyramid,
  ({ pyramid }) => {
    const p = PYRAMIDS.find((x) => x.id === pyramid);
    return p?.kind === 'energy' ? energyStory(p) : null;
  },
  restorePyramid,
);
