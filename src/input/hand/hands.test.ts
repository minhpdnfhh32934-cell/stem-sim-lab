import { describe, expect, it } from 'vitest';
import { createHandMatcher } from './hands';
import type { HandFrame } from './types';

type Side = HandFrame['handedness'];

/** A hand with its wrist at (x, y) of the picture: only the wrist and the label are read. */
const at = (side: Side, x: number, y = 0.5): HandFrame => ({
  image: [{ x, y, z: 0 }],
  world: [],
  handedness: side,
});
const L = (x: number, y?: number) => at('Left', x, y);
const R = (x: number, y?: number) => at('Right', x, y);

/** The x of each pointer's hand (null: none), frame by frame. */
const follow = (frames: HandFrame[][], aspect = 1): (number | null)[][] => {
  const match = createHandMatcher();
  return frames.map((hands) => match(hands, aspect).map((hand) => hand?.image[0]?.x ?? null));
};

describe('createHandMatcher', () => {
  it('new hands take the pointers in order', () => {
    expect(follow([[]])).toEqual([[null, null]]);
    expect(follow([[L(0.2)]])).toEqual([[0.2, null]]);
    expect(follow([[R(0.8), L(0.2)]])).toEqual([[0.8, 0.2]]);
  });

  it('a hand keeps its pointer when the order swaps, and a newcomer takes the free one', () => {
    expect(follow([[R(0.8)], [L(0.2), R(0.75)], [R(0.7), L(0.25)], [L(0.3)]]).slice(1)).toEqual([
      [0.75, 0.2],
      [0.7, 0.25],
      [null, 0.3],
    ]);
  });

  it('crossing hands keep their pointers, quickly and on a wide picture too', () => {
    expect(
      follow([
        [L(0.4), R(0.6)],
        [R(0.4), L(0.6)],
      ])[1],
    ).toEqual([0.6, 0.4]);
    const wide = [
      [L(0.42, 0.35), R(0.58, 0.65)],
      [R(0.42, 0.35), L(0.58, 0.65)],
    ];
    expect(follow(wide, 16 / 9)[1]).toEqual([0.58, 0.42]);
  });

  it('a wrong label for a moment changes nothing', () => {
    // Both wrong, far apart.
    expect(
      follow([
        [L(0.2), R(0.8)],
        [R(0.2), L(0.8)],
      ])[1],
    ).toEqual([0.2, 0.8]);
    // The only hand left, with the hidden one's place near by.
    const near = [[L(0.3), R(0.45)], [R(0.45)], [L(0.45)], [L(0.45)], [R(0.45)]];
    expect(follow(near).slice(1)).toEqual(near.slice(1).map(() => [null, 0.45]));
    // Then the hidden hand comes back.
    const back = [[L(0.35), R(0.6)], [R(0.6)], [L(0.6)], [R(0.6), L(0.35)]];
    expect(follow(back)[3]).toEqual([0.35, 0.6]);
  });

  it('a hand keeps its pointer when it moves to where the hidden one was', () => {
    expect(follow([[L(0.3), R(0.15)], [R(0.3)]])[1]).toEqual([null, 0.3]);
  });

  it('another hand does not inherit the pointer from afar', () => {
    expect(follow([[R(0.8)], [L(0.2)]])[1]).toEqual([null, 0.2]);
    expect(follow([[L(0.5, 0.3)], [R(0.5, 0.7)]], 16 / 9)[1]).toEqual([null, 0.5]);
    // Nor where the hand it comes back for is remembered.
    const away = [[L(0.1, 0.7), R(0.6, 0.7)], [R(0.6, 0.7)], [L(0.6, 0.3)]];
    expect(follow(away, 4 / 3)[2]).toEqual([0.6, null]);
  });

  it('a label wrong from the start is corrected without changing the pointer', () => {
    const one = [[L(0.5)], [R(0.5)], [R(0.5)], [R(0.5)], [R(0.5)], [R(0.5)]];
    expect(follow(one)).toEqual(one.map(() => [0.5, null]));
    const both = [[L(0.2), L(0.8)], ...Array.from({ length: 9 }, () => [R(0.8)])];
    expect(follow(both).slice(1)).toEqual(both.slice(1).map(() => [null, 0.8]));
  });

  it('the hidden hand at the same place is taken for the other one for two frames at most', () => {
    const turns = [[L(0.5), R(0.9)], [L(0.5)], [R(0.5)], [R(0.5)], [R(0.5)], [R(0.5)]];
    expect(follow(turns).slice(2)).toEqual([
      [0.5, null],
      [0.5, null],
      [null, 0.5],
      [null, 0.5],
    ]);
  });

  it('hands hidden in turn come back to their own pointers', () => {
    const turns = [[L(0.45), R(0.55)], [L(0.45)], [R(0.55)], [R(0.55), L(0.45)]];
    expect(follow(turns)[3]).toEqual([0.45, 0.55]);
  });

  it.each([
    [0, 0],
    [0.05, 0.01],
  ])('a hand in view keeps its pointer (random walks, %s of the labels wrong)', (wrong, most) => {
    // A small fixed-seed generator: the same walks every time.
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sides = ['Left', 'Right'] as const;
    let followed = 0;
    let changed = 0;
    for (let run = 0; run < 300; run++) {
      const match = createHandMatcher();
      const walk = sides.map(() => ({ x: random(), y: random() }));
      const pointer = [-1, -1];
      const inView = [0, 0];
      for (let frame = 0; frame < 60; frame++) {
        const hands = sides.map((side, i): HandFrame | null => {
          const p = walk[i] ?? { x: 0, y: 0 };
          const turn = 2 * Math.PI * random();
          const step = 0.15 * random();
          p.x = Math.min(1, Math.max(0, p.x + step * Math.cos(turn)));
          p.y = Math.min(1, Math.max(0, p.y + step * Math.sin(turn)));
          const hidden = frame > 0 && random() < 0.2;
          const label = random() < wrong ? (side === 'Left' ? 'Right' : 'Left') : side;
          return hidden ? null : at(label, p.x, p.y);
        });
        const seen = hands.filter((hand) => hand !== null);
        if (random() < 0.5) seen.reverse();
        const got = match(seen, 1);
        hands.forEach((hand, i) => {
          if (!hand) {
            inView[i] = 0;
            return;
          }
          const now = got.indexOf(hand);
          // From its fourth frame in view: before, it may still be taken for the other hand.
          if ((inView[i] ?? 0) >= 3) {
            followed++;
            if (now !== pointer[i]) changed++;
          }
          pointer[i] = now;
          inView[i] = (inView[i] ?? 0) + 1;
        });
      }
    }
    expect(followed).toBeGreaterThan(5000);
    expect(changed / followed).toBeLessThanOrEqual(most);
  });
});
