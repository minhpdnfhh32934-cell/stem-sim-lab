import { storeClock, type ModuleClock } from '@/modules/clock';
import { L } from '../common';
import { reactionById } from '../data/reactions';
import { lastPosition, useReactionStore } from './store';

/** Seconds from one key frame to the next at ×1, and the stop on each of them. */
const FRAME_S = 1 / 0.45;
const HOLD_S = 1.2;
/** Seconds for one substance of the equation. */
const COUNT_S = 1.2;

const clock = storeClock(
  useReactionStore,
  ({ id, t }) => {
    const r = reactionById(id);
    if (!r) return null;
    const last = lastPosition(id);
    const step = Math.floor(t + 1e-6);
    if (!r.mechanism)
      return {
        kind: 'steps',
        at: t,
        from: 0,
        to: last,
        step: 1,
        seconds: last * COUNT_S,
        text: L(`Đã đếm ${step}/${last} chất`, `${step}/${last} substances counted`),
      };
    const between = t - step > 1e-6 ? ` → ${step + 2}` : '';
    const where = `${step + 1}${between} / ${last + 1}`;
    return {
      kind: 'steps',
      at: t,
      from: 0,
      to: last,
      step: 1,
      fine: 0.01,
      seconds: last * FRAME_S,
      text: L(`Bước ${where}`, `Step ${where}`),
    };
  },
  (t) => ({ t }),
  useReactionStore.setState,
);

let hold = 0;
const fresh = (move: () => void) => () => {
  hold = 0;
  move();
};

/**
 * The mechanism frame by frame, or the atoms of the equation counted from left to right: an order of
 * steps, no time. "Dừng ở mỗi bước" holds each key frame for a moment.
 */
export const reactionClock: ModuleClock = {
  ...clock,
  open: fresh(() => {
    clock.open();
  }),
  play: (on) => {
    hold = 0;
    clock.play(on);
  },
  advance: (dt) => {
    const { id, t, stepPause } = useReactionStore.getState();
    if (!stepPause || !reactionById(id)?.mechanism) return clock.advance(dt);
    const quick = dt * clock.speed.get();
    if (hold > 0 && clock.get()?.playing) {
      hold -= quick;
      return true;
    }
    // Lands on the key frame itself, never just past it.
    const next = Math.floor(t + 1e-6) + 1;
    const on = clock.advance(Math.min(quick, (next - t) * FRAME_S) / clock.speed.get());
    if (useReactionStore.getState().t >= next) hold = HOLD_S;
    return on;
  },
};
