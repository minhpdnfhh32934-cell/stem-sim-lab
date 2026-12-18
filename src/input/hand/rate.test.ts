import { describe, expect, it } from 'vitest';
import { createRate, FAST_PATIENCE, SLOW_PATIENCE, TIER_HZ } from './rate';

const slowFrames = (r: ReturnType<typeof createRate>, n: number) => {
  for (let i = 0; i < n; i++) r.record(1500 / r.hz() + 5);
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
    expect(r.hz()).toBe(30);
  });

  it('a frame a little over its slot does not lower the rate', () => {
    const r = createRate('high');
    for (let i = 0; i < 100; i++) r.record(45);
    expect(r.hz()).toBe(30);
  });

  it('climbs back step by step once frames are quick again, never over the tier', () => {
    const r = createRate('high');
    slowFrames(r, 2 * SLOW_PATIENCE);
    expect(r.hz()).toBe(10);
    for (let i = 0; i < FAST_PATIENCE; i++) r.record(45);
    expect(r.hz()).toBe(20);
    // Too slow for 30 a second: it stays.
    for (let i = 0; i < 3 * FAST_PATIENCE; i++) r.record(45);
    expect(r.hz()).toBe(20);
    // A little over its slot: still more readings than at 20 a second.
    for (let i = 0; i < 3 * FAST_PATIENCE; i++) r.record(40);
    expect(r.hz()).toBe(30);
    expect(r.slowed()).toBe(false);
    const low = createRate('low');
    for (let i = 0; i < 3 * FAST_PATIENCE; i++) low.record(5);
    expect(low.hz()).toBe(20);
  });

  it('climbs back although every fourth frame is late; a recording waits for a clean run', () => {
    for (const recording of [false, true]) {
      const r = createRate('high', recording);
      slowFrames(r, 2 * SLOW_PATIENCE);
      for (let i = 0; i < 3 * FAST_PATIENCE; i++) r.record(i % 4 === 3 ? 90 : 35);
      expect(r.hz()).toBe(recording ? 10 : 20);
    }
  });

  it('stays low while most frames are late', () => {
    const r = createRate('high');
    slowFrames(r, 2 * SLOW_PATIENCE);
    for (let i = 0; i < 20 * FAST_PATIENCE; i++) r.record(i % 5 < 2 ? 35 : 90);
    expect(r.hz()).toBe(10);
  });

  it('the recording page keeps its own rates', () => {
    const r = createRate('low', true);
    expect(r.hz()).toBe(10);
    r.setTier('high');
    slowFrames(r, SLOW_PATIENCE);
    expect(r.hz()).toBe(20);
    for (let i = 0; i < 3 * FAST_PATIENCE; i++) r.record(40);
    expect(r.hz()).toBe(20);
    for (let i = 0; i < FAST_PATIENCE; i++) r.record(33);
    expect(r.hz()).toBe(30);
  });

  it('ignores bad timings and restarts the ladder on a tier change', () => {
    const r = createRate('high');
    r.record(Number.NaN);
    r.record(-3);
    slowFrames(r, SLOW_PATIENCE);
    expect(r.slowed()).toBe(true);
    r.setTier('low');
    expect(r.hz()).toBe(TIER_HZ.low);
    expect(r.slowed()).toBe(false);
  });
});
