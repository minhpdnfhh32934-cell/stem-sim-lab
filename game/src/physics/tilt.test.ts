import { describe, expect, it } from 'vitest';
import type { Quat, Vec3 } from '../core/math';
import { tiltedBox, type Tilting } from './tilt';

const DEG = Math.PI / 180;
// The inclined plane's board: hinged at x = 0.9, the raised side towards −x (axis −z).
const RAMP: Tilting = {
  at: [0.9, 0.011, 0],
  axis: [0, 0, -1],
  boxes: [{ center: [0, 0.02, 0], size: [1.8, 0.018, 0.15] }],
};

describe('tiltedBox', () => {
  it('leaves a box where it is at 0°', () => {
    const at: Vec3 = [9, 9, 9];
    const by: Quat = [9, 9, 9, 9];
    tiltedBox(RAMP, RAMP.boxes[0]!, 0, at, by);
    expect(at[0]).toBeCloseTo(0, 9);
    expect(at[1]).toBeCloseTo(0.02, 9);
    expect(at[2]).toBeCloseTo(0, 9);
    expect([by[2], by[3]]).toEqual([expect.closeTo(0, 9), 1]);
  });

  it('carries the board’s centre round the hinge line: its far end rises by L·sin θ', () => {
    for (const deg of [10, 30, 45]) {
      const at: Vec3 = [0, 0, 0];
      const by: Quat = [0, 0, 0, 1];
      tiltedBox(RAMP, RAMP.boxes[0]!, deg, at, by);
      const t = deg * DEG;
      // 0.9 m from the hinge along the board (centre), 0.009 m above its underside line.
      expect(at[0]).toBeCloseTo(0.9 - 0.9 * Math.cos(t) + 0.009 * Math.sin(t), 6);
      expect(at[1]).toBeCloseTo(0.011 + 0.9 * Math.sin(t) + 0.009 * Math.cos(t), 6);
      expect(at[2]).toBe(0);
      // About −z by θ: z component −sin(θ/2).
      expect(by[2]).toBeCloseTo(-Math.sin(t / 2), 9);
      expect(by[3]).toBeCloseTo(Math.cos(t / 2), 9);
    }
  });
});
