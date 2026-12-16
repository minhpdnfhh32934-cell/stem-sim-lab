import { describe, expect, it } from 'vitest';
import { assignHands, placeOf } from './hands';
import { makeSyntheticHand } from './testing';

const at = (x: number, handedness: 'Left' | 'Right' = 'Right') =>
  makeSyntheticHand({ center: { x, y: 0.5 }, handedness });
const wrist = (x: number, side?: 'Left' | 'Right') => placeOf(at(x, side));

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

  it('crossing hands keep their pointers by their left / right label', () => {
    const l = at(0.54, 'Left');
    const r = at(0.46);
    expect(assignHands([r, l], [wrist(0.46, 'Left'), wrist(0.54)])).toEqual([l, r]);
    // Quickly: from 0.4 / 0.6 to 0.6 / 0.4 in one frame.
    const fast = [at(0.6, 'Left'), at(0.4)] as const;
    expect(assignHands(fast, [wrist(0.4, 'Left'), wrist(0.6)])).toEqual([...fast]);
    expect(assignHands([fast[1], fast[0]], [wrist(0.4, 'Left'), wrist(0.6)])).toEqual([...fast]);
  });

  it('hands far apart keep their pointers when the labels are wrong', () => {
    const l = at(0.2, 'Right');
    const r = at(0.8, 'Left');
    expect(assignHands([l, r], [wrist(0.2, 'Left'), wrist(0.8, 'Right')])).toEqual([l, r]);
  });

  it('another hand appearing far away does not inherit the pointer', () => {
    const l = at(0.2, 'Left');
    expect(assignHands([l], [wrist(0.8), null])).toEqual([null, l]);
    expect(assignHands([l], [null, wrist(0.8)])).toEqual([l, null]);
  });
});
