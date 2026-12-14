import { describe, expect, it } from 'vitest';
import { createRate, SLOW_PATIENCE, TIER_HZ } from './rate';

const slowFrames = (r: ReturnType<typeof createRate>, n: number) => {
  for (let i = 0; i < n; i++) r.record(1000 / r.hz() + 5);
};

describe('createRate', () => {
  it('starts at the tier rate, not slowed', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      const r = createRate(tier);
      expect(r.hz()).toBe(TIER_HZ[tier]);
      expect(r.slowed()).toBe(false);
    }
  });

  it('drops one step only after the patience runs out, and says so', () => {
    const r = createRate('high');
    slowFrames(r, SLOW_PATIENCE - 1);
    expect(r.hz()).toBe(30);
    slowFrames(r, 1);
    expect(r.hz()).toBe(20);
    expect(r.slowed()).toBe(true);
    slowFrames(r, SLOW_PATIENCE);
    expect(r.hz()).toBe(10);
    slowFrames(r, SLOW_PATIENCE * 3);
    expect(r.hz()).toBe(10);
  });

  it('a frame on time resets the count', () => {
    const r = createRate('medium');
    slowFrames(r, SLOW_PATIENCE - 1);
    r.record(1);
    slowFrames(r, SLOW_PATIENCE - 1);
    expect(r.hz()).toBe(20);
  });

  it('ignores bad timings and restarts the ladder on a tier change', () => {
    const r = createRate('high');
    r.record(Number.NaN);
    r.record(-3);
    slowFrames(r, SLOW_PATIENCE);
    expect(r.slowed()).toBe(true);
    r.setTier('low');
    expect(r.hz()).toBe(10);
    expect(r.slowed()).toBe(false);
  });
});
