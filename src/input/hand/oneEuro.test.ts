import { describe, expect, it } from 'vitest';
import { createOneEuro } from './oneEuro';

describe('createOneEuro', () => {
  it('returns the first sample unchanged', () => {
    const f = createOneEuro();
    expect(f.filter(0.42, 1.0)).toBe(0.42);
  });

  it('matches the 1€ formula on one step (minCutoff 1 Hz, beta 0, Te = 0.1 s)', () => {
    const f = createOneEuro();
    f.filter(0, 0);
    // alpha = 1 / (1 + tau / Te), tau = 1 / (2π · 1 Hz)
    const alpha = 1 / (1 + 1 / (2 * Math.PI) / 0.1);
    expect(f.filter(1, 0.1)).toBeCloseTo(alpha, 12);
  });

  it('passes a constant signal through unchanged', () => {
    const f = createOneEuro({ minCutoff: 1, beta: 0.5, dCutoff: 1 });
    for (let i = 0; i < 20; i++) {
      expect(f.filter(3.5, i * 0.02)).toBeCloseTo(3.5, 12);
    }
  });

  it('lags less on a ramp with a larger beta', () => {
    const lowBeta = createOneEuro({ minCutoff: 1, beta: 0, dCutoff: 1 });
    const highBeta = createOneEuro({ minCutoff: 1, beta: 5, dCutoff: 1 });

    let yLow = 0;
    let yHigh = 0;
    let target = 0;
    const dt = 1 / 60;

    for (let i = 0; i < 60; i++) {
      const t = i * dt;
      target = 2 * t;
      yLow = lowBeta.filter(target, t);
      yHigh = highBeta.filter(target, t);
    }

    const errLow = Math.abs(target - yLow);
    const errHigh = Math.abs(target - yHigh);
    expect(errHigh).toBeLessThan(errLow);
  });

  it('ignores samples whose time is not after the previous one', () => {
    const f = createOneEuro({ minCutoff: 1, beta: 0, dCutoff: 1 });
    expect(f.filter(0, 1.0)).toBe(0);
    const y1 = f.filter(10, 1.1);
    expect(y1).toBeGreaterThan(0);

    // Same timestamp and earlier timestamp must return last output unchanged.
    expect(f.filter(99, 1.1)).toBe(y1);
    expect(f.filter(-50, 0.5)).toBe(y1);

    // Subsequent strictly increasing timestamp continues from y1 at t = 1.1.
    const y2 = f.filter(10, 1.2);
    expect(y2).toBeGreaterThan(y1);
    expect(y2).toBeLessThan(10);
  });

  it('resets internal state so the next sample passes through unchanged', () => {
    const f = createOneEuro();
    f.filter(0, 0);
    const filtered = f.filter(10, 0.1);
    expect(filtered).toBeLessThan(10);

    f.reset();
    expect(f.filter(10, 0.05)).toBe(10);
  });

  it('estimates speed from the raw samples, not the filtered value (Codex review)', () => {
    const o = { minCutoff: 1, beta: 2, dCutoff: 1 };
    const f = createOneEuro(o);
    const a = (fc: number, te: number) => 1 / (1 + 1 / (2 * Math.PI * fc) / te);
    // Reference 1€ steps by hand: speed = (x_i - x_{i-1}) / Te on raw samples.
    let xHat = 0;
    let dxHat = 0;
    let xPrev = 0;
    f.filter(0, 0);
    for (const [x, t] of [
      [1, 0.1],
      [1, 0.2],
    ] as const) {
      const dx = (x - xPrev) / 0.1;
      xPrev = x;
      dxHat += a(o.dCutoff, 0.1) * (dx - dxHat);
      xHat += a(o.minCutoff + o.beta * Math.abs(dxHat), 0.1) * (x - xHat);
      expect(f.filter(x, t)).toBeCloseTo(xHat, 12);
    }
  });

  it('skips a non-finite sample instead of keeping NaN for good', () => {
    const f = createOneEuro();
    expect(f.filter(1, 0)).toBe(1);
    expect(f.filter(Number.NaN, 0.1)).toBe(1);
    expect(Number.isFinite(f.filter(2, 0.2))).toBe(true);
    expect(Number.isNaN(createOneEuro().filter(Number.NaN, 0))).toBe(true);
  });
});
