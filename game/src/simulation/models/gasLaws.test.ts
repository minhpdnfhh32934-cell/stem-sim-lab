import { describe, expect, it } from 'vitest';
import type { SimulationModel } from '../SimulationModel';
import { boyleModel, charlesModel } from './gasLaws';

// Gas laws: p·V constant along the whole squeeze, L ∝ T in kelvin, the line's zero at −273.15 °C,
// the refusals.

function end(model: SimulationModel, inputs: Record<string, number>) {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  const seen: Record<string, number>[] = [];
  for (let i = 0; i < 100000 && !model.isComplete?.(state, inputs); i++) {
    model.step(state, 0.05, inputs);
    seen.push(Object.fromEntries(model.variables.map((v, k) => [v, state[k] ?? NaN])));
  }
  return seen;
}

const SYRINGE = { startVolume: 60e-6, endVolume: 30e-6, atmosphericPressure: 101325, duration: 10 };

describe("Boyle's law", () => {
  it('halving the volume doubles the pressure: 60 mL to 30 mL from 101 325 Pa reads 202 650 Pa', () => {
    const run = end(boyleModel, SYRINGE);
    const last = run.at(-1)!;
    expect(last.volume).toBeCloseTo(30e-6, 15);
    expect(last.pressure).toBeCloseTo(202650, 6);
    for (const s of run) expect(s.pressureVolume).toBeCloseTo(101325 * 60e-6, 9);
    expect(boyleModel.predict?.(SYRINGE).pressureVolume).toBeCloseTo(6.0795, 9);
  });

  it('p against 1/V is a line through the origin of slope p0·V0', () => {
    for (const V of [50e-6, 40e-6, 25e-6]) {
      const last = end(boyleModel, { ...SYRINGE, endVolume: V }).at(-1)!;
      expect(last.pressure! / last.inverseVolume!).toBeCloseTo(101325 * 60e-6, 9);
    }
  });

  it('refuses a squeeze past the gauge', () => {
    const state = new Float64Array(boyleModel.variables.length);
    expect(() => boyleModel.init({ ...SYRINGE, endVolume: 15e-6 }, state)).toThrow(/300 kPa/);
  });
});

const BATH = {
  bathTemperature: 80,
  startTemperature: 20,
  startLength: 0.1,
  heatingRate: 0.05,
  timeLapse: 100,
};

describe("Charles's law", () => {
  it('heated from 20 °C to 80 °C, a 10 cm column grows to 10·353.15/293.15 = 12.047 cm', () => {
    const last = end(charlesModel, BATH).at(-1)!;
    expect(last.temperature).toBeCloseTo(80, 12);
    expect(last.length).toBeCloseTo((0.1 * 353.15) / 293.15, 12);
    expect(last.labTime).toBeCloseTo(1200, 9); // 60 K at 0.05 K/s
  });

  it('L against t is one line reaching zero at −273.15 °C, cooling too', () => {
    const p = charlesModel.predict?.(BATH) ?? {};
    for (const t of [0, 40, 95]) {
      const last = end(charlesModel, { ...BATH, bathTemperature: t }).at(-1)!;
      expect(last.length).toBeCloseTo(
        (p.lengthAtZeroCelsius ?? NaN) + (p.lengthPerKelvin ?? NaN) * t,
        12,
      );
    }
    expect(-(p.lengthAtZeroCelsius ?? NaN) / (p.lengthPerKelvin ?? NaN)).toBeCloseTo(-273.15, 9);
  });

  it('refuses a bath water cannot be', () => {
    const state = new Float64Array(charlesModel.variables.length);
    expect(() => charlesModel.init({ ...BATH, bathTemperature: 120 }, state)).toThrow(/water bath/);
  });
});

// Phase N8d: the apparatus set up wrong runs wrong.
describe("Boyle's law with a loose tube", () => {
  // Pushed 60 mL → 30 mL in 10 s: r = 3·10⁻⁶ m³/s, the leak a = 1.5·10⁻⁶, q = a/r = 0.5, V/V0 = 0.5:
  // p = p0·(q − (V/V0)^(q−1))/(q − 1) = p0·(0.5 − 0.5^−0.5)/(−0.5) = p0·1.828427 = 185 265 Pa
  // against the law's 202 650; p·V = 185 265·30·10⁻⁶ = 5.558 J against p0·V0 = 6.0795 J (8.6 % less).
  it('leaks: 185 265 Pa at 30 mL, not 202 650, and p·V falls to 5.558 J', () => {
    const inputs = { ...SYRINGE, tubeSealed: 0 };
    const run = end(boyleModel, inputs);
    const last = run.at(-1)!;
    expect(last.pressure).toBeCloseTo(101325 * 1.828427, -1);
    expect(last.pressureVolume).toBeCloseTo(101325 * 1.828427 * 30e-6, 2);
    expect(last.pressureVolume).toBeLessThan(101325 * 60e-6 * 0.92);
    // It falls steadily away from the law along the squeeze (the start is at p0·V0 still).
    const pv = run.map((s) => s.pressureVolume!);
    for (let i = 1; i < pv.length; i++) expect(pv[i]!).toBeLessThan(pv[i - 1]!);
    // The theory is the law's: the leak is a departure from it.
    expect(boyleModel.predict?.(inputs).pressure).toBeCloseTo(202650, 6);
  });

  // At q = 1 (r = 1.5·10⁻⁶: 60 → 45 mL) the limit: p = p0·(1 − ln(45/60)) = p0·1.287682 = 130 475 Pa.
  it('at q = 1 (60 to 45 mL) the limit holds: 130 475 Pa', () => {
    const last = end(boyleModel, { ...SYRINGE, endVolume: 45e-6, tubeSealed: 0 }).at(-1)!;
    expect(last.pressure).toBeCloseTo(101325 * 1.287682, -1);
  });

  // Drawn out 40 → 60 mL (r = −2·10⁻⁶, q = −0.75, V/V0 = 1.5): air leaks in, so the pressure falls
  // less than the law's 67 550 Pa: 1.5^−1.75 = e^−0.70956 = 0.491859, so
  // p = p0·(−0.75 − 0.491859)/(−1.75) = p0·0.709634 = 71 904 Pa.
  it('drawn out, air leaks in: 71 904 Pa, above the law’s 67 550 Pa', () => {
    const last = end(boyleModel, {
      ...SYRINGE,
      startVolume: 40e-6,
      endVolume: 60e-6,
      tubeSealed: 0,
    }).at(-1)!;
    expect(last.pressure).toBeCloseTo(101325 * 0.709634, -1);
    expect(last.pressure).toBeGreaterThan((101325 * 40) / 60);
  });

  it('with the volume unchanged nothing is above the room’s pressure: no leak, 101 325 Pa', () => {
    const last = end(boyleModel, { ...SYRINGE, endVolume: 60e-6, tubeSealed: 0 }).at(-1)!;
    expect(last.pressure).toBe(101325);
  });

  it('sealed, as it should be, is the law exactly; a tube neither on nor off is refused', () => {
    expect(end(boyleModel, { ...SYRINGE, tubeSealed: 1 }).at(-1)!.pressure).toBeCloseTo(202650, 6);
    const state = new Float64Array(boyleModel.variables.length);
    expect(() => boyleModel.init({ ...SYRINGE, tubeSealed: 0.5 }, state)).toThrow(/tubeSealed/);
  });
});

describe("Charles's law set up wrong", () => {
  // Ruler 0 at 4 mm off the foot: it reads L + 0.004 m, the slope s = L0/(t0 + 273.15) = 3.4113·10⁻⁴
  // m/K is unchanged, the line meets 0 at −273.15 − z/s = −273.15 − 0.004·293.15/0.1 = −284.876 °C.
  it('a ruler 4 mm off reads every length 4 mm over; the line meets 0 at −284.9 °C, not −273.15', () => {
    const at = (t: number) =>
      end(charlesModel, { ...BATH, bathTemperature: t, rulerZero: 0.004 }).at(-1)!;
    const [cold, hot] = [at(0), at(80)];
    expect(hot.length).toBeCloseTo((0.1 * 353.15) / 293.15, 12); // the bead is where it was
    expect(hot.lengthRead).toBeCloseTo((0.1 * 353.15) / 293.15 + 0.004, 12);
    const slope = (hot.lengthRead! - cold.lengthRead!) / 80;
    expect(slope).toBeCloseTo(0.1 / 293.15, 12);
    // The read line L = a + s·t (a its value at 0 °C) meets 0 at t = −a/s.
    expect(-cold.lengthRead! / slope).toBeCloseTo(-284.876, 2);
    // The theory is the true column's.
    expect(charlesModel.predict?.({ ...BATH, rulerZero: 0.004 }).absoluteZero).toBe(-273.15);
  });

  // The probe out: the plate heats on for the run's 20 minutes, 0.05 K/s·1200 s = 60 K, to 80 °C
  // (not the 60 °C set): L = 0.1·353.15/293.15 = 12.047 cm.
  it('the thermostat’s probe out of the water: the bath is taken to 80 °C, not the 60 °C set', () => {
    const inputs = { ...BATH, bathTemperature: 60, probeIn: 0 };
    const last = end(charlesModel, inputs).at(-1)!;
    expect(last.temperature).toBeCloseTo(80, 12);
    expect(last.length).toBeCloseTo((0.1 * 353.15) / 293.15, 12);
    expect(last.labTime).toBeCloseTo(1200, 9); // 60 K at 0.05 K/s
    expect(charlesModel.predict?.(inputs).temperature).toBe(80);
  });

  // The plate not plugged in: nothing heats, the column stays at 10 cm and 20 °C; the ice jacket
  // (0 °C) needs no plate: L = 0.1·273.15/293.15 = 9.318 cm.
  it('the plate not plugged into the thermostat: the bath stays at 20 °C, the column at 10 cm', () => {
    const last = end(charlesModel, { ...BATH, bathTemperature: 60, plateLead: 0 }).at(-1)!;
    expect(last.temperature).toBe(20);
    expect(last.length).toBeCloseTo(0.1, 12);
    // Out beats the probe: nothing heats whatever the probe sees.
    const both = end(charlesModel, { ...BATH, plateLead: 0, probeIn: 0 }).at(-1)!;
    expect(both.temperature).toBe(20);
    for (const lead of [{ plateLead: 0 }, { probeIn: 0 }]) {
      const ice = end(charlesModel, { ...BATH, bathTemperature: 0, ...lead }).at(-1)!;
      expect(ice.temperature).toBeCloseTo(0, 12);
      expect(ice.length).toBeCloseTo((0.1 * 273.15) / 293.15, 12);
    }
  });

  it('refuses a setup input it cannot take', () => {
    const state = new Float64Array(charlesModel.variables.length);
    expect(() => charlesModel.init({ ...BATH, probeIn: 2 }, state)).toThrow(/probeIn/);
    expect(() => charlesModel.init({ ...BATH, rulerZero: NaN }, state)).toThrow(/rulerZero/);
  });
});
