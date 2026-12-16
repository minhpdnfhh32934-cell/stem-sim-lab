import { describe, expect, it } from 'vitest';
import { createReachBox, palmLength, type ReachBox, toCanvas } from './mapping';
import { makePoseFrame, makeSyntheticHand } from './testing';
import { HAND, POSE, type PoseFrame } from './types';

/** A person whose shoulders are `wide` apart around (cx, cy). */
const person = (wide: number, cx = 0.5, cy = 0.5, visibility = 1) =>
  makePoseFrame({
    [POSE.LEFT_SHOULDER]: { x: cx + wide / 2, y: cy, z: 0, visibility },
    [POSE.RIGHT_SHOULDER]: { x: cx - wide / 2, y: cy, z: 0, visibility },
  });

const IDLE = { holds: false, palm: 0, sensitivity: 1 };
/** The box of reach at the first sight of somebody. */
const boxOf = (pose: PoseFrame, aspect = 4 / 3, by: Partial<typeof IDLE> = {}) =>
  createReachBox().update(pose, 0, aspect, { ...IDLE, ...by });
const UNKNOWN = createReachBox().update(null, 0, 4 / 3, IDLE);

describe('createReachBox', () => {
  it('is around the shoulders of a person far away, as wide as a comfortable reach', () => {
    const box = boxOf(person(0.25, 0.45, 0.5));
    expect(box.cx).toBeCloseTo(0.45, 10);
    expect(box.cy).toBeCloseTo(0.5, 10);
    expect(box.w).toBeCloseTo(0.4, 10);
    // Equal moves across and up look equal on a stage 1.6 times as wide as high.
    expect(box.w * 640 * 10).toBeCloseTo(box.h * 480 * 16, 6);
  });

  it('always lies where a whole hand can be seen, wherever the shoulders are', () => {
    for (const aspect of [4 / 3, 16 / 9])
      for (const wide of [0.1, 0.3, 0.52, 0.9])
        for (const cx of [0.1, 0.5, 0.9])
          // At a laptop the shoulders are at the bottom of the picture, or below it.
          for (const cy of [0.2, 0.6, 0.94, 1.2])
            for (const sensitivity of [0.5, 1, 2]) {
              const box = boxOf(person(wide, cx, cy), aspect, { sensitivity });
              expect(box.cx - box.w / 2).toBeGreaterThanOrEqual(0.12 - 1e-9);
              expect(box.cx + box.w / 2).toBeLessThanOrEqual(0.88 + 1e-9);
              expect(box.cy - box.h / 2).toBeGreaterThanOrEqual(0.2 - 1e-9);
              expect(box.cy + box.h / 2).toBeLessThanOrEqual(0.82 + 1e-9);
            }
  });

  it('has a middle of its own until the shoulders are seen, then keeps theirs', () => {
    expect(UNKNOWN).toMatchObject({ cx: 0.5, cy: 0.5, w: 0.6 });
    expect(UNKNOWN.h).toBeCloseTo(0.5, 10);
    const reach = createReachBox();
    reach.update(null, 0, 4 / 3, IDLE);
    const seen = reach.update(person(0.3, 0.4), 0.1, 4 / 3, IDLE);
    expect(seen.cx).toBeCloseTo(0.4, 10);
    expect(reach.update(null, 0.2, 4 / 3, IDLE)).toEqual(seen);
  });

  it('does not believe shoulders that are missing, hidden, at one place or no number', () => {
    const missing = makePoseFrame();
    missing.image.length = POSE.RIGHT_SHOULDER;
    for (const pose of [
      person(0),
      person(0.3, 0.4, 0.5, 0.2),
      person(0.3, 0.4, Number.NaN),
      person(Number.NaN, 0.4),
      missing,
    ]) {
      expect(boxOf(pose)).toEqual(UNKNOWN);
      const reach = createReachBox();
      const seen = reach.update(person(0.3, 0.45), 0, 4 / 3, IDLE);
      expect(reach.update(pose, 0.1, 4 / 3, IDLE)).toEqual(seen);
    }
  });

  it('nor shoulders that a raised hand drew together', () => {
    expect(boxOf(person(0.25, 0.4), 4 / 3, { palm: 0.19 })).toEqual(UNKNOWN);
    expect(boxOf(person(0.4, 0.4), 4 / 3, { palm: 0.19 }).w).toBeCloseTo(0.64, 10);
    // Nor when the hand is missed for a moment.
    const reach = createReachBox();
    reach.update(null, 0, 4 / 3, { ...IDLE, palm: 0.19 });
    expect(reach.update(person(0.25, 0.4), 0.1, 4 / 3, IDLE)).toEqual(UNKNOWN);
    // Once it has been out of the picture for a while, the shoulders are read right.
    for (let t = 1; t < 30; t++) reach.update(person(0.25, 0.4), t, 4 / 3, IDLE);
    expect(reach.update(person(0.25, 0.4), 30, 4 / 3, IDLE).cx).toBeCloseTo(0.4, 2);
    // A person far away has narrow shoulders and a small palm.
    expect(boxOf(person(0.2, 0.4), 4 / 3, { palm: 0.1 }).w).toBeCloseTo(0.32, 10);
    const hand = makeSyntheticHand();
    const at = (x: number, y: number) => ({ x, y, z: 0 });
    hand.image[HAND.WRIST] = at(0.5, 0.5);
    hand.image[HAND.MIDDLE_MCP] = at(0.53, 0.5 - 0.04 * 2);
    expect(palmLength(hand, 2)).toBeCloseTo(0.05, 10);
  });

  it('glides on, however long the shoulders were not believed', () => {
    const reach = createReachBox();
    const read = (t: number, cx: number, palm: number) =>
      reach.update(person(0.3, cx), t, 4 / 3, { ...IDLE, palm }).cx;
    const before = read(0, 0.4, 0);
    for (let t = 0.04; t < 5; t += 0.04) expect(read(t, 0.6, 0.2)).toBe(before);
    const after = read(5.04, 0.6, 0.18);
    expect(after).toBeGreaterThan(before);
    expect(after - before).toBeLessThan(0.01);
  });

  it('is smaller when more sensitive, but not while a hand holds', () => {
    expect(boxOf(person(0.3), 1, { sensitivity: 2 }).w).toBeCloseTo(boxOf(person(0.3), 1).w / 2, 9);
    const reach = createReachBox();
    const before = reach.update(person(0.3, 0.4), 0, 4 / 3, IDLE);
    const more = { ...IDLE, sensitivity: 2 };
    expect(reach.update(null, 0.1, 4 / 3, { ...more, holds: true })).toEqual(before);
    const after = reach.update(null, 0.2, 4 / 3, more);
    expect(after.w).toBeCloseTo(before.w / 2, 10);
    expect(after.cx).toBeCloseTo(0.4, 10);
  });

  it('does not shake with the shoulders, follows the body, and waits while a hand holds', () => {
    const reach = createReachBox();
    let t = 0;
    const read = (cx: number, holds = false) =>
      reach.update(person(0.3, cx), (t += 0.04), 4 / 3, { ...IDLE, holds }).cx;
    const shaky = Array.from({ length: 80 }, (_, i) => read(i % 8 < 4 ? 0.49 : 0.51)).slice(40);
    // 0.02 when each reading moves the box.
    expect(Math.max(...shaky) - Math.min(...shaky)).toBeLessThan(0.004);
    const before = read(0.5);
    for (let i = 0; i < 100; i++) expect(read(0.6, true)).toBe(before);
    // No jump at the release either.
    expect(Math.abs(read(0.6) - before)).toBeLessThan(0.005);
    for (let i = 0; i < 300; i++) read(0.6);
    expect(read(0.6)).toBeCloseTo(0.6, 2);
  });
});

describe('toCanvas', () => {
  const box: ReachBox = { cx: 0.5, cy: 0.5, w: 0.6, h: 0.6 };
  it('maps the box to the whole stage, mirrored', () => {
    expect(toCanvas({ x: 0.2, y: 0.2 }, box)).toEqual({ x: 1, y: 0 });
    expect(toCanvas({ x: 0.5, y: 0.5 }, box)).toEqual({ x: 0.5, y: 0.5 });
    const corner = toCanvas({ x: 0.8, y: 0.8 }, box);
    expect(corner.x).toBeCloseTo(0, 10);
    expect(corner.y).toBeCloseTo(1, 10);
  });

  it('stays on the stage outside the box', () => {
    expect(toCanvas({ x: -1, y: -1 }, box)).toEqual({ x: 1, y: 0 });
    expect(toCanvas({ x: 2, y: 2 }, box)).toEqual({ x: 0, y: 1 });
  });
});
