import { describe, expect, it } from 'vitest';
import type { Quat, Vec3 } from '../../core/math';
import { levelled, headingOf, tiltOf } from '../interaction/hold';
import { footprintGap, heightGap, isNear, NEAR_HEIGHT_M, NEAR_M } from './nearby';

// Owner's feedback (2026-12-04): the pieces "by" an apparatus are within NEAR_M (1.5 m) of its box.

const AT: Vec3 = [10, 0.95, -4];
const LEVEL: Quat = [0, 0, 0, 1];
/** An air track 1.8 m long, 0.1 m deep. */
const TRACK: Vec3 = [1.8, 0.12, 0.1];
const yaw = (rad: number): Quat => [0, Math.sin(rad / 2), 0, Math.cos(rad / 2)];

describe('a piece by an apparatus', () => {
  it('is measured from the apparatus’s box across the floor, not from its centre', () => {
    expect(NEAR_M).toBe(1.5);
    // Over it, beside it, past its end.
    expect(footprintGap(AT, LEVEL, TRACK, [10.5, 0.95, -4])).toBe(0);
    expect(footprintGap(AT, LEVEL, TRACK, [10, 0.95, -3.45])).toBeCloseTo(0.5, 9);
    expect(footprintGap(AT, LEVEL, TRACK, [12.4, 0, -4])).toBeCloseTo(1.5, 9);
    // 2.3 m from the centre along it, 1.4 m past its end: by it.
    expect(isNear(AT, LEVEL, TRACK, [12.3, 0, -4])).toBe(true);
    expect(isNear(AT, LEVEL, TRACK, [12.5, 0, -4])).toBe(false);
  });

  it('follows the apparatus’s heading', () => {
    // Turned a quarter: its length runs along z.
    const q = yaw(Math.PI / 2);
    expect(footprintGap(AT, q, TRACK, [10, 0.95, -5.4])).toBeCloseTo(0.5, 6);
    expect(footprintGap(AT, q, TRACK, [11.4, 0.95, -4])).toBeCloseTo(1.35, 6);
  });

  it('is on the same floor: from the floor to above the bench, not a storey away', () => {
    expect(isNear(AT, LEVEL, TRACK, [10, 0, -3.5])).toBe(true); // on the floor by the bench
    expect(isNear(AT, LEVEL, TRACK, [10, AT[1] + NEAR_HEIGHT_M + 0.1, -4])).toBe(false);
  });

  it('measures the height from a tall apparatus’s box, not its centre (owner’s screenshot 2026-12-07)', () => {
    // The 3.3 m free-fall tower stands on the floor, its centre 1.65 m up; a timer (10 cm high) on
    // the floor at its foot, either side, has its centre 1.6 m below the tower's — and is by it.
    const TOWER: Vec3 = [0.12, 3.3, 0.12];
    const MID: Vec3 = [24.8, 1.65, -11.3];
    for (const dx of [-0.35, 0.35]) {
      expect(heightGap(MID, TOWER, [24.8 + dx, 0.0499, -11.3])).toBe(0);
      expect(isNear(MID, LEVEL, TOWER, [24.8 + dx, 0.0499, -11.3]), `${dx}`).toBe(true);
    }
    // A storey above its top, or far below its foot: not on its floor.
    expect(heightGap(MID, TOWER, [24.8, 3.3 + 2, -11.3])).toBeCloseTo(2, 9);
    expect(isNear(MID, LEVEL, TOWER, [24.8, 3.3 + NEAR_HEIGHT_M + 0.1, -11.3])).toBe(false);
    expect(isNear(MID, LEVEL, TOWER, [24.8, -NEAR_HEIGHT_M - 0.1, -11.3])).toBe(false);
  });
});

describe('a piece held level (levelled)', () => {
  it('keeps its heading and loses its tip and roll', () => {
    // yaw(0.6)·rotX(90°): on its side, turned 0.6 rad.
    const s = Math.SQRT1_2;
    const tipped: Quat = [
      s * Math.cos(0.3),
      s * Math.sin(0.3),
      -s * Math.sin(0.3),
      s * Math.cos(0.3),
    ];
    expect(tiltOf(tipped)).toBeCloseTo(Math.PI / 2, 6);
    const out = levelled(tipped, [0, 0, 0, 1]);
    expect(tiltOf(out)).toBeCloseTo(0, 9);
    expect(headingOf(out)).toBeCloseTo(0.6, 9);
    expect(headingOf(levelled(yaw(-2.5), [0, 0, 0, 1]))).toBeCloseTo(-2.5, 9);
  });
});
