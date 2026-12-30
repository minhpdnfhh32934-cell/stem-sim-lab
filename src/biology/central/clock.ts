/**
 * "DNA → mRNA → Protein" and "Đột biến điểm" on the shared time bar (#495): an order of steps, so no
 * time is written. Both places live in the 3D views' stores; the 2D pages read them too.
 */
import { storeClock } from '@/modules/clock';
import { afterPicture, heardFrom, withStops } from '@/modules/clockParts';
import { L } from '../common';
import { momentAt, stepMoments } from './dogma3d/binding';
import { PHASE_NAME } from './dogma3d/components';
import { currentCoding, dogma3dFor, useDogma3D } from './dogma3d/store';
import { mutationSteps } from './mutation3d/binding';
import { stepName } from './mutation3d/facts';
import { currentMutation, mutation3dFor, useMutation3D } from './mutation3d/store';
import { useDogmaStore } from './state';

/** What the bar rounds to (s): a phase begins just past its first moment, never just before. */
const FINE = 0.001;

const dogmaRun = () => {
  const coding = currentCoding();
  return coding === null ? null : dogma3dFor(coding);
};

export const centralDogmaClock = afterPicture(
  withStops(
    storeClock<{ t: number }>(
      { getState: useDogma3D.getState, subscribe: heardFrom(useDogma3D, useDogmaStore) },
      ({ t }) => {
        const run = dogmaRun();
        if (!run) return null;
        const { n, steps, total } = run.clock;
        const { phase, made, step } = momentAt(run.clock, t);
        const at = phase === 'translation' ? `${step + 1}/${steps}` : `${made}/${n}`;
        const { vi, en } = PHASE_NAME[phase === 'translation' ? 'translation' : 'transcription'];
        return {
          kind: 'steps',
          at: Math.min(t, total),
          from: 0,
          to: total,
          step: 1,
          fine: FINE,
          seconds: total,
          text: L(`${vi} ${at}`, `${en} ${at}`),
        };
      },
      (t) => ({ t }),
      useDogma3D.setState,
    ),
    () => {
      const run = dogmaRun();
      return run
        ? [
            ...stepMoments(run.clock)
              .slice(1)
              .map((t) => t + FINE),
            run.clock.total,
          ]
        : [];
    },
  ),
);

/** Shows the start of transcription or of translation. */
export const goToPhase = (start: number) => {
  centralDogmaClock.seek(start === 0 ? 0 : start + FINE);
};

const mutationRun = () => {
  const now = currentMutation(useDogmaStore.getState());
  return now.ok && now.m ? mutation3dFor(now.coding, now.m) : null;
};

export const pointMutationClock = afterPicture(
  storeClock<{ t: number }>(
    { getState: useMutation3D.getState, subscribe: heardFrom(useMutation3D, useDogmaStore) },
    ({ t }) => {
      const run = mutationRun();
      if (!run) return null;
      const steps = mutationSteps(run);
      return {
        kind: 'steps',
        at: Math.min(t, steps),
        from: 0,
        to: steps,
        step: 1,
        // About 1.4 s a codon; a long gene goes faster.
        seconds: steps * Math.max(0.3, Math.min(1.4, 20 / steps)),
        text: stepName(run, Math.floor(t + 1e-6)),
      };
    },
    (t) => ({ t }),
    useMutation3D.setState,
  ),
);

// A new sequence is read from its beginning; a new mutation shows at once what it has done.
let coding = currentCoding();
let run = mutationRun();
useMutation3D.setState({ t: Infinity });
useDogmaStore.subscribe(() => {
  const typed = currentCoding();
  if (typed !== null && typed !== coding) {
    coding = typed;
    useDogma3D.setState({ t: 0, selected: null });
  }
  const now = mutationRun();
  if (now !== run) {
    run = now;
    useMutation3D.setState({ t: Infinity });
  }
});
