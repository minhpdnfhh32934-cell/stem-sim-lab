import { describe, expect, it } from 'vitest';
import { leverModel as model } from './lever';

// The lever balance: the moments worked out by hand, level when they are equal, on the stop of the
// larger moment otherwise, the same at any runtime step, the balance line, the refusals.

const INPUTS = {
  mass1: 0.1,
  distance1: 0.15,
  mass2: 0.05,
  distance2: 0.3,
  gravity: 9.81,
  barInertia: 0.01,
  damping: 0.02,
  stopAngle: 10,
  duration: 4,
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

describe('lever balance', () => {
  it('balances level when m1·g·d1 = m2·g·d2: 100 g at 15 cm against 50 g at 30 cm', () => {
    const end = run(INPUTS, 0.01);
    expect(end.moment1).toBeCloseTo(0.1 * 9.81 * 0.15, 12); // 0.147 15 N·m
    expect(end.moment2).toBeCloseTo(0.05 * 9.81 * 0.3, 12);
    expect(end.netMoment).toBeCloseTo(0, 12);
    expect(end.tilt).toBe(0);
    expect(end.atStop).toBe(0);
  });

  it.each([
    [0.25, -1], // M2 smaller: the left end goes down
    [0.2, -1],
  ])('with the right mass at %s m it rests on the left stop', (d2, side) => {
    const end = run({ ...INPUTS, distance2: d2 }, 0.01);
    expect(end.atStop).toBe(side);
    expect(end.tilt).toBeCloseTo(-10, 12);
    expect(model.predict?.({ ...INPUTS, distance2: d2 }).restingSide).toBe(side);
  });

  it('rests on the right stop when the right moment is larger', () => {
    const end = run({ ...INPUTS, mass2: 0.1 }, 0.01);
    expect(end.atStop).toBe(1);
    expect(end.tilt).toBeCloseTo(10, 12);
  });

  it('runs the same at any runtime step (its own fixed sub-step)', () => {
    const inputs = { ...INPUTS, distance2: 0.25, duration: 0.3 }; // stopped mid-swing
    const a = run(inputs, 0.01);
    const b = run(inputs, 0.025);
    expect(a.tilt).toBeCloseTo(b.tilt ?? NaN, 6);
    expect(Math.abs(a.tilt ?? 0)).toBeGreaterThan(0);
    expect(Math.abs(a.tilt ?? 0)).toBeLessThan(10);
  });

  it('puts M2 − M1 on a line against d2: slope m2·g, zero at d2 = m1·d1/m2', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.weightRight).toBeCloseTo(0.05 * 9.81, 12);
    expect(p.momentLeft).toBeCloseTo(-0.1 * 9.81 * 0.15, 12);
    for (const d2 of [0.1, 0.2, 0.3]) {
      const q = model.predict?.({ ...INPUTS, distance2: d2 }) ?? {};
      expect(q.netMoment).toBeCloseTo((p.weightRight ?? 0) * d2 + (p.momentLeft ?? 0), 12);
    }
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, distance2: 0.4 }, state)).toThrow(/distance2/);
    expect(() => model.init({ ...INPUTS, mass1: 0 }, state)).toThrow(/mass1/);
    expect(() => model.init({ ...INPUTS, pivotOffset: 0.4 }, state)).toThrow(/pivotOffset/);
    expect(() => model.init({ ...INPUTS, barMoment: 2 }, state)).toThrow(/barMoment/);
  });

  it('absent setup inputs are the lever as it should be (0 gives the same run)', () => {
    const a = run(INPUTS, 0.01);
    const b = run({ ...INPUTS, pivotOffset: 0, barMoment: 0 }, 0.01);
    expect(b).toEqual(a);
  });

  // The nut not turned to its place leaves the empty bar's own weight a moment (Phase N8d).
  // Nut 20 g on a 2 mm pitch thread: 2 mm of travel per 360°, so the bar's centre of mass moves
  // 2e-3/360 m per ° and its moment m·g·Δx = 0.02·9.81·2e-3/360 = 1.09e-6 N·m per ° of turn;
  // left 270° off: M_bar = 270 · 1.09e-6 = 2.943e-4 N·m (right end down).
  // The balanced masses (M1 = M2 = 0.14715 N·m) then leave the bar J·θ'' = M_bar·cos θ − c·θ' with
  // J = 0.01 + 0.1·0.15² + 0.05·0.3² = 0.01675 kg·m², c = 0.02. From rest (τ = J/c = 0.8375 s):
  // θ(t) = (M/c)·(t − τ·(1 − e^(−t/τ))) = 0.014715 · (4 − 0.8375·(1 − e^−4.776)) = 0.04664 rad
  // = 2.672° at t = 4 s (cos θ ≈ 0.9989 lowers it by 0.1%): the bar creeps to the right, off level.
  it('a balancing nut left off: the balanced masses leave the bar creeping right', () => {
    const inputs = { ...INPUTS, barMoment: 270 * 1.09e-6 };
    const end = run(inputs, 0.01);
    expect(end.moment1).toBeCloseTo(0.14715, 12);
    expect(end.moment2).toBeCloseTo(0.14715, 12);
    expect(end.netMoment).toBeCloseTo(2.943e-4, 12);
    expect(end.tilt).toBeGreaterThan(0);
    expect(end.tilt).toBeCloseTo(2.672, 1);
    expect(end.atStop).toBe(0);
    expect(model.predict?.(inputs).restingSide).toBe(1);
  });

  // The bar hung by a hole 5 cm left of its middle (its middle 5 cm right of the pivot, e = +0.05):
  // the marks are read from the bar's middle, so the masses hang at x1 = 0.15 − 0.05 = 0.10 m left
  // and x2 = 0.3 + 0.05 = 0.35 m right of the pivot, and the bar's own 0.25 kg weighs on its right:
  // M1 = 0.1·9.81·0.10 = 0.0981; M2 = 0.05·9.81·0.35 = 0.171675; M_bar = 0.25·9.81·0.05 = 0.122625;
  // whole moment = 0.171675 − 0.0981 + 0.122625 = 0.1962 N·m: the right end goes down to its stop,
  // though by the marks the masses balance (0.1·0.15 = 0.05·0.3).
  it('a bar hung off centre: the marks no longer give the arms, and its own weight turns it', () => {
    const inputs = { ...INPUTS, pivotOffset: 0.05 };
    const end = run(inputs, 0.01);
    expect(end.moment1).toBeCloseTo(0.0981, 12);
    expect(end.moment2).toBeCloseTo(0.171675, 12);
    expect(end.netMoment).toBeCloseTo(0.1962, 12);
    expect(end.atStop).toBe(1);
    expect(end.tilt).toBeCloseTo(10, 12);
    // The line M2 − M1 against d2 at d2 = 0: m2·g·e − m1·g·x1 + M_bar
    // = 0.024525 − 0.0981 + 0.122625 = 0.04905 N·m.
    const p = model.predict?.(inputs);
    expect(p?.momentLeft).toBeCloseTo(0.04905, 12);
    expect(p?.weightRight).toBeCloseTo(0.05 * 9.81, 12);
    expect(p?.restingSide).toBe(1);
  });
});
