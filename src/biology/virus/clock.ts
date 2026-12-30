import { storeClock } from '@/modules/clock';
import { STAGES, STAGE_TEXT } from './parts';
import { restoreVirus, useVirus, type VirusState } from './store';

const stageAt = (at: number) => Math.min(STAGES.length - 1, Math.floor(at));

export const placeOf = ({ course, stage }: Pick<VirusState, 'course' | 'stage'>): number =>
  course ?? stage;

/** The five stages one after another, 4 s each to read them: their lengths are not data. */
export const virusClock = storeClock(
  useVirus,
  (s) => ({
    kind: 'steps',
    at: placeOf(s),
    from: 0,
    to: STAGES.length,
    step: 1,
    fine: 0.01,
    seconds: 4 * STAGES.length,
    text: STAGE_TEXT[STAGES[s.stage] ?? STAGES[0]].name,
  }),
  (at) => ({ course: at, stage: stageAt(at) }),
  restoreVirus,
);
