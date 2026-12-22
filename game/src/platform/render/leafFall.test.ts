import { describe, expect, it } from 'vitest';
import { type LeafPose, leafPose } from './leafFall';

// A kicked-in leaf as drawn (Phú 2026-12-01): standing, it is where it stood; down, it lies flat on
// the floor beyond the doorway on its side, the struck leaf on the other.

const SIZE = [1, 2.1, 0.08] as const; // the sliding door's leaf
const pose = (): LeafPose => ({ x: 0, y: 0, z: 0, tilt: 0, yaw: 0 });

describe('leafPose', () => {
  it('standing (u 0) it is the slid leaf, untouched', () => {
    expect(leafPose(0, 0.6, SIZE, 1, true, pose())).toEqual({
      x: 0.6,
      y: 0,
      z: 0,
      tilt: 0,
      yaw: 0,
    });
  });

  it('down (u 1) it lies flat on the floor on its side, its far edge a leaf-height beyond the wall', () => {
    for (const side of [1, -1] as const) {
      const p = leafPose(1, 0, SIZE, side, false, pose());
      expect(p.tilt).toBeCloseTo((side * Math.PI) / 2, 6);
      // The entity's centre is half a leaf up: flat, its centre half a thickness over the floor.
      expect(p.y).toBeCloseTo(-SIZE[1] / 2 + SIZE[2] / 2, 6);
      expect(Math.sign(p.z)).toBe(side);
      expect(Math.abs(p.z)).toBeGreaterThan(SIZE[1] / 2);
      expect(Math.abs(p.z)).toBeLessThan(SIZE[1] / 2 + 0.2);
    }
  });

  it('the struck leaf lies on the other: higher, pushed on, propped a little', () => {
    const under = leafPose(1, 0, SIZE, 1, false, pose());
    const struck = leafPose(1, 0, SIZE, 1, true, pose());
    expect(struck.y - under.y).toBeGreaterThan(SIZE[2] * 0.9);
    expect(struck.z).toBeGreaterThan(under.z);
    expect(Math.abs(struck.tilt)).toBeLessThan(Math.PI / 2);
  });

  it('falls faster and faster (a quarter of the time, a sixteenth of the way)', () => {
    const quarter = leafPose(0.25, 0, SIZE, 1, false, pose());
    expect(quarter.tilt).toBeCloseTo(Math.PI / 2 / 16, 6);
    const p = pose();
    let last = 0;
    for (let u = 0; u <= 1.0001; u += 0.1) {
      leafPose(u, 0, SIZE, 1, false, p);
      expect(p.tilt).toBeGreaterThanOrEqual(last);
      last = p.tilt;
    }
  });
});
