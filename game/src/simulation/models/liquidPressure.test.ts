import { describe, expect, it } from 'vitest';
import { liquidPressureModel as model } from './liquidPressure';

// Pressure in a liquid: p = p0 + ρ·g·h worked out by hand, the manometer's Δh = (ρ/ρ_m)·h, the
// probe lowered at its speed, the line against depth, the refusals.

const INPUTS = {
  liquid: 0,
  depth: 0.2,
  gravity: 9.81,
  airPressure: 101325,
  manometerDensity: 998.2,
  lowerSpeed: 0.05,
  holdTime: 1,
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

describe('liquid pressure', () => {
  it('gives ρ·g·h at 20 cm of water: 998.2 · 9.81 · 0.2 = 1958.5 Pa, the manometer 20 cm apart', () => {
    const end = run(INPUTS, 0.01);
    expect(end.probeDepth).toBeCloseTo(0.2, 12);
    expect(end.gaugePressure).toBeCloseTo(1958.4684, 4);
    expect(end.pressure).toBeCloseTo(101325 + 1958.4684, 4);
    expect(end.manometerDifference).toBeCloseTo(0.2, 12); // water against water
    expect(end.clock).toBeCloseTo(0.2 / 0.05 + 1, 12);
  });

  it.each([
    [1, 1197.2],
    [2, 789.3],
  ])('liquid %s: Δh = (ρ/ρ_m)·h with ρ = %s kg/m³', (liquid, rho) => {
    const end = run({ ...INPUTS, liquid }, 0.02);
    expect(end.manometerDifference).toBeCloseTo((rho / 998.2) * 0.2, 12);
    expect(model.predict?.({ ...INPUTS, liquid }).weightDensity).toBeCloseTo(rho * 9.81, 9);
  });

  it('lowers the probe at its speed, the pressure growing with its depth', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    const at = (v: string) => state[model.variables.indexOf(v)] ?? NaN;
    model.step(state, 1.5, INPUTS);
    expect(at('probeDepth')).toBeCloseTo(0.075, 12);
    expect(at('gaugePressure')).toBeCloseTo(998.2 * 9.81 * 0.075, 9);
  });

  it('puts the gauge pressure on a line through the origin against depth, slope ρ·g', () => {
    const p = (h: number) => model.predict?.({ ...INPUTS, depth: h }).gaugePressure ?? NaN;
    expect((p(0.25) - p(0.05)) / 0.2).toBeCloseTo(998.2 * 9.81, 6);
    expect(p(0.1) / 0.1).toBeCloseTo(998.2 * 9.81, 6);
  });

  describe('wrong setups (Phase N8d)', () => {
    // ρ·g for water: 998.2 · 9.81 = 9792.342 N/m³.
    const WG = 998.2 * 9.81;

    it('absent setup inputs are as they should be (fill to the mark, tube sealed)', () => {
      const plain = run(INPUTS, 0.01);
      expect(run({ ...INPUTS, fillLevel: 1, tubeSeal: 1 }, 0.01)).toEqual(plain);
    });

    it('a tank not topped up (surface 2 cm below the mark): the probe is 18 cm deep at h = 20 cm', () => {
      // depth = 0.20 − 0.02 = 0.18 m: ρ·g·h = 9792.342 · 0.18 = 1762.62156 Pa, Δh = 0.18 m.
      const end = run({ ...INPUTS, fillLevel: 0 }, 0.01);
      expect(end.probeDepth).toBeCloseTo(0.18, 12);
      expect(end.gaugePressure).toBeCloseTo(1762.62156, 4);
      expect(end.pressure).toBeCloseTo(101325 + 1762.62156, 4);
      expect(end.manometerDifference).toBeCloseTo(0.18, 12);
    });

    it('a tank poured past the mark (2 cm over): 22 cm deep at h = 20 cm', () => {
      // depth = 0.22 m: 9792.342 · 0.22 = 2154.31524 Pa, Δh = 0.22 m; already 2 cm under at t = 0.
      const inputs = { ...INPUTS, fillLevel: -1 };
      const end = run(inputs, 0.01);
      expect(end.gaugePressure).toBeCloseTo(2154.31524, 4);
      expect(end.manometerDifference).toBeCloseTo(0.22, 12);
      const state = new Float64Array(model.variables.length);
      model.init(inputs, state);
      expect(state[model.variables.indexOf('probeDepth')]).toBeCloseTo(0.02, 12);
    });

    it('a short tank: the membrane is dry (depth 0, no pressure) until the probe has gone 2 cm', () => {
      // 0.4 s at 5 cm/s is 2 cm: the membrane just meets the surface; at 1 s it is 5 − 2 = 3 cm under.
      const inputs = { ...INPUTS, fillLevel: 0 };
      const state = new Float64Array(model.variables.length);
      model.init(inputs, state);
      const at = (v: string) => state[model.variables.indexOf(v)] ?? NaN;
      model.step(state, 0.4, inputs);
      expect(at('probeDepth')).toBeCloseTo(0, 12);
      expect(at('gaugePressure')).toBeCloseTo(0, 9);
      model.step(state, 0.6, inputs);
      expect(at('probeDepth')).toBeCloseTo(0.03, 12); // 0.05 − 0.02
    });

    it('a tube not pushed home leaks: the manometer stays level and reads 0 above the air', () => {
      const end = run({ ...INPUTS, tubeSeal: 0 }, 0.01);
      expect(end.probeDepth).toBeCloseTo(0.2, 12); // the probe still goes down
      expect(end.gaugePressure).toBe(0);
      expect(end.manometerDifference).toBe(0);
      expect(end.pressure).toBe(101325);
    });

    it('keeps the theory that of the settings, whatever the setup', () => {
      const wrong = model.predict?.({ ...INPUTS, fillLevel: 0, tubeSeal: 0 });
      expect(wrong?.gaugePressure).toBeCloseTo(WG * 0.2, 6);
      expect(wrong?.manometerDifference).toBeCloseTo(0.2, 12);
    });

    it('refuses a setup it cannot run', () => {
      const state = new Float64Array(model.variables.length);
      expect(() => model.init({ ...INPUTS, tubeSeal: 0.5 }, state)).toThrow(/tubeSeal/);
      expect(() => model.init({ ...INPUTS, fillLevel: 2 }, state)).toThrow(/fillLevel/);
    });
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, liquid: 3 }, state)).toThrow(/liquid/);
    expect(() => model.init({ ...INPUTS, depth: 0.5 }, state)).toThrow(/depth/);
  });
});
