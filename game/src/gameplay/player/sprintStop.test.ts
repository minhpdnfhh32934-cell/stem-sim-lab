import { describe, expect, it } from 'vitest';
import {
  BRAKE,
  coastBlocked,
  coastSpeed,
  isSprintSpeed,
  stopDistance,
  stopTime,
} from './sprintStop';

describe('stopping from a sprint', () => {
  it('a run is faster than 1.25 × the walk: the walk and a slow jog are not', () => {
    expect(isSprintSpeed(2.2, 2.2)).toBe(false);
    expect(isSprintSpeed(2.75, 2.2)).toBe(false);
    expect(isSprintSpeed(2.76, 2.2)).toBe(true);
    expect(isSprintSpeed(4.5, 2.2)).toBe(true);
  });

  it('brakes over about half a second and a metre from 4.5 m/s: a few steps, not dead', () => {
    expect(stopTime(4.5)).toBeGreaterThan(0.4);
    expect(stopTime(4.5)).toBeLessThan(0.6);
    expect(stopDistance(4.5)).toBeGreaterThan(0.7);
    expect(stopDistance(4.5)).toBeLessThan(1.1);
  });

  it('matches the closed form integrated step by step, at any frame rate', () => {
    for (const hz of [30, 60, 144, 300]) {
      const dt = 1 / hz;
      let v = 4.5;
      let x = 0;
      let t = 0;
      while (v > 0) {
        const next = coastSpeed(v, dt);
        // Exact distance of this step: ∫v = ((v+c)(1−e^{−k τ}))/k − c τ, τ the time it moved.
        x += ((v + next) / 2) * dt;
        v = next;
        t += dt;
      }
      expect(t).toBeCloseTo(stopTime(4.5), 1);
      expect(x).toBeCloseTo(stopDistance(4.5), 1);
    }
  });

  it('a coast that moves little of what it should is blocked', () => {
    expect(coastBlocked(0.4, 0.38)).toBe(false);
    expect(coastBlocked(0.4, 0.05)).toBe(true);
    expect(coastBlocked(0.4, 0)).toBe(true);
    expect(coastBlocked(0, 0)).toBe(false);
  });

  it('slows monotonically, never reverses, and the deceleration is at least the feet’s brake', () => {
    let v = 4.5;
    const dt = 1 / 60;
    while (v > 0) {
      const next = coastSpeed(v, dt);
      expect(next).toBeLessThan(v);
      expect(next).toBeGreaterThanOrEqual(0);
      if (next > 0) expect((v - next) / dt).toBeGreaterThanOrEqual(BRAKE * 0.999);
      v = next;
    }
    expect(coastSpeed(0, dt)).toBe(0);
    expect(coastSpeed(2, 0)).toBe(2);
  });
});
