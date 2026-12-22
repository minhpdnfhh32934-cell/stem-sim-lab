import { describe, expect, it } from 'vitest';
import { doubleSlitModel as model, doubleSlitPattern } from './doubleSlit';

// Young's fringes: i = λD/a worked out by hand, the pattern's maxima and minima where the fringes
// say, the sensor's scan, the line against D, the refusals.

const INPUTS = {
  wavelength: 650e-9,
  slitSeparation: 0.3e-3,
  slitWidth: 0.05e-3,
  screenDistance: 1,
  scanSpan: 0.02,
  scanTime: 4,
};

describe('double slit', () => {
  it('spaces red fringes 2.167 mm apart: 650 nm × 1 m / 0.3 mm', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.fringeSpacing).toBeCloseTo(2.16667e-3, 8);
    expect(p.tenFringes).toBeCloseTo(21.6667e-3, 7);
    expect(p.wavelengthFromFringes).toBeCloseTo(650e-9, 15);
  });

  it('is bright at every fringe, dark half way between, dimmer under the envelope', () => {
    const I = doubleSlitPattern(INPUTS);
    const i = 2.16667e-3;
    expect(I(0)).toBe(1);
    expect(I(i / 2)).toBeLessThan(1e-9);
    expect(I(i)).toBeCloseTo((0.5 / (Math.PI / 6)) ** 2, 4); // the first fringe under the envelope: sinc²(π/6) ≈ 0.912
    expect(I(2 * i)).toBeLessThan(I(i));
    // The envelope's first zero, λD/b = 13 mm: every sixth fringe is missing (a/b = 6).
    expect(I(6 * i)).toBeLessThan(1e-9);
  });

  it('crosses the screen with its sensor, reading the pattern', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    expect(state[1]).toBeCloseTo(-0.01, 12);
    model.step(state, 2, INPUTS);
    expect(state[1]).toBeCloseTo(0, 12);
    expect(state[2]).toBeCloseTo(1, 12);
    model.step(state, 5, INPUTS);
    expect(state[0]).toBe(4);
  });

  it('spaces the fringes in proportion to D: slope λ/a', () => {
    const at = (D: number) =>
      model.predict?.({ ...INPUTS, screenDistance: D }).fringeSpacing ?? NaN;
    expect((at(1.5) - at(0.5)) / 1).toBeCloseTo(650e-9 / 0.3e-3, 12);
  });

  it('is the same with the setup inputs at their defaults', () => {
    const set = { ...INPUTS, beamOffset: 0, slitTilt: 0, laserForward: 1 };
    const plain = doubleSlitPattern(INPUTS);
    const withSetup = doubleSlitPattern(set);
    for (const y of [0, 0.5e-3, 1e-3, 2.1667e-3, 5e-3]) expect(withSetup(y)).toBe(plain(y));
    expect(model.predict?.(set)).toEqual(model.predict?.(INPUTS));
  });

  // Slit card turned 0.2 rad (11.5°) from square to the beam: it shows the beam a·cos θ.
  // cos 0.2 = 0.9800666; a' = 0.3 mm × 0.9800666 = 0.294020 mm;
  // i = λD/a' = 650e-9 × 1 / 0.294020e-3 = 2.21073 mm (2.16667 mm / 0.9800666);
  // λ read with the label's a (0.3 mm) = i·a/D = 650 nm / 0.9800666 = 663.22 nm: 2.0 % high.
  it('turned slit card: wider fringes, and the λ worked back with the label’s a is high', () => {
    const set = { ...INPUTS, slitTilt: 0.2 };
    const p = model.predict?.(set) ?? {};
    expect(p.fringeSpacing).toBeCloseTo(2.21073e-3, 7);
    expect(p.tenFringes).toBeCloseTo(22.1073e-3, 6);
    expect(p.wavelengthFromFringes).toBeCloseTo(650e-9, 15); // the light's own
    expect(p.spacingSlope).toBeCloseTo(650e-9 / 0.29402e-3, 9);
    const state = new Float64Array(model.variables.length);
    model.init(set, state);
    expect(state[3]).toBeCloseTo(2.21073e-3, 7);
    expect(state[5]).toBeCloseTo(663.22e-9, 10);
    // The pattern's bright fringes are where that spacing says.
    const I = doubleSlitPattern(set);
    expect(I(2.21073e-3 / 2)).toBeLessThan(1e-6);
  });

  // Beam 0.2 mm off the middle towards slit 1 (a = 0.3 mm, beam radius w = 0.5 mm):
  // r1 = exp(−2·(0.15 − 0.2)²/0.25) = exp(−0.02) = 0.980199; r2 = exp(−2·(0.35)²/0.25) = exp(−0.98)
  // = 0.375311; r0 = exp(−2·0.15²/0.25) = exp(−0.18) = 0.835270; √(r1·r2) = exp(−0.5) = 0.606531.
  // Bright (y = 0): (r1 + r2 + 2√(r1r2))/(4r0) = 2.568571/3.341081 = 0.76879; dark (cos 2φ = −1):
  // (1.355510 − 1.213061)/3.341081 = 0.04264, no longer 0. The fringes' places do not move.
  it('beam off the middle: the fringes keep their places and lose contrast', () => {
    const set = { ...INPUTS, beamOffset: 0.2e-3 };
    const I = doubleSlitPattern(set);
    const i = 2.16667e-3;
    expect(I(0)).toBeCloseTo(0.76879, 4);
    expect(I(i / 2)).toBeCloseTo(0.04264 * (Math.sin(Math.PI / 12) / (Math.PI / 12)) ** 2, 4);
    expect(model.predict?.(set).fringeSpacing).toBeCloseTo(i, 7);
    const state = new Float64Array(model.variables.length);
    model.init(set, state);
    expect(state[3]).toBeCloseTo(i, 7);
  });

  it('refuses a laser the wrong way round, a beam that misses the slits, a wild tilt', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, laserForward: 0 }, state)).toThrow(/wrong way round/);
    // 2 mm off a pair 0.3 mm apart: 2 − 0.15 = 1.85 mm > 2 × 0.5 mm.
    expect(() => model.init({ ...INPUTS, beamOffset: 2e-3 }, state)).toThrow(/misses/);
    expect(() => model.init({ ...INPUTS, slitTilt: 1.2 }, state)).toThrow(/slitTilt/);
    expect(() => model.init({ ...INPUTS, laserForward: 0.5 }, state)).toThrow(/laserForward/);
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, wavelength: 1e-6 }, state)).toThrow(/wavelength/);
    expect(() => model.init({ ...INPUTS, slitWidth: 0.0004 }, state)).toThrow(/narrower/);
  });
});
