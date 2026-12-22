import { describe, expect, it } from 'vitest';
import { standingWaveModel as model } from './standingWave';

// Standing waves: f_n = n·v/(2L), v = √(T/μ) worked out by hand, the sweep ending at f_n with the
// largest swing, the line against n, the refusals.

const INPUTS = {
  hangingMass: 0.1,
  loops: 2,
  stringLength: 1,
  linearDensity: 0.001,
  gravity: 9.81,
  driveAmplitude: 0.0004,
  dampingRatio: 0.02,
  sweepTime: 4,
  holdTime: 1,
};

function run(inputs: Record<string, number>, dt: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  for (let i = 0; i < 1e6 && !model.isComplete?.(state, inputs); i++) model.step(state, dt, inputs);
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

describe('standing wave on a string', () => {
  it('stands with two loops at 2·v/(2L): v = √(0.981 N / 1 g/m) = 31.32 m/s, f2 = 31.32 Hz', () => {
    const v = Math.sqrt((0.1 * 9.81) / 0.001);
    expect(v).toBeCloseTo(31.3209, 4);
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.waveSpeed).toBeCloseTo(v, 12);
    expect(p.resonantFrequency).toBeCloseTo(v, 12); // n = 2, L = 1 m
    expect(p.wavelength).toBe(1);
  });

  it('ends its sweep at f_n, the swing at its largest: a/(2ζ) = 1 cm', () => {
    const end = run(INPUTS, 0.01);
    expect(end.frequency).toBeCloseTo(end.resonantFrequency ?? NaN, 12);
    expect(end.amplitude).toBeCloseTo(0.0004 / 0.04, 12);
    expect(end.waveSpeed).toBeCloseTo(Math.sqrt(981), 9);
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    expect(state[2]).toBeLessThan(0.002); // at 60 % of f_n, small
  });

  it('puts f_n on a line through the origin against n: slope v/(2L)', () => {
    const f = (n: number) => model.predict?.({ ...INPUTS, loops: n }).resonantFrequency ?? NaN;
    expect(f(4) / f(1)).toBeCloseTo(4, 12);
    expect(f(3) - f(2)).toBeCloseTo(model.predict?.(INPUTS).frequencyPerLoop ?? NaN, 12);
    // Four times the mass doubles v, and every f_n with it.
    const heavy = model.predict?.({ ...INPUTS, hangingMass: 0.4 }).resonantFrequency ?? NaN;
    expect(heavy / f(2)).toBeCloseTo(2, 12);
  });

  describe('wrong setups (Phase N8d)', () => {
    const v1 = Math.sqrt(981); // 0.1 kg: √(0.981 N / 1 g/m) = 31.3209 m/s

    it('a pulley 0.2 m above the spindle: the string is √(1 + 0.04) = 1.0198 m long, f2 = v/L′', () => {
      // L′ = √(1² + 0.2²) = √1.04 = 1.019804 m; f2 = 2·v/(2L′) = 31.3209/1.019804 = 30.7127 Hz;
      // λ = 2L′/2 = 1.019804 m.
      const p = model.predict?.({ ...INPUTS, pulleyHeight: 0.2 }) ?? {};
      expect(p.resonantFrequency).toBeCloseTo(30.7127, 3);
      expect(p.wavelength).toBeCloseTo(1.019804, 6);
      expect(p.waveSpeed).toBeCloseTo(v1, 9); // the tension is the same
      const end = run({ ...INPUTS, pulleyHeight: 0.2 }, 0.01);
      expect(end.resonantFrequency).toBeCloseTo(30.7127, 3);
      expect(end.waveSpeed).toBeCloseTo(v1, 9);
      // 15 mm high (the clip's start): √1.000225 = 1.0001125, a change of 0.011 % only.
      expect(model.predict?.({ ...INPUTS, pulleyHeight: 0.015 }).wavelength).toBeCloseTo(
        1.0001125,
        6,
      );
    });

    it('the hanger resting on the bench (pulley turned back): T = 0, v = 0, no resonance to find', () => {
      // T = 0 → v = √(0/μ) = 0 and f_n = n·0/(2L) = 0; the slack string only follows the
      // spindle's 0.4 mm; λ = 2L/n = 1 m is still the string's length.
      const end = run({ ...INPUTS, hangerFree: 0 }, 0.01);
      expect(end.resonantFrequency).toBe(0);
      expect(end.waveSpeed).toBe(0);
      expect(end.frequency).toBe(0);
      expect(end.amplitude).toBeCloseTo(0.0004, 12);
      expect(end.wavelength).toBe(1);
    });

    it('a loose generator clamp: the end is a spring (500 N/m), the string 7.848 mm longer at 400 g', () => {
      // T = 0.4 kg × 9.81 = 3.924 N; end correction T/k = 3.924/500 = 0.007848 m, so
      // L′ = 1.007848 m; v = √(3.924/0.001) = 62.6418 m/s; f2 = v/L′ = 62.1540 Hz (62.6418 for
      // the tight clamp); λ = 2L′/2 = 1.007848 m.
      const loose = { ...INPUTS, hangingMass: 0.4, vibratorClamp: 0 };
      const p = model.predict?.(loose) ?? {};
      expect(p.resonantFrequency).toBeCloseTo(62.154, 3);
      expect(p.wavelength).toBeCloseTo(1.007848, 6);
      const tight = model.predict?.({ ...INPUTS, hangingMass: 0.4, vibratorClamp: 1 }) ?? {};
      expect(tight.resonantFrequency).toBeCloseTo(62.6418, 3);
      expect(run(loose, 0.01).waveSpeed).toBeCloseTo(62.6418, 3);
    });

    it('the generator not plugged in: the string never moves; the sweep still goes round', () => {
      const end = run({ ...INPUTS, driveLead: 0 }, 0.01);
      expect(end.amplitude).toBe(0);
      expect(end.frequency).toBeCloseTo(v1, 9); // f2 = v/L at n = 2
      const state = new Float64Array(model.variables.length);
      model.init({ ...INPUTS, driveLead: 0 }, state);
      expect(state[2]).toBe(0);
    });

    it('refuses setups out of its domain, with the input named', () => {
      const state = new Float64Array(model.variables.length);
      expect(() => model.init({ ...INPUTS, pulleyHeight: 0.6 }, state)).toThrow(/pulleyHeight/);
      expect(() => model.init({ ...INPUTS, hangerFree: 2 }, state)).toThrow(/hangerFree/);
      expect(() => model.init({ ...INPUTS, vibratorClamp: -1 }, state)).toThrow(/vibratorClamp/);
      expect(() => model.init({ ...INPUTS, driveLead: 0.5 }, state)).toThrow(/driveLead/);
    });
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, loops: 2.5 }, state)).toThrow(/loops/);
    expect(() => model.init({ ...INPUTS, hangingMass: 0 }, state)).toThrow(/hangingMass/);
  });
});
