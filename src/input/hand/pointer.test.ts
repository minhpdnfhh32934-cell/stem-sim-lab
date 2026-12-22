import { describe, expect, it } from 'vitest';
import { GRACE, type ReachBox } from './mapping';
import { createHandPointer } from './pointer';
import { makeFistHand, makeOpenHand, makePinchedHand, makeSyntheticHand } from './testing';
import type { HandFrame } from './types';

const BOX: ReachBox = { cx: 0.5, cy: 0.5, w: 0.6, h: 0.6 };

/** `hand` moved so that the middle of its palm is at (x, y) of the picture. */
const placed = (hand: HandFrame, x: number, y = 0.5): HandFrame => {
  const palm = [0, 5, 9, 13, 17].map((i) => hand.image[i] ?? { x: 0, y: 0, z: 0 });
  const dx = x - palm.reduce((sum, p) => sum + p.x, 0) / 5;
  const dy = y - palm.reduce((sum, p) => sum + p.y, 0) / 5;
  return { ...hand, image: hand.image.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
};
const open = (x: number, y?: number) => placed(makeOpenHand(), x, y);
const pinched = (x: number, y?: number) => placed(makePinchedHand(), x, y);
const fist = (x: number, y?: number) => placed(makeFistHand(), x, y);

describe('createHandPointer', () => {
  it('points with the palm, mirrored, and holds with a pinch or a fist', () => {
    for (const [closed, pose] of [
      [pinched(0.2, 0.2), 'pinch'],
      [fist(0.2, 0.2), 'grab'],
    ] as const) {
      const hp = createHandPointer();
      const first = hp.update(open(0.2, 0.2), BOX, 0, true);
      expect(first.pointer?.x).toBeCloseTo(1, 10);
      expect(first.pointer?.y).toBeCloseTo(0, 10);
      expect(first).toMatchObject({ pose: 'open', pointer: { pressed: false } });
      const second = hp.update(closed, BOX, 0.1, true);
      expect(second).toMatchObject({ pose, pointer: { pressed: true } });
      hp.update(open(0.2, 0.2), BOX, 0.2, true);
      const last = hp.update(open(0.2, 0.2), BOX, 0.45, true);
      expect(last).toMatchObject({ pose: 'open', pointer: { pressed: false } });
    }
  });

  it('stays where it is while the fingers close: what it points at is what it takes', () => {
    const hp = createHandPointer();
    const at = hp.update(open(0.4, 0.45), BOX, 0).pointer;
    for (const [i, hand] of [pinched(0.4, 0.45), fist(0.4, 0.45), open(0.4, 0.45)].entries()) {
      const now = hp.update(hand, BOX, (i + 1) / 30, true, 0.03).pointer;
      expect(now?.x).toBeCloseTo(at?.x ?? 9, 9);
      expect(now?.y).toBeCloseTo(at?.y ?? 9, 9);
    }
  });

  it('follows a quick reach closely', () => {
    const hp = createHandPointer();
    let last = 0;
    // 0.3 picture widths (half the stage) in half a second, 25 readings a second.
    for (let i = 0; i <= 12; i++)
      last = hp.update(open(0.65 - 0.3 * (i / 12)), BOX, i * 0.04).pointer?.x ?? 0;
    // At this speed 0.04 of the stage is 40 ms.
    expect(last).toBeGreaterThan(0.75 - 0.04);
  });

  it('makes up for the age of the picture on the move, not at rest, and stays on the stage', () => {
    const reach = (age: number) => {
      const hp = createHandPointer();
      const at = (c: number, t: number) =>
        hp.update(open(0.8 - 0.6 * c), BOX, t, true, age).pointer?.x ?? 0;
      for (let t = 0; t < 1; t += 0.03) at(0.2, t);
      let x = 0;
      // The stage in 1 s.
      for (let t = 0; t < 0.5; t += 0.03) x = at(0.2 + t, 1 + t);
      for (let t = 0; t < 1; t += 0.03) at(0.99, 2 + t);
      return { x, rest: at(0.99, 3.1) };
    };
    const old = reach(0);
    expect(reach(0.04).x - old.x).toBeCloseTo(0.04, 2);
    // Never by more than 60 ms.
    expect(reach(0.5).x - old.x).toBeCloseTo(0.06, 2);
    expect(reach(0.04).rest).toBeCloseTo(0.99, 3);
  });

  it('does not come back from the edge while the hand goes on outward, nor outside the box', () => {
    const hp = createHandPointer();
    const x = (at: number, i: number) =>
      hp.update(open(at), BOX, i / 30, true, 0.03).pointer?.x ?? 0;
    const out = [0.29, 0.25, 0.21, 0.17, 0.13, 0.13, 0.13].map(x);
    expect(out).toEqual([...out].sort((a, b) => a - b));
    [0.09, 0.09, 0.12, 0.15, 0.18].forEach((at, i) => {
      expect(x(at, 7 + i)).toBe(1);
    });
    expect(x(0.3, 12)).toBeLessThan(1);
  });

  it('goes on holding while the hand is missed for a moment, then lets go', () => {
    const hp = createHandPointer();
    hp.update(fist(0.4), BOX, 0);
    const held = hp.update(fist(0.4), BOX, 0.033);
    expect(held.pointer?.pressed).toBe(true);
    // Marked: a hand that is not seen may keep its hold, never start one.
    for (let t = 0.066; t <= GRACE; t += 0.033)
      expect(hp.update(null, BOX, t)).toEqual({ ...held, kept: true });
    expect(hp.update(fist(0.42), BOX, 0.36).pointer?.pressed).toBe(true);
    hp.update(null, BOX, 0.4);
    expect(hp.update(null, BOX, 0.36 + GRACE + 0.01)).toEqual({ pointer: null, pose: 'none' });
  });

  it('a hand that comes back far away, or after a while, holds nothing and starts afresh', () => {
    const hp = createHandPointer();
    hp.update(fist(0.6), BOX, 0);
    hp.update(null, BOX, 0.1);
    const back = hp.update(fist(0.3), BOX, 0.2, false);
    const far = back.pointer;
    expect(far?.pressed).toBe(false);
    // Told as a first reading: it may be the other hand.
    expect(back.first).toBe(true);
    // Without the filter's lag from the old place.
    expect(far?.x).toBeCloseTo(0.5 + 0.2 / 0.6, 9);
    // It lets go for a frame even if it could take hold at once.
    for (const [x, t] of [
      [0.3, 0.2],
      [0.6, 0.45],
    ] as const) {
      const again = createHandPointer();
      again.update(fist(0.6), BOX, 0);
      again.update(null, BOX, 0.1);
      expect(again.update(fist(x), BOX, t).pointer?.pressed).toBe(false);
      expect(again.update(fist(x), BOX, t + 0.04).pointer?.pressed).toBe(true);
    }
    const late = createHandPointer();
    late.update(fist(0.6), BOX, 0);
    late.update(null, BOX, 0.5);
    expect(late.update(fist(0.6), BOX, 0.6, false).pointer?.pressed).toBe(false);
  });

  it('after a reset the next hand inherits neither the hold nor the place', () => {
    const hp = createHandPointer();
    expect(hp.update(fist(0.6), BOX, 0).first).toBe(true);
    expect(hp.update(fist(0.6), BOX, 0.04).first).toBeUndefined();
    hp.reset();
    expect(hp.update(null, BOX, 0.08)).toEqual({ pointer: null, pose: 'none' });
    const next = hp.update(fist(0.6), BOX, 0.12, false);
    expect(next.pointer?.pressed).toBe(false);
    expect(next.first).toBe(true);
  });

  it('gives no pointer for a palm that cannot be read and recovers afterwards (Codex review)', () => {
    const hp = createHandPointer();
    const hand = makeSyntheticHand();
    const bad = { ...hand, image: hand.image.map((p) => ({ ...p, x: Number.NaN })) };
    expect(hp.update(bad, BOX, 0.1).pointer).toBeNull();
    const good = hp.update(hand, BOX, 0.2).pointer;
    expect(good && Number.isFinite(good.x) && Number.isFinite(good.y)).toBe(true);
  });
});
