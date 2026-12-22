import { describe, expect, it } from 'vitest';
import type { SimulationModel } from '../SimulationModel';
import { MU0, currentBalanceModel, inductionModel } from './magnetism';

// Magnetism: F = B·I·L·sin α on the balance; the induced emf against −N·dΦ/dt by finite
// differences, its peaks at z = ±a/2, Lenz's signs, the refusals.

function run(model: SimulationModel, inputs: Record<string, number>, dt = 0.01) {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  const seen: Record<string, number>[] = [];
  for (let i = 0; i < 200000 && !model.isComplete?.(state, inputs); i++) {
    model.step(state, dt, inputs);
    seen.push(Object.fromEntries(model.variables.map((v, k) => [v, state[k] ?? NaN])));
  }
  return seen;
}

const BALANCE = {
  current: 2,
  wireLength: 0.04,
  angle: 90,
  fieldStrength: 0.06,
  gravity: 9.81,
  switchTime: 0.5,
  duration: 2,
};

describe('current balance', () => {
  it('2 A on 4 cm across 0.06 T: F = 4.8 mN, the reading up by 0.489 g', () => {
    const last = run(currentBalanceModel, BALANCE).at(-1)!;
    expect(last.force).toBeCloseTo(0.0048, 12);
    expect(last.balanceReading).toBeCloseTo(0.0048 / 9.81, 12);
    expect(last.clock).toBe(2);
  });

  it('reads nothing before the switch, and F follows sin α', () => {
    const seen = run(currentBalanceModel, BALANCE);
    expect(seen.find((s) => s.clock! < 0.5)?.balanceReading).toBe(0);
    const at30 = run(currentBalanceModel, { ...BALANCE, angle: 30 }).at(-1)!;
    expect(at30.force).toBeCloseTo(0.0024, 12);
    const p = currentBalanceModel.predict?.(BALANCE) ?? {};
    expect(p.forcePerAmpere).toBeCloseTo(0.06 * 0.04, 12);
    expect(p.field).toBe(0.06);
  });
});

describe('current balance set up wrong (Phase N8d)', () => {
  // The right run: 2 A · 0.04 m · 0.06 T · sin 90° = 4.8 mN; Δm = 4.8e-3 / 9.81 = 0.48930 g.
  const F = 0.0048;
  const DM = F / 9.81;
  const last = (extra: Record<string, number>) =>
    run(currentBalanceModel, { ...BALANCE, ...extra }).at(-1)!;

  it('with the setup inputs at their right values, or absent, it runs as before', () => {
    expect(last({ tareOffset: 0, fieldDirection: 1, supplyLead: 1 })).toEqual(last({}));
  });

  it('a balance not tared: its zero error is on every reading, the force is the right one', () => {
    // 3° of the tare knob off zero at 0.02 g/° = 0.06 g = 6e-5 kg, on top of Δm = 0.48930 g.
    const seen = run(currentBalanceModel, { ...BALANCE, tareOffset: 6e-5 });
    expect(seen[0]?.balanceReading).toBeCloseTo(6e-5, 12); // before the switch
    expect(seen.at(-1)?.balanceReading).toBeCloseTo(DM + 6e-5, 12);
    expect(seen.at(-1)?.force).toBeCloseTo(F, 12);
  });

  it('the magnet stood the other way: the force and the reading reverse, equal in size', () => {
    const wrong = last({ fieldDirection: -1 });
    expect(wrong.force).toBeCloseTo(-F, 12);
    expect(wrong.balanceReading).toBeCloseTo(-DM, 12); // −0.48930 g: the pan reads lighter
    expect(wrong.current).toBe(2);
  });

  it('the supply’s leads crossed reverse it too; both reversed make it right again', () => {
    expect(last({ supplyLead: -1 }).force).toBeCloseTo(-F, 12);
    expect(last({ supplyLead: -1, fieldDirection: -1 }).balanceReading).toBeCloseTo(DM, 12);
  });

  it('a lead not plugged in: no current, no force, the balance stays on its zero', () => {
    const none = last({ supplyLead: 0 });
    expect(none.current).toBe(0);
    expect(none.force).toBe(0);
    expect(none.balanceReading).toBe(0);
    expect(none.switch).toBe(1); // the switch still closes
  });

  it('the theory stays the right setup’s, so a wrong run disagrees with it', () => {
    const p = currentBalanceModel.predict?.({ ...BALANCE, fieldDirection: -1, tareOffset: 1e-4 });
    expect(p?.force).toBeCloseTo(F, 12);
    expect(p?.balanceReading).toBeCloseTo(DM, 12);
  });

  it('refuses a zero error beyond ±1 kg and values that are no direction', () => {
    expect(() => last({ tareOffset: 2 })).toThrow(/tareOffset/);
    expect(() => last({ fieldDirection: 0 })).toThrow(/fieldDirection/);
    expect(() => last({ supplyLead: 0.5 })).toThrow(/supplyLead/);
  });
});

const COIL = {
  speed: 0.5,
  turns: 400,
  polarity: 1,
  coilRadius: 0.02,
  magnetMoment: 1,
  startDistance: 0.25,
  circuitResistance: 50,
  timeLapse: 0.2,
};

describe('a magnet through a coil', () => {
  it('gives e = −N·dΦ/dt: the emf against a finite difference of the flux linkage', () => {
    const seen = run(inductionModel, COIL, 0.001);
    for (let i = 1; i < seen.length - 1; i += 37) {
      const [a, b, c] = [seen[i - 1]!, seen[i]!, seen[i + 1]!];
      const dPhi = (c.fluxLinkage! - a.fluxLinkage!) / (c.labTime! - a.labTime!);
      expect(b.emf).toBeCloseTo(-dPhi, 4);
    }
  });

  it('peaks at |z| = a/2 with 3·μ0·m·N·v/(4·a²·1.25^2.5): first −, then + for north pole first', () => {
    const peak = (3 * MU0 * 1 * 400 * 0.5) / (4 * 0.02 ** 2 * 1.25 ** 2.5);
    const last = run(inductionModel, COIL).at(-1)!;
    expect(last.firstPeak).toBeCloseTo(-peak, 12);
    expect(last.secondPeak).toBeCloseTo(peak, 12);
    expect(last.peakEmf).toBeCloseTo(peak, 12);
    expect(peak).toBeCloseTo(0.2698, 3);
    const south = run(inductionModel, { ...COIL, polarity: -1 }).at(-1)!;
    expect(south.firstPeak).toBeCloseTo(peak, 12);
    expect(inductionModel.predict?.(COIL).firstPeak).toBeCloseTo(-peak, 12);
  });

  it('the peak is proportional to N and to v; at the centre N·Φ = μ0·m·N/(2a)', () => {
    const p = inductionModel.predict?.(COIL) ?? {};
    expect(inductionModel.predict?.({ ...COIL, speed: 1 }).peakEmf).toBeCloseTo(2 * p.peakEmf!, 12);
    expect(inductionModel.predict?.({ ...COIL, turns: 800 }).peakEmf).toBeCloseTo(
      2 * p.peakEmf!,
      12,
    );
    expect(p.fluxLinkage).toBeCloseTo((MU0 * 400) / (2 * 0.02), 12);
  });

  it('runs 2·z0/v of lab time, slowed', () => {
    const last = run(inductionModel, COIL).at(-1)!;
    expect(last.labTime).toBeCloseTo(1, 12);
    expect(last.magnetPosition).toBeCloseTo(0.25, 12);
    const state = new Float64Array(inductionModel.variables.length);
    inductionModel.init(COIL, state);
    expect(() => inductionModel.init({ ...COIL, polarity: 0 }, state)).toThrow(/polarity/);
  });
});

// Phase N8d: the apparatus as the hand set it up.
describe('a magnet through a coil: wrong setups', () => {
  const PEAK = (3 * MU0 * 1 * 400 * 0.5) / (4 * 0.02 ** 2 * 1.25 ** 2.5); // level, v = 0.5 m/s
  // g = 10 and sin θ = 0.01: the slope pulls with acc = g·sin θ = 0.1 m/s² towards the far end.
  const TILTED = { ...COIL, gravity: 10, tilt: 0.01 };

  it('absent inputs, or their right values, are the level track with the leads right', () => {
    const level = run(inductionModel, COIL);
    expect(run(inductionModel, { ...COIL, tilt: 0, sensorLead: 1, loggerLead: 1 })).toEqual(level);
  });

  it('a track tilted down: u² = v² + 2·acc·(z + z0), so the pulses are bigger and unequal', () => {
    // Where the pulses are read, z = ∓a/2 = ∓0.01 m, the magnet has run d = z + z0 = 0.24 / 0.26 m:
    //   u₁² = 0.5² + 2·0.1·0.24 = 0.298 → u₁ = 0.54589 m/s; u₂² = 0.25 + 2·0.1·0.26 = 0.302
    //   → u₂ = 0.54955 m/s. e ∝ u at the same z, so |e| = PEAK·u/v: ×1.09179 and ×1.09909.
    // It leaves the coil at √(v² + 4·acc·z0) = √0.35 after 4·z0/(v + √0.35) = 1/1.091608 = 0.91608 s.
    const last = run(inductionModel, TILTED).at(-1)!;
    expect(last.firstPeak).toBeCloseTo((-PEAK * Math.sqrt(0.298)) / 0.5, 12);
    expect(last.secondPeak).toBeCloseTo((PEAK * Math.sqrt(0.302)) / 0.5, 12);
    expect(last.firstPeak! / -PEAK).toBeCloseTo(1.09179, 4);
    expect(last.secondPeak! / PEAK).toBeCloseTo(1.09909, 4);
    expect(last.labTime).toBeCloseTo(0.916083, 5);
    expect(last.magnetPosition).toBeCloseTo(0.25, 12);
    // The theory stays the level track's.
    expect(inductionModel.predict?.(TILTED)).toEqual(inductionModel.predict?.(COIL));
  });

  it('a track tilted up slows the magnet: 0.202 → ×0.89889 at the first pulse; too steep is refused', () => {
    // sin θ = −0.01: acc = −0.1; u₁² = 0.25 − 2·0.1·0.24 = 0.202, √0.202/0.5 = 0.89889.
    const last = run(inductionModel, { ...TILTED, tilt: -0.01 }).at(-1)!;
    expect(last.firstPeak! / -PEAK).toBeCloseTo(0.89889, 4);
    // v² + 4·acc·z0 = 0.25 − 4·0.3·0.25 < 0: it stops inside the coil's reach.
    const state = new Float64Array(inductionModel.variables.length);
    expect(() => inductionModel.init({ ...TILTED, tilt: -0.03 }, state)).toThrow(/stops before/);
    expect(() => inductionModel.init({ ...TILTED, tilt: 1 }, state)).toThrow(/tilt/);
  });

  it("the sensor's leads crossed: the logger's emf and both pulses change sign; the current does not", () => {
    const right = run(inductionModel, COIL, 0.001);
    const crossed = run(inductionModel, { ...COIL, sensorLead: -1 }, 0.001);
    const at = right.length >> 1;
    expect(crossed[at]!.emf).toBe(-right[at]!.emf!);
    expect(crossed[at]!.current).toBe(right[at]!.current);
    const last = crossed.at(-1)!;
    expect(last.firstPeak).toBeCloseTo(PEAK, 12); // north first would read −PEAK
    expect(last.secondPeak).toBeCloseTo(-PEAK, 12);
    expect(last.peakEmf).toBeCloseTo(PEAK, 12);
    expect(inductionModel.predict?.({ ...COIL, sensorLead: -1 }).firstPeak).toBeCloseTo(-PEAK, 12);
  });

  it('leads not clipped, or the sensor not in channel A: the logger records nothing; the needle still kicks', () => {
    for (const wrong of [{ sensorLead: 0 }, { loggerLead: 0 }, { loggerLead: -1 }]) {
      const seen = run(inductionModel, { ...COIL, ...wrong }, 0.001);
      const last = seen.at(-1)!;
      expect(
        seen.every((s) => s.emf === 0),
        JSON.stringify(wrong),
      ).toBe(true);
      for (const nothing of [last.firstPeak, last.secondPeak, last.peakEmf]) {
        expect(Math.abs(nothing!)).toBe(0);
      }
      // The galvanometer's top: PEAK/R = 0.26985/50 = 5.397 mA.
      expect(Math.max(...seen.map((s) => Math.abs(s.current!)))).toBeCloseTo(PEAK / 50, 5);
    }
    const state = new Float64Array(inductionModel.variables.length);
    expect(() => inductionModel.init({ ...COIL, sensorLead: 2 }, state)).toThrow(/sensorLead/);
  });
});
