import { describe, expect, it } from 'vitest';
import { meanSpacing, orbPairs } from './neighbors';
import { MARK_POINTS, ORB_MARK, orbMark } from './orbMarkShape';
import { orbPoints } from './points';

describe('orb mark', () => {
  it('is the same every time', () => {
    expect(orbMark()).toEqual(orbMark());
    expect(ORB_MARK).toEqual(orbMark());
  });

  it('draws every point and one segment per neighbour pair', () => {
    expect(ORB_MARK.dots).toHaveLength(MARK_POINTS);
    const pairs = orbPairs(orbPoints(MARK_POINTS, 1), 3, 2 * meanSpacing(MARK_POINTS), Infinity);
    expect(pairs.length).toBeGreaterThan(0);
    expect(ORB_MARK.lines.match(/M/g)).toHaveLength(pairs.length / 2);
    expect(ORB_MARK.lines.match(/L/g)).toHaveLength(pairs.length / 2);
  });

  it('stays inside the 0–100 box, dots included', () => {
    const numbers = ORB_MARK.lines.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    expect(numbers.length).toBeGreaterThan(0);
    for (const v of numbers) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of numbers) expect(v).toBeLessThanOrEqual(100);
    for (const { x, y, r } of ORB_MARK.dots) {
      expect(r).toBeGreaterThan(0);
      expect(Math.min(x - r, y - r)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + r, y + r)).toBeLessThanOrEqual(100);
    }
  });

  it('draws nearer dots bigger (perspective)', () => {
    const radii = ORB_MARK.dots.map((d) => d.r);
    expect(Math.max(...radii)).toBeGreaterThan(Math.min(...radii));
  });
});
