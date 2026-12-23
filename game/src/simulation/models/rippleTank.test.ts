import { describe, expect, it } from 'vitest';
import { rippleTankModel as model, rippleWavenumber } from './rippleTank';

// The ripple tank: the dispersion against its three textbook limits and the minimum wave speed,
// the maxima along S1S2 counted by hand, the probe's scan, the refusals.

const G = 9.81;
const SIGMA = 0.0728;
const RHO = 998;
const INPUTS = { frequency: 20, sourceSeparation: 0.06, depth: 0.005, scanTime: 6 };

describe('ripple tank dispersion', () => {
  it('meets the textbook limits: shallow √(gh), deep gravity ω²/g, deep capillary', () => {
    // Long waves on shallow water travel at √(g·h).
    expect(0.01 / rippleWavenumber(0.01, 0.01)).toBeCloseTo(Math.sqrt(G * 0.01), 5);
    // Deep water, long enough for gravity alone: k = ω²/g.
    expect(rippleWavenumber(3, 10) / (9 / G)).toBeCloseTo(1, 4);
    // Deep water, short enough for surface tension alone: k = (ρω²/σ)^(1/3).
    const omega = 2 * Math.PI * 2000;
    expect(rippleWavenumber(omega, 1) / ((RHO * omega ** 2) / SIGMA) ** (1 / 3)).toBeCloseTo(1, 2);
  });

  it('is slowest, (4gσ/ρ)^¼ ≈ 0.231 m/s, at λ = 2π·√(σ/(ρg)) ≈ 17.1 mm on deep water', () => {
    const kMin = Math.sqrt((RHO * G) / SIGMA);
    const cMin = ((4 * G * SIGMA) / RHO) ** 0.25;
    expect(cMin).toBeCloseTo(0.2313, 4);
    expect((2 * Math.PI) / kMin).toBeCloseTo(0.01713, 5);
    expect(rippleWavenumber(cMin * kMin, 1) / kMin).toBeCloseTo(1, 9);
  });
});

describe('ripple tank', () => {
  const lambda = (2 * Math.PI) / rippleWavenumber(2 * Math.PI * 20, 0.005);

  it('has 11 maxima between sources 6 cm apart at 20 Hz: m = 5 either side, λ/2 apart', () => {
    expect(lambda).toBeCloseTo(0.01189, 5); // 6 cm / λ = 5.05
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.maxima).toBe(11);
    expect(p.maximaSpan).toBeCloseTo(5 * lambda, 14);
    expect(p.maximaSpacing).toBeCloseTo(lambda / 2, 14);
    expect(p.wavelengthFromMaxima).toBeCloseTo(lambda, 14);
    expect(p.waveSpeed).toBeCloseTo(20 * lambda, 13);
  });

  it('crosses S1S2 with its probe: strongest at the middle, still a quarter wavelength on', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    expect(state[1]).toBeCloseTo(-0.03, 12);
    model.step(state, 3, INPUTS);
    expect(state[1]).toBeCloseTo(0, 12);
    expect(state[2]).toBeCloseTo(2, 12);
    const quarter = { ...INPUTS, scanTime: 0.06 / (0.03 + lambda / 4) };
    model.init(quarter, state);
    model.step(state, 1, quarter);
    expect(state[1]).toBeCloseTo(lambda / 4, 12);
    expect(state[2]).toBeLessThan(1e-9);
    model.step(state, 100, quarter);
    expect(model.isComplete?.(state, quarter)).toBe(true);
  });

  it('makes slower waves at lower frequencies, as real ripples do above ~13 Hz', () => {
    const v = (f: number) => model.predict?.({ ...INPUTS, frequency: f }).waveSpeed ?? NaN;
    expect(v(15)).toBeLessThan(v(20));
    expect(v(20)).toBeLessThan(v(25));
  });

  // Phase N8d: the tank not level (a levelling foot off).
  describe('set up wrong', () => {
    const slow = { ...INPUTS, frequency: 10, sourceSeparation: 0.08 };
    const lambdaOf = (inputs: Record<string, number>) =>
      model.predict?.(inputs).wavelengthFromMaxima ?? NaN;

    it('is the right tank when the setup inputs are absent or zero', () => {
      expect(model.predict?.({ ...INPUTS, tilt: 0 })).toEqual(model.predict?.(INPUTS));
    });

    it('a tilted tank is deeper at the dippers by tilt·0.10 m: longer waves, as hand-worked', () => {
      // 10 Hz: ω = 2π·10 = 62.83 rad/s, ω² = 3948 (m/s²)². Dispersion ω² = (g·k + (σ/ρ)·k³)·tanh(k·h),
      // g = 9.81, σ/ρ = 0.0728/998 = 7.294·10⁻⁵ m³/s².
      // h = 5 mm: k = 283.4 rad/m → (2780 + 1655)·tanh(1.417) = 4435·0.8903 = 3948 ✓, λ = 2π/k = 22.17 mm.
      expect(lambdaOf(slow)).toBeCloseTo(0.02217, 4);
      // A slope 0.02 (2 cm over 1 m): h = 5 mm + 0.02·0.10 m = 7 mm. k = 271.6 rad/m →
      // (2664 + 1461)·tanh(1.901) = 4125·0.9571 = 3948 ✓, λ = 23.13 mm.
      expect(lambdaOf({ ...slow, tilt: 0.02 })).toBeCloseTo(0.02313, 4);
      // The other way, h = 3 mm: shorter waves; and it is the same as setting that depth itself.
      expect(lambdaOf({ ...slow, tilt: -0.02 })).toBeLessThan(lambdaOf(slow));
      expect(lambdaOf({ ...slow, tilt: -0.02 })).toBeCloseTo(
        lambdaOf({ ...slow, depth: 0.003 }),
        12,
      );
      // The theory is the water as it stands: v = λ·f follows it.
      expect(model.predict?.({ ...slow, tilt: 0.02 }).waveSpeed).toBeCloseTo(
        lambdaOf({ ...slow, tilt: 0.02 }) * 10,
        12,
      );
    });

    it('a tilt of a quarter turn of the foot is a small change (the water 0.06 mm deeper)', () => {
      // 1 mm a turn over the 0.44 m between the front and back legs: a quarter turn is 0.25 mm,
      // slope 0.25/440 = 5.7·10⁻⁴, 0.10 m behind the centre: 0.057 mm of depth.
      const small = 0.00025 / 0.44;
      const dl = lambdaOf({ ...slow, tilt: small }) - lambdaOf(slow);
      // The sensitivity near 5 mm is (23.13 − 22.17) mm per 2 mm ≈ 0.48 mm per mm: 0.057 mm → 27 µm.
      expect(dl).toBeGreaterThan(1e-5);
      expect(dl).toBeLessThan(5e-5); // under 0.25 % of 22 mm
    });

    it('refuses a tilt that leaves the dippers in less than 2 mm of water, or a wild slope', () => {
      const state = new Float64Array(model.variables.length);
      expect(() => model.init({ ...INPUTS, tilt: -0.04 }, state)).toThrow(/depth/); // 5 − 4 = 1 mm
      expect(() => model.init({ ...INPUTS, tilt: 0.6 }, state)).toThrow(/tilt/);
    });

    it('refuses a tilt that is not a number', () => {
      const state = new Float64Array(model.variables.length);
      expect(() => model.init({ ...INPUTS, tilt: Number.NaN }, state)).toThrow(/tilt/);
    });
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, frequency: 100 }, state)).toThrow(/frequency/);
    expect(() => model.init({ ...INPUTS, frequency: 10, sourceSeparation: 0.015 }, state)).toThrow(
      /wavelength apart/,
    );
  });
});
