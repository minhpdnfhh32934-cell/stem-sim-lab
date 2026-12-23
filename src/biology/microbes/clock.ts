import { formatNumber } from '@/app/i18n';
import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { niceStep } from '../fmt';
import { PHASES, PHASE_TEXT } from './phases';
import { useGrowth } from './store';

/**
 * Formula: the culture from 0 to t in 8 s. Four phases: one after another, 4 s each to read them;
 * their lengths are not data, so no time is shown there.
 */
export const growthClock = storeClock(
  useGrowth,
  ({ view, t, at, phase, course }) => {
    if (view === 'phases')
      return {
        kind: 'steps',
        at: course ?? PHASES.indexOf(phase),
        from: 0,
        to: PHASES.length,
        step: 1,
        fine: 0.01,
        seconds: 4 * PHASES.length,
        text: PHASE_TEXT[phase].name,
      };
    if (t === 0) return null;
    const now = at ?? t;
    return {
      kind: 'time',
      at: now,
      from: 0,
      to: t,
      step: niceStep(t, 40),
      seconds: 8,
      text: L(`t = ${formatNumber('vi', now)} phút`, `t = ${formatNumber('en', now)} min`),
    };
  },
  (at, { view, t }) => {
    if (view === 'formula') useGrowth.setState({ at: at === t ? null : at });
    else
      useGrowth.setState({
        course: at,
        phase: PHASES[Math.min(PHASES.length - 1, Math.floor(at))] ?? 'lag',
      });
  },
);
