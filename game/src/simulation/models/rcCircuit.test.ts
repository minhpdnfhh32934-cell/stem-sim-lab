import { describe, expect, it } from 'vitest';
import { rcCircuitModel as model } from './rcCircuit';

// RC charging and discharging: τ = RC worked out by hand, 63 % at one τ, the current's sign, the
// switch-over at 5τ, the refusals.

const INPUTS = { supply: 6, resistance: 1000, capacitance: 0.001 };

function at(inputs: Record<string, number>, t: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  let left = t;
  while (left > 1e-12) left -= model.step(state, left, inputs);
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

describe('RC circuit', () => {
  it('has τ = RC = 1 kΩ × 1000 µF = 1 s, and starts at E/R = 6 mA', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.timeConstant).toBeCloseTo(1, 12);
    expect(p.peakCurrent).toBeCloseTo(0.006, 12);
    expect(p.halfTime).toBeCloseTo(Math.LN2, 12);
    expect(at(INPUTS, 0).current).toBeCloseTo(0.006, 12);
  });

  it('charges to 63 % of E at one τ, and to 99.3 % at 5τ', () => {
    expect(at(INPUTS, 1).voltage).toBeCloseTo(6 * (1 - Math.exp(-1)), 12); // 3.79 V
    expect(at(INPUTS, 1).timeConstantSeen).toBeCloseTo(1, 12);
    expect(at(INPUTS, 0.5).timeConstantSeen).toBe(0);
    expect(at(INPUTS, 4.99).voltage).toBeGreaterThan(5.95);
  });

  it('discharges after 5τ through the same R, the current reversed, to 37 % one τ later', () => {
    const top = 6 * (1 - Math.exp(-5));
    const later = at(INPUTS, 6);
    expect(later.switchPosition).toBe(-1);
    expect(later.voltage).toBeCloseTo(top * Math.exp(-1), 12);
    expect(later.current).toBeCloseTo(-(top * Math.exp(-1)) / 1000, 12);
    expect(at(INPUTS, 10).clock).toBe(10);
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, resistance: 100000 }, state)).toThrow(/too long/);
    expect(() => model.init({ ...INPUTS, supply: 0 }, state)).toThrow(/supply/);
  });
});

// Phase N8d: the capacitor as the hand set it up.
describe('RC circuit set up wrong (Phase N8d)', () => {
  // E = 6 V, R = 1 kΩ, C = 1000 µF: τ = 1 s. A run stopped halfway left U_0 = 2 V on it.
  const LEFT = { ...INPUTS, startVoltage: 2 };

  it('a capacitor not discharged starts from U_0: first current (E − U_0)/R = 4 mA', () => {
    // I_0 = (6 − 2)/1000 = 4 mA, not 6 mA.
    expect(at(LEFT, 0).voltage).toBe(2);
    expect(at(LEFT, 0).current).toBeCloseTo(0.004, 12);
    expect(at(LEFT, 0).charge).toBeCloseTo(0.001 * 2, 12); // q = C·U_C = 2 mC
    expect(model.predict?.(LEFT).peakCurrent).toBeCloseTo(0.004, 12);
  });

  it('U_C(t) = E − (E − U_0)·e^(−t/τ): 6 − 4/e = 4.5285 V after one τ, not 3.7927 V', () => {
    // 4/e = 4 × 0.367879 = 1.471518; 6 − 1.471518 = 4.528482 V.
    expect(at(LEFT, 1).voltage).toBeCloseTo(6 - 4 * Math.exp(-1), 12);
    expect(at(LEFT, 1).voltage).toBeCloseTo(4.528482, 6);
    expect(at(INPUTS, 1).voltage).toBeCloseTo(3.792723, 5); // 6 × 0.632121: the empty one's
    expect(model.predict?.(LEFT).oneTauVoltage).toBeCloseTo(4.528482, 6);
    // The switch-over at 5τ: 6 − 4e^−5 = 6 − 0.026952 = 5.973048 V, then 37 % of it a τ later.
    const top = 6 - 4 * Math.exp(-5);
    expect(at(LEFT, 6).voltage).toBeCloseTo(top * Math.exp(-1), 12);
  });

  it('the time to 63 % of E is τ·(1 + ln(1 − U_0/E)) = 0.5945 s, not τ = 1 s', () => {
    // U_0/E = 1/3: ln(2/3) = −0.405465, so 1 − 0.405465 = 0.594535 s.
    const seen = 1 + Math.log(2 / 3);
    expect(seen).toBeCloseTo(0.594535, 6);
    expect(at(LEFT, 0.59).timeConstantSeen).toBe(0);
    expect(at(LEFT, 0.6).timeConstantSeen).toBeCloseTo(seen, 12);
    expect(at(LEFT, seen).voltage).toBeCloseTo(6 * (1 - Math.exp(-1)), 9); // 3.792724 V
    // The theory's τ is still R·C: the measurement is what the mistake spoils.
    expect(model.predict?.(LEFT).timeConstant).toBeCloseTo(1, 12);
  });

  it('half of E is reached at τ·ln(2·(1 − U_0/E)) = 0.2877 s; from 63 % up the timing is at once', () => {
    // ln(2 × 2/3) = ln(4/3) = 0.287682 s.
    expect(model.predict?.(LEFT).halfTime).toBeCloseTo(Math.log(4 / 3), 12);
    // U_0 = 4 V (2/3 of E, above 63 %): already past it when the run starts.
    const high = { ...INPUTS, startVoltage: 4 };
    expect(at(high, 3).timeConstantSeen).toBe(0);
    expect(model.predict?.(high).halfTime).toBe(0);
    expect(at(high, 0).current).toBeCloseTo(0.002, 12);
  });

  it('a capacitor holding the supply’s voltage or more is refused: discharge it first', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, startVoltage: 6 }, state)).toThrow(/discharge it first/);
    expect(() => model.init({ ...INPUTS, startVoltage: 7.5 }, state)).toThrow(/discharge it first/);
    expect(() => model.init({ ...INPUTS, startVoltage: -1 }, state)).toThrow(/startVoltage/);
    expect(() => model.init({ ...INPUTS, startVoltage: Number.NaN }, state)).toThrow(
      /startVoltage/,
    );
  });

  it('a sensor the wrong way round logs the negative; the capacitor itself is unchanged', () => {
    // At t = τ = 1 s: U_C = 3.792723 V, I = (6 − 3.792723)/1000 = 2.207277 mA, q = 3.792723 mC.
    const right = at(INPUTS, 1);
    const swapped = at({ ...INPUTS, voltageSensor: -1, currentSensor: -1 }, 1);
    expect(swapped.voltage).toBeCloseTo(-3.792723, 5);
    expect(swapped.current).toBeCloseTo(-0.002207277, 8);
    expect(swapped.voltage).toBe(-(right.voltage ?? NaN));
    expect(swapped.charge).toBe(right.charge);
    expect(swapped.timeConstantSeen).toBe(right.timeConstantSeen);
    // Only one reversed: the other still logs as it should. After 5τ, discharging, a reversed current
    // sensor logs a positive current (+5.973 mA at the switch-over: U_5τ/R).
    const onlyU = at({ ...INPUTS, voltageSensor: -1 }, 1);
    expect(onlyU.current).toBe(right.current);
    const later = at({ ...INPUTS, currentSensor: -1 }, 5.0001);
    expect(later.current).toBeCloseTo((6 * (1 - Math.exp(-5))) / 1000, 5); // 5.973 mA
    expect(model.predict?.({ ...INPUTS, voltageSensor: -1 })).toEqual(model.predict?.(INPUTS));
  });

  it('the supply’s leads crossed are refused (the capacitor would be damaged); one out is refused (open loop)', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, plusLead: -1, minusLead: -1 }, state)).toThrow(
      /crossed.*damaged/,
    );
    for (const leads of [
      { plusLead: 0, minusLead: 1 },
      { plusLead: 1, minusLead: 0 },
      { plusLead: -1, minusLead: 1 }, // the red one in the − post beside the black one
      { plusLead: 1, minusLead: -1 },
      { plusLead: 0, minusLead: 0 },
    ]) {
      expect(() => model.init({ ...INPUTS, ...leads }, state), JSON.stringify(leads)).toThrow(
        /not connected.*open/,
      );
      expect(() => model.predict?.({ ...INPUTS, ...leads })).toThrow(/not connected/);
    }
    expect(() => model.init({ ...INPUTS, plusLead: 2 }, state)).toThrow(/plusLead/);
    expect(() => model.init({ ...INPUTS, voltageSensor: 0 }, state)).toThrow(/voltageSensor/);
    expect(() => model.init({ ...INPUTS, currentSensor: 2 }, state)).toThrow(/currentSensor/);
    // Both leads in their own posts is the right way: nothing changes.
    expect(at({ ...INPUTS, plusLead: 1, minusLead: 1 }, 1).voltage).toBe(at(INPUTS, 1).voltage);
  });
});
