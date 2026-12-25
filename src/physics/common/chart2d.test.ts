import { describe, expect, it } from 'vitest';
import { angleNameAt, niceStep, twoFrames } from './chart2d';

describe('chart2d', () => {
  it('niceStep picks 1, 2 or 5 × 10ⁿ at or above x', () => {
    expect([0.7, 1, 1.3, 3, 7, 0.0042, 2600].map(niceStep)).toEqual([1, 1, 2, 5, 10, 0.005, 5000]);
    expect(niceStep(0)).toBe(1);
  });
  it('twoFrames fills the width without overlap', () => {
    const [a, b] = twoFrames(1000, 600);
    expect(a.x + a.w).toBeLessThan(b.x);
    expect(b.x + b.w).toBeLessThanOrEqual(1000);
    expect(a.h).toBe(b.h);
    // Under two rows of chips: lower, the same foot.
    const [c] = twoFrames(1000, 600, 110);
    expect([c.y, c.y + c.h]).toEqual([110, a.y + a.h]);
  });
  it('the name of an angle stands outside its arc, farther out in a narrow angle', () => {
    expect(angleNameAt(90, 45, 28, 120)).toBe(42);
    const narrow = angleNameAt(20, 10, 28, 120) ?? NaN;
    // 12 px from both sides of the angle.
    expect(narrow * Math.sin(Math.PI / 18)).toBeCloseTo(12, 12);
    expect(angleNameAt(5, 2.5, 28, 120)).toBeNull();
    expect(angleNameAt(0, 0, 28, 120)).toBeNull();
  });
});
