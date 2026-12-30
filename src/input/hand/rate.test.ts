import { describe, expect, it } from 'vitest';
import { createRate, FAST_PATIENCE, nextDue, SLOW_PATIENCE, TIER_HZ } from './rate';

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

describe('nextDue: which camera pictures are read', () => {
  /** The times at which these pictures are sent, taken or passed over as they come. */
  const sent = (times: readonly number[], hz: number) => {
    let due = 0;
    return times.filter((now) => {
      const next = nextDue(now, due, hz);
      due = next ?? due;
      return next !== null;
    });
  };
  const camera = (n: number, fps = 30) => Array.from({ length: n }, (_, k) => (k * 1000) / fps);

  it('takes every picture of a camera as quick as the rate, however uneven they come', () => {
    const shaken = camera(300).map((t, k) => t + [0, 6, -5, 3, -6][k % 5]!);
    expect(sent(shaken, 30)).toHaveLength(300);
    // A slower camera too: nothing is waited for.
    expect(sent(camera(150, 15), 30)).toHaveLength(150);
  });

  it('at a lower rate takes two of three, or one of three', () => {
    expect(sent(camera(300), 20)).toHaveLength(200);
    // Half a slot of slack at the start: one more.
    expect(sent(camera(300), 10)).toHaveLength(101);
  });

  it('one that came late makes none of the next ones wait', () => {
    const late = camera(60).map((t, k) => (k === 20 ? t + 30 : t));
    expect(sent(late, 30)).toHaveLength(60);
  });

  it('no stretch of time holds more than the rate gives it, and two pictures', () => {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const hz of [10, 20, 30]) {
      let t = 0;
      // As quick as 1000 a second, with stops: worse than any camera.
      const times = Array.from({ length: 4000 }, () => (t += random() ** 4 * 60 + 1));
      const all = sent(times, hz);
      for (let i = 0; i < all.length; i += 7)
        for (let j = i; j < all.length; j += 5)
          expect(j - i + 1).toBeLessThanOrEqual(((all[j]! - all[i]!) * hz) / 1000 + 2 + 1e-6);
    }
  });
});
