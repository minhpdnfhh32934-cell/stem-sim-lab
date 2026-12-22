import { describe, expect, it } from 'vitest';
import { energyTrackModel as model } from './energy';

/**
 * Phase N8d: the energy track's wrong setups run wrong — a gate off its mark, a lead not plugged in
 * or in the other socket — by hand-computed numbers. No rolling resistance and no air (except where
 * a test says so): then v² = 2g(h − y) at height y exactly, and on a straight ramp, which the
 * flag crosses at constant deceleration, the mean speed over the flag w is (v₁ + v₂)/2.
 */
const at = (name: string) => model.variables.indexOf(name);
const G = 9.81;

const inputsOf = (change: Record<string, number> = {}): Record<string, number> => ({
  releaseHeight: 0.2,
  mass: 0.5,
  sailArea: 0,
  gravity: G,
  rampAngle: 30,
  arcRadius: 0.3,
  flatLength: 0.3,
  rampLength: 0.72,
  flagWidth: 0.025,
  gateHeight: 0.06,
  rollingResistance: 0,
  cartDragArea: 0.005,
  sailDragCoefficient: 1.17,
  airDensity: 0,
  ...change,
});

function run(inputs: Record<string, number>) {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  for (let i = 0; i < 1e6 && !model.isComplete!(state, inputs); i++)
    model.step(state, 0.001, inputs);
  return (name: string) => state[at(name)]!;
}

describe('energy track setup mistakes', () => {
  it('as it should be: no setup input means every gate and lead right', () => {
    const plain = run(inputsOf());
    const right = run(inputsOf({ gateAOffset: 0, gateBRise: 0, gateALead: 1, gateBLead: 1 }));
    for (const name of ['gateTimeA', 'speedA', 'kineticA', 'gateTimeB', 'speedB', 'energyB']) {
      expect(right(name)).toBe(plain(name));
      expect(plain(name)).toBeGreaterThan(0);
    }
  });

  it('gate B 0.01 m above its mark: timed there, but its energy worked out from the mark', () => {
    // The beam is at 0.06 + 0.01 = 0.07 m; the flag (0.025 m along the 30° ramp) spans heights
    // 0.07 ∓ 0.0125·sin 30° = 0.06375 and 0.07625 m. Lossless, h = 0.2 m:
    // v₁² = 2·9.81·(0.2 − 0.06375) = 2.673225 (v₁ = 1.635 m/s), v₂² = 2·9.81·0.12375 = 2.427975,
    // mean speed v̄ = (v₁ + v₂)/2 ≈ 1.5966 m/s, Δt = w/v̄. The timer works E_B out as
    // m·(g·0.06 + ½v̄²), the true energy there being m·(g·0.07 + ½v̄²): the reading is short by
    // m·g·0.01 = 0.5 × 9.81 × 0.01 = 0.04905 J, exactly.
    const v1 = Math.sqrt(2 * G * (0.2 - 0.06375));
    const v2 = Math.sqrt(2 * G * (0.2 - 0.07625));
    expect(v1).toBeCloseTo(1.635, 12);
    const mean = (v1 + v2) / 2;
    const wrong = run(inputsOf({ gateBRise: 0.01 }));
    expect(wrong('speedB')).toBeCloseTo(mean, 9);
    expect(wrong('gateTimeB')).toBeCloseTo(0.025 / mean, 10);
    expect(wrong('energyB')).toBeCloseTo(0.5 * (G * 0.06 + 0.5 * mean * mean), 9);
    const truth = model.predict!(inputsOf({ gateBRise: 0.01 })).energyB!;
    expect(truth).toBeCloseTo(0.5 * (G * 0.07 + 0.5 * mean * mean), 9);
    expect(truth - wrong('energyB')).toBeCloseTo(0.04905, 9);
    // On its mark the reading and the theory agree, and B is timed lower down (a faster flag).
    const right = run(inputsOf());
    expect(right('energyB')).toBeCloseTo(model.predict!(inputsOf()).energyB!, 8);
    expect(right('speedB')).toBeGreaterThan(wrong('speedB'));
  });

  it('gate A 0.02 m past its mark on a rolling-resistance track: slower by 2μg·0.02 in v²', () => {
    // Without air, on the flat dv²/ds = −2μg, so the flag's entry speed v₁ has v₁² lower by
    // 2·0.003·9.81·0.02 = 0.0011772 m²/s², and v₂² = v₁² − 2μg·w = v₁² − 0.0014715 across the flag.
    // The reading is the mean v̄ = (v₁ + v₂)/2, so from the on-mark v̄₀: v₁ = v̄₀ + c/(4v̄₀).
    const mu = { rollingResistance: 0.003 };
    const c = 2 * 0.003 * G * 0.025;
    const base = run(inputsOf(mu));
    const v0 = base('speedA');
    const u0 = (v0 + c / (4 * v0)) ** 2;
    const u1 = u0 - 2 * 0.003 * G * 0.02;
    const expected = (Math.sqrt(u1) + Math.sqrt(u1 - c)) / 2;
    const off = run(inputsOf({ ...mu, gateAOffset: 0.02 }));
    expect(off('speedA')).toBeLessThan(v0);
    expect(off('speedA')).toBeCloseTo(expected, 9);
    expect(off('gateTimeA')).toBeCloseTo(0.025 / expected, 10);
    expect(off('gateTimeA')).toBeCloseTo(
      model.predict!(inputsOf({ ...mu, gateAOffset: 0.02 })).gateTimeA!,
      8,
    );
    // The other way (before the mark) is faster by the same amount.
    const before = run(inputsOf({ ...mu, gateAOffset: -0.02 }));
    const u2 = u0 + 2 * 0.003 * G * 0.02;
    expect(before('speedA')).toBeCloseTo((Math.sqrt(u2) + Math.sqrt(u2 - c)) / 2, 9);
    // Lossless, anywhere on the flat gives √(2gh): the mark does not matter.
    expect(run(inputsOf({ gateAOffset: 0.02 }))('speedA')).toBeCloseTo(Math.sqrt(2 * G * 0.2), 9);
  });

  it('a lead not plugged in leaves its socket showing nothing; the other gate still reads', () => {
    const right = run(inputsOf());
    const noA = run(inputsOf({ gateALead: 0 }));
    for (const name of ['gateTimeA', 'speedA', 'kineticA']) expect(noA(name)).toBe(0);
    expect(noA('gateTimeB')).toBe(right('gateTimeB'));
    expect(noA('energyB')).toBe(right('energyB'));
    const noB = run(inputsOf({ gateBLead: 0 }));
    for (const name of ['gateTimeB', 'speedB', 'energyB']) expect(noB(name)).toBe(0);
    expect(noB('speedA')).toBe(right('speedA'));
    // The gate's own beam (its LED) still ran: the run is the same, only the reading is lost.
    expect(noA('stopped')).toBe(1);
    expect(noA('mechanicalEnergy')).toBe(right('mechanicalEnergy'));
  });

  it('both leads in the other gate’s socket: A shows gate B and B shows gate A', () => {
    // Socket A times gate B's flag: Δt_A = Δt of gate B, socket B times gate A's. The energies are
    // worked out as if socket A were gate A and socket B gate B (h_B = 0.06 m):
    // E_B reads m·g·0.06 + ½m(w/Δt_A)².
    const right = run(inputsOf());
    const crossed = run(inputsOf({ gateALead: -1, gateBLead: -1 }));
    expect(crossed('gateTimeA')).toBe(right('gateTimeB'));
    expect(crossed('speedA')).toBe(right('speedB'));
    expect(crossed('kineticA')).toBeCloseTo(0.5 * 0.5 * right('speedB') ** 2, 12);
    expect(crossed('gateTimeB')).toBe(right('gateTimeA'));
    expect(crossed('speedB')).toBe(right('speedA'));
    expect(crossed('energyB')).toBeCloseTo(0.5 * (G * 0.06 + 0.5 * right('speedA') ** 2), 12);
    // Gate A is at the bottom, so its speed is the greater: the "kinetic energy at A" now reads less.
    expect(crossed('kineticA')).toBeLessThan(right('kineticA'));
  });

  it('one lead crossed: the first plugged in (gate A’s) holds the socket, the other finds no room', () => {
    const right = run(inputsOf());
    // A's lead in socket B and B's in socket B: A's holds it; socket A stays empty.
    const aInB = run(inputsOf({ gateALead: -1, gateBLead: 1 }));
    expect(aInB('gateTimeA')).toBe(0);
    expect(aInB('speedB')).toBe(right('speedA'));
    // B's lead in socket A and A's in socket A: A's holds it; socket B stays empty.
    const bInA = run(inputsOf({ gateALead: 1, gateBLead: -1 }));
    expect(bInA('gateTimeA')).toBe(right('gateTimeA'));
    expect(bInA('gateTimeB')).toBe(0);
    // B's lead into socket A with A's unplugged: socket A shows gate B.
    const alone = run(inputsOf({ gateALead: 0, gateBLead: -1 }));
    expect(alone('speedA')).toBe(right('speedB'));
    expect(alone('gateTimeB')).toBe(0);
  });

  it('refuses setups the track cannot show, with the reason', () => {
    const refuse = (change: Record<string, number>, reason: RegExp) =>
      expect(() => model.init(inputsOf(change), new Float64Array(model.variables.length))).toThrow(
        reason,
      );
    refuse({ gateALead: 2 }, /gateALead/);
    refuse({ gateBLead: 0.5 }, /gateBLead/);
    refuse({ gateAOffset: Number.NaN }, /gateAOffset/);
    refuse({ gateAOffset: 0.14 }, /level section/); // 0.14 + 0.0125 > the flat's half, 0.15
    refuse({ gateBRise: -0.02 }, /far ramp/); // 0.04 m is below the arc's top, 0.0402 m
    refuse({ gateBRise: Number.POSITIVE_INFINITY }, /gateBRise/);
  });
});
