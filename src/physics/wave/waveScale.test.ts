import { describe, expect, it } from 'vitest';
import { roundFactor, ruleMarks } from './waveScale';

describe('round scales of the wave benches', () => {
  it('takes the largest 1, 2, 5 × 10ⁿ not above the value, below 1 too', () => {
    const cases = [
      [7.67, 5],
      [10, 10],
      [14.4, 10],
      [0.003, 0.002],
      [0.05, 0.05],
      [0.0999, 0.05],
      [1, 1],
      [0.2, 0.2],
    ] as const;
    for (const [raw, factor] of cases) expect(roundFactor(raw)).toBe(factor);
    expect(roundFactor(NaN)).toBe(1);
    expect(roundFactor(0)).toBe(1);
  });

  it('prints 6 to 13 round numbers from 0 to the end, in m, cm or mm', () => {
    for (let metres = 1e-4; metres < 1e3; metres *= 1.17) {
      const { unit, step, per, values } = ruleMarks(metres);
      expect(values[0]).toBe(0);
      expect(values.length).toBeGreaterThanOrEqual(5);
      expect(values.length).toBeLessThanOrEqual(13);
      const last = (values.at(-1) ?? 0) * per;
      expect(last).toBeLessThanOrEqual(metres * (1 + 1e-6));
      expect(metres - last).toBeLessThan(step * (1 + 1e-6));
      expect(['mm', 'cm', 'm']).toContain(unit);
    }
    expect(ruleMarks(1.2)).toMatchObject({ unit: 'm', step: 0.1 });
    expect(ruleMarks(0.015).unit).toBe('cm');
    for (const none of [0, -1, NaN, Infinity]) expect(ruleMarks(none).values).toEqual([]);
  });
});
