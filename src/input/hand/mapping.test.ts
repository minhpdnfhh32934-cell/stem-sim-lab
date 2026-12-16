import { describe, expect, it } from 'vitest';
import { boxFromShoulders, createReachBox, type ReachBox, toCanvas } from './mapping';
import { makePoseFrame } from './testing';
import { POSE } from './types';

/** A person whose shoulders are `wide` apart around (cx, cy). */
const person = (wide: number, cx = 0.5, cy = 0.5, visibility = 1) =>
  makePoseFrame({
    [POSE.LEFT_SHOULDER]: { x: cx + wide / 2, y: cy, z: 0, visibility },
    [POSE.RIGHT_SHOULDER]: { x: cx - wide / 2, y: cy, z: 0, visibility },
  });

describe('boxFromShoulders', () => {
  it('is around the shoulders of a person far away, as wide as a comfortable reach', () => {
    const box = boxFromShoulders(person(0.25, 0.45, 0.5), 4 / 3);
    expect(box?.cx).toBeCloseTo(0.45, 10);
    expect(box?.cy).toBeCloseTo(0.5, 10);
    expect(box?.w).toBeCloseTo(0.4, 10);
    // Equal moves across and up look equal on a stage 1.6 times as wide as high.
    expect((box?.w ?? 0) * 640 * 10).toBeCloseTo((box?.h ?? 0) * 480 * 16, 6);
  });

  it('always lies where a whole hand can be seen, wherever the shoulders are', () => {
    for (const aspect of [4 / 3, 16 / 9])
      for (const wide of [0.1, 0.3, 0.52, 0.9])
        for (const cx of [0.1, 0.5, 0.9])
          // At a laptop the shoulders are at the bottom of the picture, or below it.
          for (const cy of [0.2, 0.6, 0.94, 1.2])
            for (const sensitivity of [0.5, 1, 2]) {
              const box = boxFromShoulders(person(wide, cx, cy), aspect, sensitivity);
              if (!box) throw new Error('no box');
              expect(box.cx - box.w / 2).toBeGreaterThanOrEqual(0.12 - 1e-9);
              expect(box.cx + box.w / 2).toBeLessThanOrEqual(0.88 + 1e-9);
              expect(box.cy - box.h / 2).toBeGreaterThanOrEqual(0.2 - 1e-9);
              expect(box.cy + box.h / 2).toBeLessThanOrEqual(0.82 + 1e-9);
            }
  });

  it('is smaller when more sensitive', () => {
    const w = (sensitivity: number) => boxFromShoulders(person(0.3), 1, sensitivity)?.w ?? 0;
    expect(w(2)).toBeCloseTo(w(1) / 2, 10);
  });

  it('is null when the shoulders are missing, hidden or at one place', () => {
    expect(boxFromShoulders(person(0), 1)).toBeNull();
    expect(boxFromShoulders(person(0.3, 0.5, 0.5, 0.2), 1)).toBeNull();
    const missing = makePoseFrame();
    missing.image.length = POSE.RIGHT_SHOULDER;
    expect(boxFromShoulders(missing, 1)).toBeNull();
  });
});

describe('createReachBox', () => {
  it('has a middle of its own until the shoulders are seen, then keeps theirs', () => {
    const reach = createReachBox();
    const own = reach.update(null, 0, 4 / 3, false);
    expect(own).toMatchObject({ cx: 0.5, cy: 0.5, w: 0.6 });
    expect(own.h).toBeCloseTo(0.5, 10);
    const seen = reach.update(person(0.3, 0.4), 0.1, 4 / 3, false);
    expect(seen.cx).toBeCloseTo(0.4, 10);
    expect(reach.update(null, 0.2, 4 / 3, false)).toEqual(seen);
  });

  it('does not shake with the shoulders, follows the body, and waits while a hand holds', () => {
    const reach = createReachBox();
    let t = 0;
    const read = (cx: number, holds = false) =>
      reach.update(person(0.3, cx), (t += 0.04), 4 / 3, holds).cx;
    const shaky = Array.from({ length: 80 }, (_, i) => read(i % 8 < 4 ? 0.49 : 0.51)).slice(40);
    // 0.02 when each reading moves the box.
    expect(Math.max(...shaky) - Math.min(...shaky)).toBeLessThan(0.004);
    const before = read(0.5);
    for (let i = 0; i < 100; i++) expect(read(0.6, true)).toBeCloseTo(before, 6);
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
