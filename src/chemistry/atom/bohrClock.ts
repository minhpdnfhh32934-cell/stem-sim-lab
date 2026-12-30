import { storeClock } from '@/modules/clock';
import { L } from '../common';
import { useBohrStore } from './bohrStore';

/** Seconds until every shell is back where it started, at ×1. */
const ROUND = 75;

/**
 * The electrons going round: a picture without a time law, as the lesson's label says, so the bar
 * shows no time.
 */
export const bohrClock = storeClock(
  useBohrStore,
  ({ turn }) => ({
    kind: 'steps',
    at: turn,
    from: 0,
    to: 1,
    step: 1 / ROUND,
    fine: 1 / (ROUND * 60),
    seconds: ROUND,
    loop: true,
    text: L('Chuyển động minh họa', 'Illustrative motion'),
  }),
  (turn) => ({ turn }),
  useBohrStore.setState,
);

/**
 * Angle (rad) of shell `i` with `count` electrons: outer shells slower, and each in whole places of
 * its own electrons over the round, so the start follows the end without a jump.
 */
export function shellAngle(turn: number, i: number, count: number): number {
  return (2 * Math.PI * turn * Math.max(1, Math.round((6 * count) / (i + 1)))) / count;
}
