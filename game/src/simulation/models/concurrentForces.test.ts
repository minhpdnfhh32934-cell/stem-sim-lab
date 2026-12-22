import { describe, expect, it } from 'vitest';
import { concurrentForcesModel as model } from './concurrentForces';

// Composition of concurrent forces: the third balance's reading at rest against the parallelogram
// rule worked out by hand, its direction, R² against cos α, the settling, the refusals.

const INPUTS = {
  force1: 3,
  force2: 4,
  angle: 90,
  stiffness: 50,
  settleFrequency: 20,
  startOffset: 0.01,
  duration: 3,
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

describe('concurrent forces', () => {
  it('reads the resultant on the third balance at rest: 3 N and 4 N at 90° make 5 N at 53.13°', () => {
    const end = run(INPUTS, 0.01);
    expect(end.reading3).toBeCloseTo(5, 9);
    expect(end.reading1).toBeCloseTo(3, 9);
    expect(end.reading2).toBeCloseTo(4, 9);
    expect(end.resultantAngle).toBeCloseTo((Math.atan2(4, 3) * 180) / Math.PI, 9); // 53.130°
    expect(end.offset).toBeLessThan(1e-12);
  });

  it.each([
    [2, 2, 60, Math.sqrt(12)], // √(4 + 4 + 8·½)
    [3, 3, 120, 3], // an equilateral triangle of forces
    [2, 3, 150, Math.sqrt(4 + 9 + 12 * Math.cos((150 * Math.PI) / 180))],
  ])('F1 %s N, F2 %s N at %s°: R by the parallelogram rule', (f1, f2, angle, r) => {
    const p = model.predict?.({ ...INPUTS, force1: f1, force2: f2, angle }) ?? {};
    expect(p.resultant).toBeCloseTo(r, 12);
    expect(run({ ...INPUTS, force1: f1, force2: f2, angle }, 0.02).reading3).toBeCloseTo(r, 9);
  });

  it('puts F3² on a line against cos α: intercept F1² + F2², slope 2·F1·F2', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.squaresSum).toBe(25);
    expect(p.productTwice).toBe(24);
    for (const angle of [30, 60, 120, 150]) {
      const end = run({ ...INPUTS, angle }, 0.05);
      expect(end.resultantSquared).toBeCloseTo(25 + 24 * (end.cosAngle ?? NaN), 9);
    }
  });

  it('settles from its offset critically damped, the readings with it; any step gives the same state', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    const at = (v: string) => state[model.variables.indexOf(v)] ?? NaN;
    expect(at('offset')).toBeCloseTo(0.01, 12);
    expect(at('reading3')).toBeCloseTo(5 - 50 * 0.01, 12); // pulled towards it: slacker by k·u
    model.step(state, 0.05, INPUTS);
    const u = 0.01 * (1 + 20 * 0.05) * Math.exp(-20 * 0.05);
    expect(at('offset')).toBeCloseTo(u, 12);
    const other = new Float64Array(model.variables.length);
    model.init(INPUTS, other);
    for (let i = 0; i < 5; i++) model.step(other, 0.01, INPUTS);
    expect(other[model.variables.indexOf('offset')]).toBeCloseTo(u, 12);
  });

  // Phase N8d: the apparatus as it was set up.
  it('reads a balance’s zero error on top of its force, the force itself unchanged', () => {
    // 3 N and 4 N at 90°: R = 5 N. Balance 1 zero error −0.15 N → 3 − 0.15 = 2.85 N on its dial;
    // balance 2 +0.10 N → 4.10 N; balance 3 +0.15 N → 5 + 0.15 = 5.15 N. Squared: 26.5225 N².
    const inputs = { ...INPUTS, zero1: -0.15, zero2: 0.1, zero3: 0.15 };
    const end = run(inputs, 0.01);
    expect(end.reading1).toBeCloseTo(2.85, 9);
    expect(end.reading2).toBeCloseTo(4.1, 9);
    expect(end.reading3).toBeCloseTo(5.15, 9);
    expect(end.resultantSquared).toBeCloseTo(26.5225, 9);
    expect(end.resultant).toBeCloseTo(5, 12); // the pulls are those set
    expect(model.predict?.(inputs).resultant).toBeCloseTo(5, 12); // so the theory is the same
  });

  it('carries the zero error through the run too (at the start: the offset’s slackening on top)', () => {
    const state = new Float64Array(model.variables.length);
    model.init({ ...INPUTS, zero3: 0.15 }, state);
    // 5 − k·u0 (50·0.01 = 0.5) + 0.15 = 4.65 N
    expect(state[model.variables.indexOf('reading3')]).toBeCloseTo(4.65, 12);
  });

  it('with the clamp read on the other scale pulls at 180° − α: 60° set is 120°', () => {
    // 3 N and 4 N at 120°: R² = 9 + 16 + 2·3·4·cos 120° = 25 − 12 = 13, R = 3.6056 N;
    // tan θ = 4·sin 120°/(3 + 4·cos 120°) = 3.4641/1 → θ = 73.898°. cos α stays that of 60°: 0.5.
    const inputs = { ...INPUTS, angle: 60, protractorFlip: 1 };
    const end = run(inputs, 0.01);
    expect(end.reading3).toBeCloseTo(Math.sqrt(13), 9);
    expect(end.resultantSquared).toBeCloseTo(13, 9);
    expect(end.resultantAngle).toBeCloseTo(73.898, 3);
    expect(end.cosAngle).toBeCloseTo(0.5, 12);
    // Right way: 25 + 24·0.5 = 37 N². Flipped, F3² against the set cos α runs the other way.
    expect(run({ ...INPUTS, angle: 60 }, 0.01).resultantSquared).toBeCloseTo(37, 9);
    const points = [30, 60, 120, 150].map((angle) => {
      const e = run({ ...INPUTS, angle, protractorFlip: 1 }, 0.05);
      return [e.cosAngle ?? NaN, e.resultantSquared ?? NaN] as const;
    });
    for (const [c, s] of points) expect(s).toBeCloseTo(25 - 24 * c, 9); // slope −2·F1·F2
  });

  it('is unchanged by the flip at 90°, and by absent setup inputs', () => {
    expect(run({ ...INPUTS, protractorFlip: 1 }, 0.01).reading3).toBeCloseTo(5, 9);
    expect(run({ ...INPUTS, protractorFlip: 0, zero1: 0, zero2: 0, zero3: 0 }, 0.01)).toEqual(
      run(INPUTS, 0.01),
    );
  });

  it('refuses a zero error beyond the screw’s range and a flip that is neither 0 nor 1', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, zero3: 0.6 }, state)).toThrow(/zero3/);
    expect(() => model.init({ ...INPUTS, protractorFlip: 2 }, state)).toThrow(/protractorFlip/);
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, angle: 0 }, state)).toThrow(/angle/);
    expect(() => model.init({ ...INPUTS, force1: 12 }, state)).toThrow(/force1/);
    expect(() => model.init({ ...INPUTS, force1: 6, force2: 6, angle: 30 }, state)).toThrow(/10 N/);
  });
});
