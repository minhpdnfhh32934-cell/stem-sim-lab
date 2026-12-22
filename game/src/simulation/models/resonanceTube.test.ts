import { describe, expect, it } from 'vitest';
import { resonanceTubeModel as model } from './resonanceTube';

// The resonance tube: v(t) and the two resonances worked out by hand, λ = 2(L2 − L1) free of the
// end correction, the loudness peaking at them, the refusals.

const INPUTS = {
  frequency: 512,
  temperature: 20,
  tubeRadius: 0.015,
  tubeLength: 0.8,
  startColumn: 0.05,
  lowerSpeed: 0.1,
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

describe('resonance tube', () => {
  it('at 20 °C sound goes 343.2 m/s: 331.3·√(1 + 20/273.15)', () => {
    const v = 331.3 * Math.sqrt(1 + 20 / 273.15);
    expect(v).toBeCloseTo(343.21, 2);
    expect(model.predict?.(INPUTS).speedOfSound).toBeCloseTo(v, 12);
  });

  it('resonates at λ/4 − e and 3λ/4 − e; λ = 2(L2 − L1) whatever e is', () => {
    const lambda = (331.3 * Math.sqrt(1 + 20 / 273.15)) / 512; // 0.670 m
    const end = run(INPUTS, 0.01);
    expect(end.firstResonance).toBeCloseTo(lambda / 4 - 0.009, 12);
    expect(end.secondResonance).toBeCloseTo((3 * lambda) / 4 - 0.009, 12);
    expect(end.wavelength).toBeCloseTo(lambda, 12);
    expect(end.speedOfSound).toBeCloseTo(512 * lambda, 9);
    const wide = run({ ...INPUTS, tubeRadius: 0.025 }, 0.01);
    expect(wide.wavelength).toBeCloseTo(lambda, 12);
  });

  it('is loudest at the resonances and quiet between them', () => {
    const state = new Float64Array(model.variables.length);
    const p = model.predict?.(INPUTS) ?? {};
    const at = (l: number) => {
      model.init(INPUTS, state);
      model.step(state, (l - 0.05) / 0.1, INPUTS);
      return state[2] ?? NaN;
    };
    expect(at(p.firstResonance ?? NaN)).toBeCloseTo(1, 9);
    expect(at(((p.firstResonance ?? 0) + (p.secondResonance ?? 0)) / 2)).toBeLessThan(0.06);
  });

  it('a tube leaning 10°: the rule reads cos 10° of the axial lengths, so λ and v come out cos 10° too small', () => {
    // λ = 331.3·√(1 + 20/273.15)/512 = 0.67034 m; cos 10° = 0.98481.
    // L1 = cos10°·(λ/4 − 0.009) = 0.98481·0.158585 = 0.156176 m, L2 = cos10°·(3λ/4 − 0.009)
    // = 0.98481·0.493755 = 0.486255 m; λ_read = 2(L2 − L1) = 0.66016 m; v_read = 512·0.66016
    // = 338.0 m/s against 343.2 m/s: 1.5 % low.
    const lambda = (331.3 * Math.sqrt(1 + 20 / 273.15)) / 512;
    const cos = Math.cos((10 * Math.PI) / 180);
    expect(cos).toBeCloseTo(0.98481, 5);
    const end = run({ ...INPUTS, tubeTilt: 10 }, 0.01);
    expect(end.firstResonance).toBeCloseTo(0.156176, 5);
    expect(end.secondResonance).toBeCloseTo(0.486255, 5);
    expect(end.wavelength).toBeCloseTo(0.66016, 4);
    expect(end.speedOfSound).toBeCloseTo(338.0, 0);
    expect(end.speedOfSound).toBeCloseTo(cos * 512 * lambda, 9);
    // The theory stays the upright one; the loudness still peaks at the (leaning) resonance.
    const state = new Float64Array(model.variables.length);
    const inputs = { ...INPUTS, tubeTilt: 10 };
    expect(model.predict?.(inputs).speedOfSound).toBeCloseTo(343.21, 2);
    model.init(inputs, state);
    model.step(state, ((end.firstResonance ?? NaN) - 0.05) / 0.1, inputs);
    expect(state[2]).toBeCloseTo(1, 9);
    expect(run({ ...INPUTS, tubeTilt: 0 }, 0.01)).toEqual(run(INPUTS, 0.01));
  });

  it('a rule whose 0 is 2 cm above the mouth reads L1 and L2 2 cm more, but λ and v are unchanged', () => {
    // L1 = 0.158585 + 0.02 = 0.178585 m; L2 = 0.493755 + 0.02 = 0.513755 m; 2(L2 − L1) = λ.
    const lambda = (331.3 * Math.sqrt(1 + 20 / 273.15)) / 512;
    const end = run({ ...INPUTS, zeroOffset: 0.02 }, 0.01);
    expect(end.firstResonance).toBeCloseTo(0.178585, 5);
    expect(end.secondResonance).toBeCloseTo(0.513755, 5);
    expect(end.wavelength).toBeCloseTo(lambda, 12);
    expect(end.speedOfSound).toBeCloseTo(512 * lambda, 9);
    // The column the rule shows is that much more at every instant, the water's real drop the same.
    const state = new Float64Array(model.variables.length);
    model.init({ ...INPUTS, zeroOffset: 0.02 }, state);
    expect(state[1]).toBeCloseTo(0.07, 12);
  });

  it('refuses a tilt or a rule zero out of its domain', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, tubeTilt: 40 }, state)).toThrow(/tubeTilt/);
    expect(() => model.init({ ...INPUTS, zeroOffset: 0.5 }, state)).toThrow(/zeroOffset/);
  });

  it('refuses a tube too short for the second resonance', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, frequency: 256 }, state)).toThrow(/higher frequency/);
    expect(() => model.init({ ...INPUTS, temperature: 80 }, state)).toThrow(/temperature/);
  });
});
