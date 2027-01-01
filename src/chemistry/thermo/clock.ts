import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { reactionEnthalpy } from './enthalpy';
import { setReacted, useEnthalpyStore } from './store';

/** The reaction goes from nothing reacted to all of it: a share, the data give no time. */
export const enthalpyClock = storeClock(
  useEnthalpyStore,
  ({ id, reacted }) => {
    const res = reactionEnthalpy(id);
    if (!res?.ok || res.kind === 'none') return null;
    const pct = String(Math.round(reacted * 100));
    return {
      kind: 'sweep',
      at: reacted,
      from: 0,
      to: 1,
      step: 0.1,
      seconds: 5,
      text: L(`Đã phản ứng: ${pct} %`, `Reacted: ${pct} %`),
    };
  },
  (reacted) => ({ reacted }),
  setReacted,
);
