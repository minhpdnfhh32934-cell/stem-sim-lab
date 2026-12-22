import { describe, expect, it } from 'vitest';
import { resonanceModel as model } from './resonance';

// Forced oscillation: the closed form checked against its own differential equation numerically,
// the steady amplitude worked out by hand, the measured amplitude at the run's end, the peak.

const K = 0.25 * (2 * Math.PI * 2) ** 2; // f0 = 2 Hz for 0.25 kg
const INPUTS = {
  mass: 0.25,
  stiffness: K,
  dampingRatio: 0.05,
  driveFrequency: 2,
  driveAmplitude: 0.01,
  duration: 20,
};

function run(inputs: Record<string, number>, dt: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  for (let i = 0; i < 1e6 && !model.isComplete?.(state, inputs); i++) {
    model.step(state, dt, inputs);
    expect([...state].every(Number.isFinite)).toBe(true);
  }
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

describe('resonance', () => {
  it('solves x″ + 2ζω0x′ + ω0²x = ω0²·a·cos ωt from rest (checked by finite differences)', () => {
    const state = new Float64Array(model.variables.length);
    const inputs = { ...INPUTS, driveFrequency: 1.6 };
    const x = (t: number) => {
      model.init(inputs, state);
      if (t > 0) model.step(state, t, inputs);
      return state[1] ?? NaN;
    };
    const w0 = 2 * Math.PI * 2;
    const w = 2 * Math.PI * 1.6;
    const h = 1e-4;
    for (const t of [0.3, 1.1, 2.7]) {
      const x0 = x(t);
      const v = (x(t + h) - x(t - h)) / (2 * h);
      const acc = (x(t + h) - 2 * x0 + x(t - h)) / (h * h);
      const residual = acc + 2 * 0.05 * w0 * v + w0 * w0 * x0 - w0 * w0 * 0.01 * Math.cos(w * t);
      expect(Math.abs(residual)).toBeLessThan(1e-3); // vs terms of order ω0²·a ≈ 1.6 m/s²
    }
    expect(x(0)).toBeCloseTo(0, 12);
  });

  it('at resonance A = a/(2ζ): 1 cm drive, ζ = 0.05, gives 10 cm', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.steadyAmplitude).toBeCloseTo(0.1, 12);
    expect(p.naturalFrequency).toBeCloseTo(2, 12);
    expect(p.phaseLag).toBeCloseTo(90, 9);
    // Measured from the motion over the last period, once the free oscillation has died away.
    const end = run(INPUTS, 0.01);
    expect(end.amplitude).toBeCloseTo(0.1, 5);
    expect(end.amplitudeRatio).toBeCloseTo(10, 3);
  });

  it.each([
    [1, 0.01 / (1 - 0.25 + 0)], // below: A = a/√((1 − r²)² + (2ζr)²), r = 0.5
    [3, 0.01 / Math.hypot(1 - 2.25, 2 * 0.05 * 1.5)],
  ])('away from it, at %s Hz, the amplitude falls as the formula says', (f, expected) => {
    const r = f / 2;
    const exact = 0.01 / Math.hypot(1 - r * r, 2 * 0.05 * r);
    expect(model.predict?.({ ...INPUTS, driveFrequency: f }).steadyAmplitude).toBeCloseTo(
      exact,
      12,
    );
    expect(expected).toBeCloseTo(exact, f === 1 ? 3 : 12);
    expect(run({ ...INPUTS, driveFrequency: f }, 0.02).amplitude).toBeCloseTo(exact, 5);
  });

  it('peaks higher and sharper with lighter damping, at f0·√(1 − 2ζ²)', () => {
    const peak = (zeta: number) => model.predict?.({ ...INPUTS, dampingRatio: zeta }) ?? {};
    expect(peak(0.05).steadyAmplitude).toBeGreaterThan(peak(0.2).steadyAmplitude ?? Infinity);
    expect(peak(0.2).peakFrequency).toBeCloseTo(2 * Math.sqrt(1 - 0.08), 12);
  });

  it('a scale whose 0 is 3 mm off reads A + 3 mm: 0.103 m at resonance (the motion is not changed)', () => {
    // At f0, ζ = 0.05: A = a/(2ζ) = 0.01/0.1 = 0.1 m. The scale's 0 is z = 0.003 m above the rest
    // position; the largest |x − z| over a period is A + |z| = 0.103 m (x reaches −A, |−A − z|),
    // and the ratio the student works out is 0.103/0.01 = 10.3 instead of 10. The theory stays 0.1.
    const right = run(INPUTS, 0.02);
    const off = run({ ...INPUTS, scaleZero: 0.003 }, 0.02);
    expect(off.amplitude).toBeCloseTo(0.103, 4);
    expect(off.amplitudeRatio).toBeCloseTo(10.3, 2);
    expect(off.steadyAmplitude).toBeCloseTo(0.1, 12);
    expect(off.displacement).toBeCloseTo(right.displacement ?? NaN, 12);
    // Below it, the sign does not matter: |−z| is read the same.
    expect(run({ ...INPUTS, scaleZero: -0.003 }, 0.02).amplitude).toBeCloseTo(0.103, 4);
    // Far from resonance too (f = 1 Hz, r = 0.5, ζ = 0.2: A/a = 1/√(0.75² + 0.2²) = 1.288, A = 12.9 mm):
    // the reading is A + 4 mm.
    const far = { ...INPUTS, driveFrequency: 1, dampingRatio: 0.2 };
    const A = model.predict?.(far).steadyAmplitude ?? NaN;
    expect(run({ ...far, scaleZero: 0.004 }, 0.02).amplitude).toBeCloseTo(A + 0.004, 4);
  });

  it('a lead not in the output (0) or in the SYNC socket (−1) gives the motor nothing: the mass stays at rest', () => {
    // No drive: a_eff = 0, so x(t) = 0 for ever, the spring's top does not move, A = 0 and A/a = 0.
    // The theory is the fed apparatus's: A = 0.1 m, A/a = 10, so the run reads 0 against 0.1.
    for (const lead of [0, -1]) {
      const r = run({ ...INPUTS, driveLead: lead }, 0.02);
      expect(r.displacement).toBe(0);
      expect(r.driver).toBe(0);
      expect(r.amplitude).toBe(0);
      expect(r.amplitudeRatio).toBe(0);
      expect(r.steadyAmplitude).toBeCloseTo(0.1, 12);
    }
    expect(model.predict?.({ ...INPUTS, driveLead: 0 }).steadyAmplitude).toBeCloseTo(0.1, 12);
    // In (1) is as absent.
    expect(run({ ...INPUTS, driveLead: 1 }, 0.02).amplitude).toBeCloseTo(
      run(INPUTS, 0.02).amplitude ?? NaN,
      12,
    );
  });

  it('refuses a lead value or a scale zero it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, driveLead: 2 }, state)).toThrow(/driveLead/);
    expect(() => model.init({ ...INPUTS, scaleZero: 0.5 }, state)).toThrow(/scaleZero/);
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, dampingRatio: 1 }, state)).toThrow(/dampingRatio/);
    expect(() => model.init({ ...INPUTS, driveFrequency: 0 }, state)).toThrow(/driveFrequency/);
  });
});
