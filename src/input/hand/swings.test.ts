import { describe, expect, it } from 'vitest';
import model from '@data/hand_swing_model.json';
import golden from '../../../tests/fixtures/gestures/hand-swings-golden.json';
import { createSwings, type HandPlace, placeOf, swingChances, wayOf } from './swings';

/** A hand that moves by `dx`, `dy` hand sizes and grows by `grow` in 0.3 s, from 0.8 s on; then still. */
function swung(dx: number, dy: number, grow = 1, hz = 25, { opens = false, fist = true } = {}) {
  const swings = createSwings();
  return Array.from({ length: Math.round(1.8 * hz) }, (_, i) => {
    const t = i / hz;
    const u = Math.min(1, Math.max(0, (t - 0.8) / 0.3));
    const part = u * u * (3 - 2 * u);
    const size = 0.1 * grow ** part;
    const palm = (size / 2) * (opens ? grow ** -part : 1);
    return swings.read({ t, x: 0.6 + dx * 0.1 * part, y: 0.5 + dy * 0.1 * part, size, palm }, fist);
  }).filter((s) => s !== null);
}

/** What is told of a hand that goes `[from s, for s, hand sizes to its right, up, times larger]`, one after another. */
function arm(
  moves: readonly (readonly [number, number, number, number, number])[],
  { hz = 25, until = 4, fist = (_: number): boolean => true } = {},
) {
  const swings = createSwings();
  return Array.from({ length: Math.round(until * hz) }, (_, i) => {
    const t = i / hz;
    let [x, y, size] = [0.6, 0.5, 0.1];
    for (const [from, lasting, right, up, larger] of moves) {
      const u = Math.min(1, Math.max(0, (t - from) / lasting));
      const part = u * u * (3 - 2 * u);
      // The picture is not mirrored: the person's right is its left.
      x -= right * 0.1 * part;
      y -= up * 0.1 * part;
      size *= larger ** part;
    }
    return swings.read({ t, x, y, size, palm: size / 2 }, fist(t));
  }).filter((s) => s !== null);
}

describe('the swings of a fist', () => {
  it('are told as PyTorch told them: the same chances, the same swing at the same reading', () => {
    expect(golden.arms.length).toBe(10);
    expect(new Set(golden.told.flat())).toEqual(new Set([null, 'push', 'left', 'right', 'raise']));
    golden.arms.forEach((arm, k) => {
      const swings = createSwings();
      const past: HandPlace[] = [];
      arm.forEach(([t = 0, x, y, size, palm], i) => {
        if (x === undefined || y === undefined || size === undefined || palm === undefined) return;
        const place = { t, x, y, size, palm };
        past.push(place);
        const due = golden.chances[k]?.[i];
        const way = wayOf(past);
        expect(way === null).toBe(due === null);
        (way ? swingChances(way) : []).forEach((c, n) => {
          expect(c).toBeCloseTo(due?.[n] ?? Number.NaN, 9);
        });
        expect(swings.read(place, true)).toBe(golden.told[k]?.[i]);
      });
    });
  });

  // Below some 13 pictures a second a push is told only half the time (docs/HAND_SIGNS.md).
  it.each([15, 20, 30])('each is told once, by its direction, at %i pictures a second', (hz) => {
    // The picture is not mirrored: the person's right is its left.
    expect(swung(-5, 0, 1, hz)).toEqual(['right']);
    expect(swung(5, 0, 1, hz)).toEqual(['left']);
    expect(swung(0, -5, 1, hz)).toEqual(['raise']);
    expect(swung(0, 0, 1.8, hz)).toEqual(['push']);
  });

  it('a hand that stays, is let down or moves a little tells nothing', () => {
    expect([swung(0, 0), swung(0, 5), swung(0.8, 0), swung(0, 0, 1 / 1.8)]).toEqual([
      [],
      [],
      [],
      [],
    ]);
  });

  it('a hand that opens grows, but its palm does not: no push', () => {
    expect(swung(0, 0, 1.8, 25, { opens: true })).toEqual([]);
  });

  it('another hand than a fist tells nothing, and keeps no fist from the opposite way after it', () => {
    expect(swung(-5, 0, 1, 25, { fist: false })).toEqual([]);
    const swings = createSwings();
    const told = Array.from({ length: 50 }, (_, i) => {
      const t = i / 25;
      const way =
        Math.min(1, Math.max(0, (t - 0.5) / 0.3)) - Math.min(1, Math.max(0, (t - 1.3) / 0.3));
      return swings.read({ t, x: 0.6 - 0.5 * way, y: 0.5, size: 0.1, palm: 0.05 }, t > 1.1);
    });
    expect(told.filter((s) => s !== null)).toEqual(['left']);
  });

  it('after a reset nothing of what was before counts', () => {
    const swings = createSwings();
    const told = Array.from({ length: 50 }, (_, i) => {
      const t = i / 25;
      if (t === 1.08) swings.reset();
      const way = Math.min(1, Math.max(0, (t - 0.8) / 0.3));
      return swings.read({ t, x: 0.6 - 0.5 * way, y: 0.5, size: 0.1, palm: 0.05 }, t >= 1.08);
    });
    expect(told.filter((s) => s !== null)).toEqual([]);
  });

  it('an arm swung to one side comes home by the other, however late; past there it swings', () => {
    for (const hz of [12, 25]) {
      for (const held of [0.2, 1.2, 2]) {
        const home = 1.1 + held;
        expect(
          arm(
            [
              [0.8, 0.3, 5, 0, 1],
              [home, 0.35, -5, 0, 1],
            ],
            { hz },
          ),
        ).toEqual(['right']);
        expect(
          arm(
            [
              [0.8, 0.3, -5, 0, 1],
              [home, 0.35, 5, 0, 1],
            ],
            { hz },
          ),
        ).toEqual(['left']);
        expect(
          arm(
            [
              [0.8, 0.3, 5, 0, 1],
              [home, 0.4, -10, 0, 1],
            ],
            { hz },
          ),
        ).toEqual(['right', 'left']);
      }
    }
  });

  it('an arm that comes home a little past where it set out has not swung back', () => {
    for (const hz of [12, 15, 25, 30]) {
      for (const past of [0, 1, 2]) {
        for (const [lasting, right] of [
          [0.3, 1],
          [0.45, 1],
          [0.3, -1],
          [0.45, -1],
        ] as const) {
          const there = [0.8, 0.3, 6 * right, 0, 1] as const;
          const home = [2, lasting, -(6 + past) * right, 0, 1] as const;
          expect(arm([there, home], { hz })).toEqual([right > 0 ? 'right' : 'left']);
        }
      }
    }
  });

  it('an arm that comes home in two stages, resting half way, has not swung back', () => {
    for (const hz of [15, 25, 30]) {
      for (const right of [1, -1]) {
        for (const [first, rest] of [
          [4, 4],
          [5, 3],
        ] as const) {
          for (const last of [2.5, 3.1]) {
            const moves = [
              [0.8, 0.3, 8 * right, 0, 1],
              [1.6, 0.3, -first * right, 0, 1],
              [last, 0.25, -rest * right, 0, 1],
            ] as const;
            expect(arm(moves, { hz })).toEqual([right > 0 ? 'right' : 'left']);
          }
        }
      }
    }
  });

  it('home is where the arm first set out, whatever it did on the way', () => {
    for (const hz of [15, 25, 30]) {
      // Twice to the right with only half the way back between them, then home.
      expect(
        arm(
          [
            [0.8, 0.3, 6, 0, 1],
            [1.6, 0.4, -2.4, 0, 1],
            [2.6, 0.3, 6, 0, 1],
            [3.6, 0.4, -9.6, 0, 1],
          ],
          { hz, until: 5 },
        ),
      ).toEqual(['right', 'right']);
      // A jump out there.
      expect(
        arm(
          [
            [0.8, 0.3, 6, 0, 1],
            [2, 0.3, 0, 6, 1],
            [2.6, 0.5, 0, -6, 1],
            [3.6, 0.4, -6, 0, 1],
          ],
          { hz, until: 5 },
        ),
      ).toEqual(['right', 'raise']);
      // Misread out there for a moment: the caller says when it is another fist.
      expect(
        arm(
          [
            [0.8, 0.3, 6, 0, 1],
            [2.4, 0.4, -6, 0, 1],
          ],
          { hz, fist: (t) => t < 1.6 || t > 1.8 },
        ),
      ).toEqual(['right']);
      // Seen to be a fist only when it was well on its way.
      expect(
        arm(
          [
            [0.8, 0.35, 6, 0, 1],
            [2.2, 0.4, -6, 0, 1],
          ],
          { hz, fist: (t) => t > 0.95 },
        ).filter((s) => s === 'left'),
      ).toEqual([]);
    }
  });

  it('once home and at rest, or another fist, it swings the other way as freely as at first', () => {
    const there = [
      [0.8, 0.3, 11, 0, 1],
      [1.6, 0.4, -11, 0, 1],
    ] as const;
    expect(arm([...there, [3, 0.3, -5, 0, 1]], { until: 5 })).toEqual(['right', 'left']);
    const swings = createSwings();
    const told = Array.from({ length: 75 }, (_, i) => {
      const t = i / 25;
      const way =
        Math.min(1, Math.max(0, (t - 0.8) / 0.3)) - Math.min(1, Math.max(0, (t - 2) / 0.3));
      if (i === 40) swings.forget();
      return swings.read({ t, x: 0.6 - 0.6 * way, y: 0.5, size: 0.1, palm: 0.05 }, true);
    });
    expect(told.filter((s) => s !== null)).toEqual(['right', 'left']);
  });

  // `rest` is 0.6 s: the same swing is never told twice in less. Until the simulated arms held swings just
  // after one the same way, five 0.6 s apart could be told as one.
  it.each([15, 30])('swings in a quick rhythm count one by one, at %i pictures a second', (hz) => {
    const flick = (from: number) =>
      [
        [from, 0.2, 6, 0, 1],
        [from + 0.3, 0.25, -6, 0, 1],
      ] as const;
    const five = (gap: number) => [0, 1, 2, 3, 4].flatMap((k) => flick(0.8 + gap * k));
    expect(arm(five(0.7), { hz, until: 6 })).toEqual(Array(5).fill('right'));
    const quick = arm(five(0.6), { hz, until: 6 });
    expect(new Set(quick)).toEqual(new Set(['right']));
    expect(quick.length).toBeGreaterThanOrEqual(4);
  });

  it('one slanting move is one swing at most', () => {
    for (const hz of [15, 25, 30]) {
      for (const larger of [1.25, 1.4, 1.6, 1.8]) {
        for (const right of [-5, -4, -3, -2, 2, 3, 4, 5]) {
          for (const up of [-1, 0, 2]) {
            expect(arm([[0.8, 0.28, right, up, larger]], { hz }).length).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('an arm drawn up first throws all the same: only the same swing again has to wait', () => {
    expect(
      arm([
        [0.8, 0.3, 0, 5, 1],
        [1.2, 0.3, 0, 0, 1.9],
      ]),
    ).toEqual(['raise', 'push']);
  });

  it('the way an open hand made before it closed is no swing; one picture misread in one is', () => {
    const push = [[0.8, 0.3, 0, 0, 1.9]] as const;
    const right = [[0.8, 0.3, 5, 0, 1]] as const;
    // Closed earlier, the fist still makes a good part of the push itself: that one counts.
    for (const closed of [1.04, 1.06, 1.1]) {
      expect(arm(push, { fist: (t) => t >= closed })).toEqual([]);
      expect(arm(right, { fist: (t) => t >= closed })).toEqual([]);
    }
    expect(arm(push, { fist: (t) => Math.abs(t - 0.92) > 0.01 })).toEqual(['push']);
    expect(arm(right, { fist: (t) => Math.abs(t - 0.92) > 0.01 })).toEqual(['right']);
  });

  it('the place of a hand: the middle and the size of its palm, and its whole size', () => {
    // The palm's five joints on a cross round (0.3, 0.6), the others anywhere.
    const cross = { 0: [0, 0], 5: [0.05, 0], 9: [-0.05, 0], 13: [0, 0.1], 17: [0, -0.1] };
    const hand = Array.from({ length: 21 }, (_, i) => ({ x: 0.1 + i / 40, y: 0.9 - i / 50, z: 0 }));
    for (const [i, [dx = 0, dy = 0]] of Object.entries(cross)) {
      hand[Number(i)] = { x: 0.3 + dx, y: 0.6 + dy, z: 0 };
    }
    const place = placeOf(hand, 2, 1);
    expect(place?.x).toBeCloseTo(0.6, 9);
    expect(place?.y).toBeCloseTo(0.6, 9);
    expect(place?.palm).toBeCloseTo(Math.sqrt(0.04 / 5), 9);
    const flat = Array.from({ length: 21 }, (_, i) => ({ x: i < 11 ? 0.2 : 0.4, y: 0.5, z: 0 }));
    const at = placeOf(flat, 2, 3);
    expect([at?.t, at?.y]).toEqual([3, 0.5]);
    expect(at?.size).toBeCloseTo(0.4 * Math.sqrt((11 * 10) / 441), 9);
    expect(placeOf(flat.slice(1), 2, 3)).toBeNull();
    expect(
      placeOf(
        flat.map((p) => ({ ...p, x: Number.NaN })),
        2,
        3,
      ),
    ).toBeNull();
    expect(
      placeOf(
        flat.map((p) => ({ ...p, x: 0.3 })),
        2,
        3,
      ),
    ).toBeNull();
  });

  it('the model that ships beat the hand-written rule on simulated people it had never seen', () => {
    const { model: net, rule } = model.test;
    expect(net.told).toBeGreaterThan(rule.told + 0.1);
    expect(net.falseAMinuteOfOtherMoves).toBeLessThan(rule.falseAMinuteOfOtherMoves / 2);
  });
});
