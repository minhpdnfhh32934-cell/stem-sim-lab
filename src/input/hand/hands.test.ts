import { describe, expect, it } from 'vitest';
import { assignHands, wristOf } from './hands';
import { makeSyntheticHand } from './testing';

const at = (x: number) => makeSyntheticHand({ center: { x, y: 0.5 } });
const wrist = (x: number) => wristOf(at(x));

describe('assignHands', () => {
  const left = at(0.2);
  const right = at(0.8);

  it('new hands take the pointers in order', () => {
    expect(assignHands([], [null, null])).toEqual([null, null]);
    expect(assignHands([left], [null, null])).toEqual([left, null]);
    expect(assignHands([left, right], [null, null])).toEqual([left, right]);
  });

  it('a hand keeps its pointer when the order swaps', () => {
    expect(assignHands([right, left], [wrist(0.25), wrist(0.75)])).toEqual([left, right]);
  });

  it('the hand that stays keeps its pointer, and a newcomer takes the free one', () => {
    expect(assignHands([right], [wrist(0.2), wrist(0.8)])).toEqual([null, right]);
    expect(assignHands([right], [null, wrist(0.8)])).toEqual([null, right]);
    expect(assignHands([left, right], [null, wrist(0.8)])).toEqual([left, right]);
    expect(assignHands([right, left], [null, wrist(0.8)])).toEqual([left, right]);
    expect(assignHands([left, right], [wrist(0.8), null])).toEqual([right, left]);
  });
});
