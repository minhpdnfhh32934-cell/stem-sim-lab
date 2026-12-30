import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { OLDEST_FIRST, restoreEvolution, useEvolution } from './store';

/** The place on the strip: periods gone by, and how much of the current one. */
export const periodsGone = ({ course, period }: { course: number | null; period: string }) =>
  course ?? OLDEST_FIRST.findIndex((p) => p.id === period);

const periodAt = (at: number) => OLDEST_FIRST[Math.min(OLDEST_FIRST.length - 1, Math.floor(at))];
const short = (name = '') => name.split(' (')[0] ?? '';

/**
 * Geological time, the oldest period first, each as long on screen as the others (their real
 * lengths are in the table). The molecular evidence is a table: nothing moves there.
 */
export const evolutionClock = storeClock(
  useEvolution,
  (s) => {
    if (s.tab !== 'timescale') return null;
    const at = periodsGone(s);
    const name = periodAt(at)?.name;
    return {
      kind: 'sweep',
      at,
      from: 0,
      to: OLDEST_FIRST.length,
      step: 1,
      fine: 0.02,
      seconds: 2 * OLDEST_FIRST.length,
      text: L(short(name?.vi), short(name?.en)),
    };
  },
  (at, s) => ({ course: at, period: periodAt(at)?.id ?? s.period }),
  restoreEvolution,
);
