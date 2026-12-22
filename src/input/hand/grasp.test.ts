import { describe, expect, it } from 'vitest';
import { closureOf, createGrasp } from './grasp';
import { makeFistHand, makeOpenHand, makePinchedHand, makePointingHand } from './testing';
import { HAND, type Point3 } from './types';

/** An open hand whose thumb and index tips are `apart` palm lengths from each other. */
const pinching = (apart: number, behind = 0): Point3[] => {
  const world = makeOpenHand().world.map((p) => ({ ...p }));
  const tip = world[HAND.INDEX_TIP] ?? { x: 0, y: 0, z: 0 };
  // The palm of the synthetic hand is 0.1 m long.
  world[HAND.THUMB_TIP] = { x: tip.x + 0.1 * apart, y: tip.y, z: tip.z + 0.1 * behind };
  return world;
};

describe('closureOf', () => {
  it('is 0 for an open or pointing hand, over 1 for a pinch and for a fist', () => {
    expect(closureOf(makeOpenHand().world)).toBeLessThan(0.3);
    expect(closureOf(makePointingHand().world)).toBeLessThan(0.3);
    expect(closureOf(makePinchedHand().world)).toBeGreaterThan(1.25);
    expect(closureOf(makeFistHand().world)).toBeGreaterThan(1.25);
  });

  it('takes a pinch that reads loose, or with one tip behind the other', () => {
    // MediaPipe reads fingertips that touch up to about a third of a palm apart.
    expect(closureOf(pinching(0.33))).toBeGreaterThan(1);
    expect(closureOf(pinching(0.2, 0.5))).toBeGreaterThan(1);
    expect(closureOf(pinching(0.6))).toBeLessThan(0.6);
  });

  it('is enough when the hand closes as around a cup: half a pinch and half a fist', () => {
    const [open, fist] = [pinching(0.55), makeFistHand().world];
    // The fingers halfway to a fist, the thumb halfway to the index finger.
    const world = open.map((p, i) => {
      const q = fist[i] ?? p;
      const k = i > HAND.THUMB_TIP ? 0.45 : 0;
      return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k };
    });
    const tip = world[HAND.INDEX_TIP] ?? { x: 0, y: 0, z: 0 };
    world[HAND.THUMB_TIP] = { x: tip.x + 0.055, y: tip.y, z: tip.z };
    expect(closureOf(world)).toBeGreaterThan(1);
  });

  it('is no fist while the index finger is straight, so that a pinch can open', () => {
    const curled = makeFistHand().world;
    const open = makePointingHand().world;
    const world = curled.map((p, i) =>
      i >= HAND.INDEX_MCP && i <= HAND.INDEX_TIP ? (open[i] ?? p) : p,
    );
    expect(closureOf(world)).toBeLessThan(0.6);
  });

  it('is 0 for joints that cannot be read', () => {
    expect(closureOf([])).toBe(0);
    expect(closureOf(makeFistHand().world.map((p) => ({ ...p, x: Number.NaN })))).toBe(0);
  });
});

describe('createGrasp', () => {
  const run = (closures: number[], hz = 30) => {
    const grasp = createGrasp();
    return closures.map((c, i) => grasp.update(c, i / hz));
  };

  it('takes hold at once of a firm close, after two readings of a light one', () => {
    expect(run([0, 1.4])).toEqual([false, true]);
    expect(run([0, 1.1, 1.1])).toEqual([false, false, true]);
    expect(run([0, 1.1, 0.8, 1.1])).toEqual([false, false, false, false]);
  });

  it('keeps hold through a few open readings, then lets go', () => {
    expect(run([1.5, 0.2, 0.2, 1.1, 0.7, 0.2, 0.2])).toEqual(Array.from({ length: 7 }, () => true));
    const opening = run([1.5, ...Array.from({ length: 10 }, () => 0)]);
    expect(opening.indexOf(false) / 30).toBeCloseTo(0.25, 1);
    // As long in time when the hand is read less often.
    expect(run([1.5, 0, 0, 0, 0], 9)).toEqual([true, true, true, false, false]);
  });

  it('after a fist a loosely open hand lets go, after a light pinch it has to open more', () => {
    const loose = Array.from({ length: 8 }, () => 0.8);
    expect(run([3, ...loose]).at(-1)).toBe(false);
    expect(run([1.3, ...loose]).at(-1)).toBe(true);
  });

  it('starts no hold that it may not, and starts it as soon as it may', () => {
    const grasp = createGrasp();
    expect(grasp.update(1.5, 0, false)).toBe(false);
    expect(grasp.update(1.1, 0.03, false)).toBe(false);
    expect(grasp.update(1.1, 0.06)).toBe(true);
    expect(grasp.update(1.1, 0.09, false)).toBe(true);
    grasp.reset();
    expect(grasp.update(1.1, 0.12)).toBe(false);
  });
});
