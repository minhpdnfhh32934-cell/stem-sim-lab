import { describe, expect, it } from 'vitest';
import { assignHands as assign, type HandPlaces, placeOf, rememberHands } from './hands';
import { makeSyntheticHand } from './testing';
import type { HandFrame } from './types';

const at = (x: number, handedness: 'Left' | 'Right' = 'Right') =>
  makeSyntheticHand({ center: { x, y: 0.5 }, handedness });
const wrist = (x: number, side?: 'Left' | 'Right') => placeOf(at(x, side), 1);
const assignHands = (hands: readonly HandFrame[], last: HandPlaces) => assign(hands, last, 1);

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

  it('measures in picture widths: a crossing on a wide picture', () => {
    const wide = 16 / 9;
    const hand = (x: number, y: number, handedness: 'Left' | 'Right') =>
      makeSyntheticHand({ center: { x, y }, handedness });
    const last = [
      placeOf(hand(0.42, 0.35, 'Left'), wide),
      placeOf(hand(0.58, 0.65, 'Right'), wide),
    ] as const;
    const now = [hand(0.42, 0.35, 'Right'), hand(0.58, 0.65, 'Left')] as const;
    expect(assign(now, last, wide)).toEqual([now[1], now[0]]);
  });

  it('the hand that stays keeps its pointer even when its label is wrong for a moment', () => {
    const r = at(0.6, 'Left');
    expect(assignHands([r], [wrist(0.4, 'Left'), wrist(0.6)])).toEqual([null, r]);
  });

  it('the hand that stays keeps its pointer when it moves to where the other one was', () => {
    const r = at(0.3);
    expect(assignHands([r], [wrist(0.3, 'Left'), wrist(0.15)])).toEqual([null, r]);
  });

  it('on a wide picture, another hand higher or lower does not inherit the pointer', () => {
    const wide = 16 / 9;
    const last = placeOf(
      makeSyntheticHand({ center: { x: 0.5, y: 0.3 }, handedness: 'Left' }),
      wide,
    );
    const r = makeSyntheticHand({ center: { x: 0.5, y: 0.7 }, handedness: 'Right' });
    expect(assign([r], [last, null], wide)).toEqual([null, r]);
  });

  it('a hand that comes back far from the one just hidden takes its own pointer', () => {
    const l = makeSyntheticHand({ center: { x: 0.6, y: 0.3 }, handedness: 'Left' });
    const low = makeSyntheticHand({ center: { x: 0.6, y: 0.7 } });
    const last = [placeOf(at(0.1, 'Left'), 4 / 3), placeOf(low, 4 / 3)] as const;
    expect(assign([l], last, 4 / 3)).toEqual([l, null]);
  });

  it('hands in view never trade pointers, whatever comes and goes (random walks)', () => {
    // A small fixed-seed generator: the same walks every time.
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sides = ['Left', 'Right'] as const;
    let returned = 0;
    let lost = 0;
    for (let run = 0; run < 300; run++) {
      const walk = sides.map(() => ({ x: random(), y: random() }));
      let last: HandPlaces = [null, null];
      let before: (number | null)[] = [null, null];
      const own: (number | null)[] = [null, null];
      for (let frame = 0; frame < 60; frame++) {
        const seen = sides.flatMap((handedness, i) => {
          const p = walk[i] ?? { x: 0, y: 0 };
          const turn = 2 * Math.PI * random();
          p.x = Math.min(1, Math.max(0, p.x + 0.15 * Math.cos(turn)));
          p.y = Math.min(1, Math.max(0, p.y + 0.15 * Math.sin(turn)));
          if (frame > 0 && random() < 0.2) return [];
          return [{ image: [{ ...p, z: 0 }], world: [], handedness } satisfies HandFrame];
        });
        if (random() < 0.5) seen.reverse();
        const got = assignHands(seen, last);
        const now = sides.map((side) => {
          const i = got.findIndex((hand) => hand?.handedness === side);
          return i < 0 ? null : i;
        });
        for (const i of [0, 1]) {
          const pointer = now[i] ?? null;
          if (pointer === null) continue;
          if (before[i] !== null) expect(pointer).toBe(before[i]);
          else if (frame > 0) {
            returned++;
            if (pointer !== own[i]) lost++;
          }
          own[i] = pointer;
        }
        last = rememberHands(got, last, 1);
        before = now;
      }
    }
    // Only a hand coming back right where the other one vanished can be taken for it.
    expect(lost / returned).toBeLessThan(0.01);
  });
});
