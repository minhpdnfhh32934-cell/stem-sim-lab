import { describe, expect, it } from 'vitest';
import { createReachBox, type ReachBox, toCanvas } from './mapping';
import { makePoseFrame, makeSyntheticHand } from './testing';
import { HAND, type HandFrame, POSE, type PoseFrame } from './types';

/** A person whose shoulders are `wide` apart around (cx, cy). */
const person = (wide: number, cx = 0.5, cy = 0.5, visibility = 1) =>
  makePoseFrame({
    [POSE.LEFT_SHOULDER]: { x: cx + wide / 2, y: cy, z: 0, visibility },
    [POSE.RIGHT_SHOULDER]: { x: cx - wide / 2, y: cy, z: 0, visibility },
  });

/** A hand at `x`, its palm so long (picture widths) and level. */
const handOf = (palm: number, x = 0.5): HandFrame => {
  const hand = makeSyntheticHand();
  hand.image[HAND.WRIST] = { x: x - palm, y: 0.5, z: 0 };
  hand.image[HAND.MIDDLE_MCP] = { x, y: 0.5, z: 0 };
  return hand;
};

/** An open hand far from the camera. */
const IDLE = { holds: false, palm: 0.05, sensitivity: 1 };
/** The box of the only hand, with a palm so long (0: no hand). */
const oneHand = () => {
  const reach = createReachBox();
  return {
    update: (pose: PoseFrame | null, t: number, aspect: number, by: typeof IDLE): ReachBox =>
      reach.update(pose, t, aspect, {
        hands: [by.palm > 0 ? handOf(by.palm) : null, null],
        holds: [by.holds, false],
        sensitivity: by.sensitivity,
      })[0],
  };
};
/** The box of reach at the first sight of somebody. */
const boxOf = (pose: PoseFrame, aspect = 4 / 3, by: Partial<typeof IDLE> = {}) =>
  oneHand().update(pose, 0, aspect, { ...IDLE, ...by });
const UNKNOWN = oneHand().update(null, 0, 4 / 3, IDLE);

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
    const reach = oneHand();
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
      const reach = oneHand();
      const seen = reach.update(person(0.3, 0.45), 0, 4 / 3, IDLE);
      expect(reach.update(pose, 0.1, 4 / 3, IDLE)).toEqual(seen);
    }
  });

  it('nor shoulders that a raised hand drew together', () => {
    expect(boxOf(person(0.25, 0.4), 4 / 3, { palm: 0.19 })).toEqual(UNKNOWN);
    expect(boxOf(person(0.4, 0.4), 4 / 3, { palm: 0.19 }).w).toBeCloseTo(0.64, 10);
    // Nor when the hand is missed for a moment.
    const reach = oneHand();
    reach.update(null, 0, 4 / 3, { ...IDLE, palm: 0.19 });
    expect(reach.update(person(0.3, 0.4), 0.1, 4 / 3, { ...IDLE, palm: 0 })).toEqual(UNKNOWN);
    // A person far away has narrow shoulders and a small palm.
    expect(boxOf(person(0.2, 0.4), 4 / 3, { palm: 0.1 }).w).toBeCloseTo(0.32, 10);
    // On a wide picture an upright palm is shorter in picture widths than in picture heights.
    const upright = handOf(0);
    upright.image[HAND.WRIST] = { x: 0.5, y: 0.88, z: 0 };
    const by = { hands: [upright, null], holds: [false, false], sensitivity: 1 } as const;
    expect(createReachBox().update(person(0.35, 0.4), 0, 2, by)[0].cx).toBeCloseTo(0.4, 10);
    expect(createReachBox().update(person(0.34, 0.4), 0, 2, by)[0].cx).toBe(0.5);
  });

  it('with no hand for a while believes shoulders that move, not ones that suddenly draw together', () => {
    const reach = createReachBox();
    const read = (t: number, wide: number, cx: number, palm: number | null) =>
      reach.update(person(wide, cx), t, 4 / 3, {
        hands: [palm === null ? null : handOf(palm), null],
        holds: [false, false],
        sensitivity: 1,
      })[0];
    const near = read(0, 0.4, 0.45, 0.2);
    expect(near.cx).toBeCloseTo(0.45, 9);
    // A hand that is not found, though still there.
    for (let t = 1; t < 30; t += 0.04) expect(read(t, 0.15, 0.7, null)).toEqual(near);
    // The person leans back, and to the side.
    for (let t = 30; t < 60; t += 0.04) read(t, 0.4 - (t - 30) / 200, 0.55, null);
    const back = read(60, 0.25, 0.55, null);
    expect(back.cx).toBeCloseTo(0.55, 2);
    expect(back.w).toBeLessThan(0.45);
    // A small palm: they are far away.
    for (let t = 61; t < 90; t += 0.04) read(t, 0.15, 0.5, 0.06);
    expect(read(90, 0.15, 0.5, 0.06).w).toBeCloseTo(0.3, 2);
  });

  it('glides on, however long the shoulders were not believed', () => {
    const reach = oneHand();
    const read = (t: number, cx: number, palm: number) =>
      reach.update(person(0.3, cx), t, 4 / 3, { ...IDLE, palm }).cx;
    const before = read(0, 0.4, 0.1);
    for (let t = 0.04; t < 5; t += 0.04) expect(read(t, 0.6, 0.2)).toBe(before);
    const after = read(5.04, 0.6, 0.16);
    expect(after).toBeGreaterThan(before);
    expect(after - before).toBeLessThan(0.01);
  });

  it('is smaller when more sensitive, but not while a hand holds', () => {
    expect(boxOf(person(0.3), 1, { sensitivity: 2 }).w).toBeCloseTo(boxOf(person(0.3), 1).w / 2, 9);
    const reach = oneHand();
    const before = reach.update(person(0.3, 0.4), 0, 4 / 3, IDLE);
    const more = { ...IDLE, sensitivity: 2 };
    expect(reach.update(null, 0.1, 4 / 3, { ...more, holds: true })).toEqual(before);
    const after = reach.update(null, 0.2, 4 / 3, more);
    expect(after.w).toBeCloseTo(before.w / 2, 10);
    expect(after.cx).toBeCloseTo(0.4, 10);
  });

  it('does not shake with the shoulders, follows the body, and waits while a hand holds', () => {
    const reach = oneHand();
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

describe('with two hands', () => {
  const reaching = () => {
    const reach = createReachBox();
    let t = 0;
    return (
      a: number | null,
      b: number | null,
      holds: readonly [boolean, boolean] = [false, false],
    ) =>
      reach.update(person(0.3), (t += 0.04), 4 / 3, {
        hands: [a === null ? null : handOf(0.1, a), b === null ? null : handOf(0.1, b)],
        holds,
        sensitivity: 1,
      });
  };
  const ONE = boxOf(person(0.3));
  /** The boxes once both hands have been in view for two seconds. */
  const settled = (read: ReturnType<typeof reaching>, a: number, b: number) => {
    for (let i = 0; i < 50; i++) read(a, b);
    return read(a, b);
  };

  it('each has a box on its own side, whichever pointer it has', () => {
    for (const [a, b, side] of [
      [0.3, 0.7, 1],
      [0.7, 0.3, -1],
    ] as const) {
      const read = reaching();
      const [p, q] = settled(read, a, b);
      // Pointing at the same place, the hands are this far apart in the picture.
      expect(side * (q.cx - p.cx)).toBeCloseTo(0.2, 3);
      for (const box of [p, q]) {
        expect(box.w).toBeGreaterThan(0.4);
        expect(box.cx - box.w / 2).toBeGreaterThanOrEqual(0.12 - 1e-9);
        expect(box.cx + box.w / 2).toBeLessThanOrEqual(0.88 + 1e-9);
      }
      // They keep their sides when they cross.
      expect(read(b, a)[0].cx).toBeCloseTo(p.cx, 4);
    }
  });

  it('both glide there, but never under a hand that holds', () => {
    const read = reaching();
    let at = read(0.4, null)[0].cx;
    expect(at).toBe(ONE.cx);
    for (let i = 0; i < 50; i++) {
      const { cx } = read(0.4, 0.7)[0];
      expect(at - cx).toBeGreaterThanOrEqual(0);
      expect(at - cx).toBeLessThan(0.03);
      at = cx;
    }
    expect(ONE.cx - at).toBeCloseTo(0.1, 3);

    const holding = reaching();
    holding(0.4, null);
    for (let i = 0; i < 50; i++) expect(holding(0.4, 0.7, [true, false])[0]).toEqual(ONE);
  });

  it('a hand missed for a moment changes nothing; one that stays alone gets the whole box back', () => {
    const read = reaching();
    const [p, q] = settled(read, 0.3, 0.7);
    for (let i = 0; i < 20; i++) expect(read(0.3, null)[0].cx).toBeCloseTo(p.cx, 4);
    // It comes back to its own place at once.
    expect(read(0.3, 0.7)[1].cx).toBeCloseTo(q.cx, 4);
    for (let i = 0; i < 80; i++) read(0.3, null);
    expect(read(0.3, null)[0].cx).toBeCloseTo(ONE.cx, 3);
  });

  it('a second hand seen for an instant now and then moves nothing', () => {
    for (const [seen, every] of [
      [4, 40],
      [1, 10],
      [1, 3],
      [3, 8],
    ] as const) {
      const read = reaching();
      for (let i = 0; i < 200; i++) {
        expect(read(0.4, i % every < seen ? 0.7 : null)[0]).toEqual(ONE);
      }
    }
  });

  it('hands that stay the other way round get the other boxes, but not while one holds', () => {
    const read = reaching();
    // The second hand comes up beyond the first one, then both go to their own sides.
    const [p, q] = settled(read, 0.7, 0.66);
    expect(p.cx).toBeGreaterThan(q.cx);
    for (let i = 0; i < 50; i++) expect(read(0.35, 0.66, [true, false])[0]).toEqual(p);
    for (let i = 0; i < 20; i++) expect(read(0.35, 0.66)[0].cx).toBeCloseTo(p.cx, 3);
    const [a, b] = settled(read, 0.35, 0.66);
    expect(b.cx - a.cx).toBeCloseTo(0.2, 2);
  });

  it('nor when they are lost in between: only what is seen without a break counts', () => {
    const read = reaching();
    const [p] = settled(read, 0.3, 0.7);
    for (let round = 0; round < 4; round++) {
      for (let i = 0; i < 15; i++) expect(read(0.7, 0.3)[0].cx).toBeCloseTo(p.cx, 3);
      for (let i = 0; i < 15; i++) read(0.7, null);
    }
    // A stall of the tracker is no observation either.
    const reach = createReachBox();
    const at = (t: number, a: number, b: number) =>
      reach.update(person(0.3), t, 4 / 3, {
        hands: [handOf(0.1, a), handOf(0.1, b)],
        holds: [false, false],
        sensitivity: 1,
      })[0].cx;
    let t = 0;
    while (t < 2) at((t += 0.04), 0.3, 0.7);
    const before = at((t += 0.04), 0.3, 0.7);
    for (const after of [1.1, 1.14, 1.18]) expect(at(t + after, 0.7, 0.3)).toBeCloseTo(before, 3);
  });

  it('a hand missed for a moment as its box glides does not jump', () => {
    for (const missed of [8, 9, 11]) {
      const read = reaching();
      let at = read(0.4, 0.7)[0].cx;
      for (let i = 1; i < 60; i++) {
        const { cx } = read(i === missed ? null : 0.4, 0.7)[0];
        expect(Math.abs(cx - at)).toBeLessThan(0.03);
        at = cx;
      }
    }
  });

  it('the box of a free hand follows the body while the other hand holds', () => {
    const reach = createReachBox();
    const read = (t: number, cx: number, holds: boolean) =>
      reach.update(person(0.25, cx), t, 4 / 3, {
        hands: [handOf(0.1, 0.3), handOf(0.1, 0.7)],
        holds: [holds, false],
        sensitivity: 1,
      });
    let t = 0;
    while (t < 2) read((t += 0.04), 0.5, false);
    const [p, q] = read((t += 0.04), 0.5, true);
    while (t < 12) expect(read((t += 0.04), 0.54, true)[0]).toEqual(p);
    const [held, free] = read((t += 0.04), 0.54, true);
    expect(free.cx - q.cx).toBeCloseTo(0.04, 2);
    // Let go, it glides after the body.
    expect(read((t += 0.04), 0.54, false)[0].cx - held.cx).toBeLessThan(0.01);
    while (t < 24) read((t += 0.04), 0.54, false);
    expect(read(t + 0.04, 0.54, false)[0].cx - p.cx).toBeCloseTo(0.04, 2);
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
