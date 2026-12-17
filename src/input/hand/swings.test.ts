import { describe, expect, it } from 'vitest';
import model from '@data/hand_swing_model.json';
import golden from '../../../tests/fixtures/gestures/hand-swings-golden.json';
import { createSwings, type HandPlace, placeOf, swingChances } from './swings';

/** A palm that moves by `dx`, `dy` hand sizes and grows by `grow` in 0.3 s, from 0.8 s on; then still. */
function swung(dx: number, dy: number, grow = 1, hz = 25) {
  const read = createSwings();
  return Array.from({ length: Math.round(1.8 * hz) }, (_, i) => {
    const t = i / hz;
    const u = Math.min(1, Math.max(0, (t - 0.8) / 0.3));
    const part = u * u * (3 - 2 * u);
    const size = 0.1 * grow ** part;
    return read({ t, x: 0.6 + dx * 0.1 * part, y: 0.5 + dy * 0.1 * part, size });
  }).filter((s) => s !== null);
}

describe('the swings of a fist', () => {
  it('are told as PyTorch told them: the same chances, the same swing at the same reading', () => {
    expect(golden.arms.length).toBe(10);
    expect(new Set(golden.told.flat())).toEqual(new Set([null, 'push', 'left', 'right', 'raise']));
    golden.arms.forEach((arm, k) => {
      const read = createSwings();
      const past: HandPlace[] = [];
      arm.forEach(([t = 0, x, y, size], i) => {
        const place =
          x === undefined || y === undefined || size === undefined ? null : { t, x, y, size };
        if (place) past.push(place);
        const due = golden.chances[k]?.[i];
        const chances = place && swingChances(past);
        expect(chances === null).toBe(due === null);
        chances?.forEach((c, n) => {
          expect(c).toBeCloseTo(due?.[n] ?? Number.NaN, 9);
        });
        expect(read(place)).toBe(golden.told[k]?.[i]);
      });
    });
  });

  // A quick push at 12 pictures a second is told seldom: one sure reading is not enough.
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

  it('an arm swung to one side may come home by the other', () => {
    const read = createSwings();
    const told = Array.from({ length: 60 }, (_, i) => {
      const t = i / 25;
      const way =
        Math.min(1, Math.max(0, (t - 0.8) / 0.3)) - Math.min(1, Math.max(0, (t - 1.3) / 0.35));
      return read({ t, x: 0.6 - 0.5 * way, y: 0.5, size: 0.1 });
    });
    expect(told.filter((s) => s !== null)).toEqual(['right']);
  });

  it('the place of a hand: its palm and its size, in heights of the picture', () => {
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
