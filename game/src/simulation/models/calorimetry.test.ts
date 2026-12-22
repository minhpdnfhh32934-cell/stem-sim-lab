import { describe, expect, it } from 'vitest';
import type { SimulationModel } from '../SimulationModel';
import { CALORIMETRY, latentHeatModel, specificHeatModel } from './calorimetry';

// Calorimetry: the heating curve against Newton's cooling solved by hand and by small steps, c and
// λ recovered as the practicals work them, the refusals.

function at(model: SimulationModel, inputs: Record<string, number>, t: number) {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  const lapse = inputs.timeLapse ?? 1;
  let left = t / lapse;
  while (left > 1e-12) {
    const took = model.step(state, Math.min(left, 0.05), inputs);
    if (took === 0) break;
    left -= took;
  }
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

const HEAT = {
  power: 40,
  waterMass: 0.2,
  heatingTime: 300,
  roomTemperature: 20,
  calorimeterCapacity: 45,
  lossCoefficient: 0.1,
  timeLapse: 30,
};

describe('specific heat with a joulemeter', () => {
  it('without loss, ΔT = P·t/(m·c + C): 12 000 J into 881.2 J/K is 13.62 K, and c comes back exactly', () => {
    const end = at(specificHeatModel, { ...HEAT, lossCoefficient: 0 }, 300);
    expect(end.energy).toBeCloseTo(12000, 9);
    expect(end.temperatureRise).toBeCloseTo(12000 / (0.2 * 4181 + 45), 9);
    expect(end.specificHeatSeen).toBeCloseTo(CALORIMETRY.waterSpecificHeat, 6);
  });

  it('with loss, T follows (m·c + C)·dT/dt = P − k·(T − T0), and c worked without it comes out high', () => {
    // The ODE by small Euler steps against the closed form.
    let T = 20;
    const cap = 0.2 * 4181 + 45;
    for (let i = 0; i < 300000; i++) T += ((40 - 0.1 * (T - 20)) / cap) * 0.001;
    const end = at(specificHeatModel, HEAT, 300);
    expect(end.temperature).toBeCloseTo(T, 4);
    expect(end.temperatureRise).toBeLessThan(12000 / cap);
    expect(end.specificHeatSeen).toBeGreaterThan(4181);
    expect(end.specificHeatSeen).toBeLessThan(4181 * 1.03); // a few per cent high, not more
    const p = specificHeatModel.predict?.(HEAT) ?? {};
    expect(p.temperatureRise).toBeCloseTo(end.temperatureRise ?? NaN, 9);
    expect(p.specificHeat).toBe(4181);
  });

  it('stops on the heating time, in lab time', () => {
    const end = at(specificHeatModel, HEAT, 1000);
    expect(end.labTime).toBe(300);
    const state = new Float64Array(specificHeatModel.variables.length);
    specificHeatModel.init(HEAT, state);
    expect(specificHeatModel.step(state, 100, HEAT)).toBeCloseTo(10, 12); // 300 s at 30× = 10 s
  });

  it('refuses a run that would boil the water, and inputs it cannot take', () => {
    const state = new Float64Array(specificHeatModel.variables.length);
    expect(() =>
      specificHeatModel.init({ ...HEAT, power: 200, waterMass: 0.05, heatingTime: 3000 }, state),
    ).toThrow(/boil/);
    expect(() => specificHeatModel.init({ ...HEAT, waterMass: 0 }, state)).toThrow(/waterMass/);
  });
});

// Phase N8d: the apparatus set up wrong runs wrong. 60 W into 0.1 kg of water (C = 45 J/K,
// k = 0.1 W/K, T0 = 20 °C) for 300 s: m·c + C = 0.1·4181 + 45 = 463.1 J/K, E = 60·300 = 18 000 J.
const WRONG = { ...HEAT, power: 60, waterMass: 0.1 };
const CAPACITY = 463.1;

describe('specific heat set up wrong', () => {
  // Right: ΔT = (P/k)·(1 − e^(−k·t/(m·c + C))) = 600·(1 − e^(−30/463.1)) = 600·0.062727 = 37.636 K,
  // c = (18 000/37.636 − 45)/0.1 = (478.26 − 45)/0.1 = 4332.6 J/(kg·K).
  it('right: 37.64 K and c = 4333 J/(kg·K), the theory the same', () => {
    const end = at(specificHeatModel, WRONG, 300);
    expect(end.temperatureRise).toBeCloseTo(37.636, 2);
    expect(end.specificHeatSeen).toBeCloseTo(4332.6, 0);
    const p = specificHeatModel.predict?.(WRONG) ?? {};
    expect(p.temperatureRise).toBeCloseTo(end.temperatureRise ?? NaN, 9);
    expect(p.energy).toBe(18000);
  });

  // A knob left 1.5 turns under (100 J a turn): the count starts at −150 J, ends at 17 850 J;
  // the water warmed as before, c = (17 850/37.636 − 45)/0.1 = (474.27 − 45)/0.1 = 4292.7.
  it('the joulemeter not zeroed reads its zero on top, also before the run; the water is unchanged', () => {
    const inputs = { ...WRONG, joulemeterZero: -150 };
    const state = new Float64Array(specificHeatModel.variables.length);
    specificHeatModel.init(inputs, state);
    expect(state[specificHeatModel.variables.indexOf('energy')]).toBe(-150);
    const end = at(specificHeatModel, inputs, 300);
    expect(end.energy).toBeCloseTo(17850, 6);
    expect(end.temperatureRise).toBeCloseTo(37.636, 2);
    expect(end.specificHeatSeen).toBeCloseTo(4292.7, 0);
    // The theory is the heater's: 18 000 J, so the reading differs from it by the zero.
    expect(specificHeatModel.predict?.(inputs).energy).toBe(18000);
  });

  // Turned round: it counts −18 000 J; c = (−18 000/37.636 − 45)/0.1 = −5232.6.
  it('the joulemeter turned round counts the energy negative; the water still warms', () => {
    const end = at(specificHeatModel, { ...WRONG, joulemeterReversed: 1 }, 300);
    expect(end.energy).toBeCloseTo(-18000, 6);
    expect(end.temperatureRise).toBeCloseTo(37.636, 2);
    expect(end.specificHeatSeen).toBeCloseTo(-5232.6, 0);
  });

  // Either lead out: nothing reaches the heater — E = 0, ΔT = 0, the water stays at 20 °C.
  it.each(['heaterLead', 'supplyLead'])(
    '%s out: the heater gets nothing, the joulemeter counts 0',
    (lead) => {
      const end = at(specificHeatModel, { ...WRONG, [lead]: 0 }, 300);
      expect(end.energy).toBe(0);
      expect(end.temperatureRise).toBe(0);
      expect(end.temperature).toBe(20);
      expect(end.specificHeatSeen).toBe(0);
      const p = specificHeatModel.predict?.({ ...WRONG, [lead]: 0 }) ?? {};
      expect([p.energy, p.temperatureRise, p.lossFreeRise]).toEqual([0, 0, 0]);
    },
  );

  // Lid off: k = 4·0.1 = 0.4 W/K, ΔT = (60/0.4)·(1 − e^(−0.4·300/463.1)) = 150·(1 − e^(−0.25912))
  // = 150·0.228271 = 34.241 K: 3.4 K under the right 37.636 K, so c comes out higher still:
  // (18 000/34.241 − 45)/0.1 = (525.69 − 45)/0.1 = 4806.9.
  it('the lid off loses heat four times as fast: 34.24 K instead of 37.64 K, c seen higher', () => {
    const inputs = { ...WRONG, lidOn: 0 };
    const end = at(specificHeatModel, inputs, 300);
    expect(end.temperatureRise).toBeCloseTo(34.241, 2);
    expect(end.energy).toBeCloseTo(18000, 6);
    expect(end.specificHeatSeen).toBeCloseTo(4806.9, 0);
    expect(specificHeatModel.predict?.(inputs).temperatureRise).toBeCloseTo(34.241, 2);
    expect(CAPACITY).toBeCloseTo(0.1 * 4181 + 45, 9);
  });

  it('refuses a setup input it cannot take', () => {
    const state = new Float64Array(specificHeatModel.variables.length);
    expect(() => specificHeatModel.init({ ...WRONG, lidOn: 2 }, state)).toThrow(/lidOn/);
    expect(() => specificHeatModel.init({ ...WRONG, heaterLead: -1 }, state)).toThrow(/heaterLead/);
    expect(() => specificHeatModel.init({ ...WRONG, joulemeterZero: NaN }, state)).toThrow(
      /joulemeterZero/,
    );
  });
});

const MELT = { power: 36, heatingTime: 240, roomHeatGain: 1.5, iceMass: 0.3, timeLapse: 24 };

describe('latent heat of fusion with a control funnel', () => {
  it('melts (P + P_room)·t/λ and P_room·t/λ: 26.98 g and 1.08 g, and λ comes back from the difference', () => {
    const end = at(latentHeatModel, MELT, 240);
    expect(end.meltHeated).toBeCloseTo((37.5 * 240) / 333600, 12);
    expect(end.meltControl).toBeCloseTo((1.5 * 240) / 333600, 12);
    expect(end.latentHeatSeen).toBeCloseTo(333600, 6);
    expect(end.latentHeatUncorrected).toBeCloseTo((36 / 37.5) * 333600, 6); // 4 % low
  });

  it('agrees with its theory, and with no room heat the control stays dry', () => {
    const p = latentHeatModel.predict?.(MELT) ?? {};
    expect(p.meltHeated).toBeCloseTo(at(latentHeatModel, MELT, 240).meltHeated ?? NaN, 12);
    expect(p.latentHeat).toBe(333600);
    expect(at(latentHeatModel, { ...MELT, roomHeatGain: 0 }, 240).meltControl).toBe(0);
  });

  it('refuses melting more ice than the funnel holds', () => {
    const state = new Float64Array(latentHeatModel.variables.length);
    expect(() => latentHeatModel.init({ ...MELT, power: 200, heatingTime: 3600 }, state)).toThrow(
      /more than/,
    );
  });
});

describe('latent heat set up wrong', () => {
  // 36 W for 240 s: E = 8640 J. Right: m₁ = 37.5·240/333 600 = 26.978 g, m₂ = 1.5·240/333 600 =
  // 1.079 g, m₁ − m₂ = 8640/333 600 = 25.899 g, λ = 8640/0.025899 = 333 600 J/kg.
  // A joulemeter that starts +200 J over reads 8840 J: λ = 333 600·8840/8640 = 341 322 J/kg.
  it('the joulemeter not zeroed: λ = E_read/(m₁ − m₂) = 341 322 J/kg, the melt unchanged', () => {
    const inputs = { ...MELT, joulemeterZero: 200 };
    const end = at(latentHeatModel, inputs, 240);
    expect(end.energy).toBeCloseTo(8840, 6);
    expect(end.meltHeated).toBeCloseTo(0.026978, 6);
    expect(end.meltByHeater).toBeCloseTo(0.025899, 6);
    expect(end.latentHeatSeen).toBeCloseTo((333600 * 221) / 216, 3);
    expect(latentHeatModel.predict?.(inputs).energy).toBe(8640);
  });

  // Turned round: E reads −8640 J, λ comes out −333 600 J/kg.
  it('the joulemeter turned round counts negative: λ = −333 600 J/kg', () => {
    const end = at(latentHeatModel, { ...MELT, joulemeterReversed: 1 }, 240);
    expect(end.energy).toBeCloseTo(-8640, 6);
    expect(end.meltByHeater).toBeCloseTo(8640 / 333600, 9);
    expect(end.latentHeatSeen).toBeCloseTo(-333600, 3);
  });

  // A lead out: the heater gives the ice nothing, both funnels melt P_room·t/λ = 1.079 g, m₁ − m₂
  // = 0, the joulemeter reads 0, and λ cannot be worked out (0, as before any melt).
  it.each(['heaterLead', 'supplyLead'])(
    '%s out: both funnels melt alike and λ cannot be found',
    (lead) => {
      const inputs = { ...MELT, [lead]: 0 };
      const end = at(latentHeatModel, inputs, 240);
      expect(end.energy).toBe(0);
      expect(end.meltHeated).toBeCloseTo((1.5 * 240) / 333600, 12);
      expect(end.meltHeated).toBe(end.meltControl);
      expect(end.meltByHeater).toBe(0);
      expect(end.latentHeatSeen).toBe(0);
      expect(latentHeatModel.predict?.(inputs).energy).toBe(0);
    },
  );

  // The heater standing out of the ice: 15 % of its 36 W warms the air; 30.6 W reach the ice.
  // m₁ = (30.6 + 1.5)·240/333 600 = 23.094 g, m₁ − m₂ = 30.6·240/333 600 = 22.014 g, E still 8640 J:
  // λ = 8640/0.022014 = 333 600/0.85 = 392 471 J/kg, 17.6 % too high.
  it('the heater not pushed into the ice: λ comes out 1/0.85 too high, 392 471 J/kg', () => {
    const inputs = { ...MELT, heaterBuried: 0 };
    const end = at(latentHeatModel, inputs, 240);
    expect(end.energy).toBeCloseTo(8640, 6);
    expect(end.meltHeated).toBeCloseTo(0.023094, 6);
    expect(end.meltByHeater).toBeCloseTo(0.022014, 6);
    expect(end.latentHeatSeen).toBeCloseTo(333600 / 0.85, 3);
    expect(latentHeatModel.predict?.(inputs).meltByHeater).toBeCloseTo(0.022014, 6);
  });

  it('refuses a setup input it cannot take', () => {
    const state = new Float64Array(latentHeatModel.variables.length);
    expect(() => latentHeatModel.init({ ...MELT, heaterBuried: 0.5 }, state)).toThrow(
      /heaterBuried/,
    );
  });
});
