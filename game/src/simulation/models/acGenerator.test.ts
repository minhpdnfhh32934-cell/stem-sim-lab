import { describe, expect, it } from 'vitest';
import { acGeneratorModel as model, peakEmf } from './acGenerator';

const inputs = { frequency: 2, turns: 200, field: 0.2, area: 0.01, periods: 3 };

describe('AC generator', () => {
  it('peaks at NBAω: 200 turns, 0.2 T, 100 cm², 2 Hz → 5.03 V', () => {
    expect(peakEmf(inputs)).toBeCloseTo(200 * 0.2 * 0.01 * 4 * Math.PI, 12);
    expect(peakEmf(inputs)).toBeCloseTo(5.0265, 4);
  });

  it('is minus the rate of change of the flux linkage (Faraday)', () => {
    const state = new Float64Array(model.variables.length);
    model.init(inputs, state);
    const h = 1e-6;
    for (let i = 0; i < 300; i++) {
      model.step(state, 0.001, inputs);
      const before = state[2] ?? NaN;
      const emf = state[3] ?? NaN;
      const probe = new Float64Array(state);
      model.step(probe, h, inputs);
      expect(-((probe[2] ?? NaN) - before) / h).toBeCloseTo(emf, 3);
    }
  });

  it('ends after whole turns with rms = E₀/√2 and peak E₀', () => {
    const state = new Float64Array(model.variables.length);
    model.init(inputs, state);
    let peak = 0;
    for (let i = 0; i < 100000 && !model.isComplete?.(state, inputs); i++) {
      model.step(state, 0.005, inputs);
      peak = Math.max(peak, state[3] ?? 0);
    }
    const p = model.predict!(inputs);
    expect(state[4]).toBeCloseTo(p.rms ?? NaN, 9);
    expect(peak).toBeCloseTo(p.peak ?? NaN, 3); // sampled every 5 ms: within 0.1 %
    expect(state[0]).toBeCloseTo(1.5, 12);
  });
});

// Phase N8d: the generator as the hand set it up. Base: f = 2 Hz, N = 200, B = 0.2 T, A = 0.01 m²
// (coil 0.1 m square, poles 0.12 m tall): NBA = 0.4 Wb, E₀ = NBAω = 0.4·4π = 5.0265 V.
describe('AC generator set up wrong (Phase N8d)', () => {
  const NBA = 200 * 0.2 * 0.01;
  /** Runs it to its end in 1 ms steps, from the emf and the time of its extremes. */
  const run = (extra: Record<string, number>) => {
    const all = { ...inputs, ...extra };
    const state = new Float64Array(model.variables.length);
    model.init(all, state);
    let max = -Infinity;
    let min = Infinity;
    let first = NaN;
    for (let i = 0; i < 1e6 && !model.isComplete?.(state, all); i++) {
      model.step(state, 0.001, all);
      const emf = state[3] ?? 0;
      if (Number.isNaN(first) && Math.abs(emf) > 1e-6) first = emf;
      max = Math.max(max, emf);
      min = Math.min(min, emf);
    }
    return { time: state[0] ?? NaN, rms: state[4] ?? NaN, max, min, first };
  };
  const E0 = NBA * 4 * Math.PI;

  it('set up as it should be (or the inputs 0 and 1), it is the textbook run', () => {
    const plain = run({});
    expect(
      run({ centreOffset: 0, poleOrder: 1, sensorLead: 1, loggerPlug: 1, beltTight: 1 }),
    ).toEqual(plain);
    expect(plain.max).toBeCloseTo(E0, 3);
    expect(plain.first).toBeGreaterThan(0);
  });

  it('a coil inside the pole faces cuts the whole field; off the ends of them, less', () => {
    // Poles span ±0.06 m, the coil ±0.05 m about d: wholly inside while |d| ≤ 0.01 m.
    expect(run({ centreOffset: 0.01 }).max).toBeCloseTo(E0, 3);
    // d = 0.02 m: the coil spans −0.03…0.07 m, the poles −0.06…0.06: 0.09 m of its 0.1 m is in,
    // so ε₀ = 0.9·5.0265 = 4.5239 V; the flux linkage at its greatest, 0.9·0.4 = 0.36 Wb.
    const off = run({ centreOffset: 0.02 });
    expect(off.max).toBeCloseTo(0.9 * E0, 3);
    expect(off.rms).toBeCloseTo((0.9 * E0) / Math.SQRT2, 6);
    expect(run({ centreOffset: -0.02 }).max).toBeCloseTo(0.9 * E0, 3); // either side alike
    const state = new Float64Array(model.variables.length);
    model.init({ ...inputs, centreOffset: 0.02 }, state);
    expect(state[2]).toBeCloseTo(0.36, 12);
    // The time of the run and the frequency are the motor's, untouched.
    expect(off.time).toBeCloseTo(1.5, 9);
  });

  it('a slack belt slips: the coil turns at 0.9 f, so the peak is 0.9 of NBAω and the run longer', () => {
    // ω = 2π·1.8 = 11.3097 rad/s: E₀ = 0.4·11.3097 = 4.5239 V; 3 turns take 3/1.8 = 1.6667 s.
    const slack = run({ beltTight: 0 });
    expect(slack.max).toBeCloseTo(0.4 * 2 * Math.PI * 1.8, 3);
    expect(slack.time).toBeCloseTo(3 / 1.8, 9);
    // The first positive peak comes at ¼ of a turn of the slowed coil: 1/(4·1.8) = 0.1389 s.
    const state = new Float64Array(model.variables.length);
    model.init({ ...inputs, beltTight: 0 }, state);
    for (let i = 0; i < 139; i++) model.step(state, 0.001, { ...inputs, beltTight: 0 });
    expect(state[3]).toBeCloseTo(0.4 * 2 * Math.PI * 1.8, 1);
    expect(state[1]).toBeCloseTo(0.139 * 1.8 * 360, 9); // the angle turned: 90.07°
  });

  it('magnets end for end, or the clips swapped, turn the trace upside down; both put it right', () => {
    // −NBAω sin ωt: it starts downward, its extremes ±E₀, the linkage starts at −NBA.
    for (const extra of [{ poleOrder: -1 }, { sensorLead: -1 }]) {
      const flipped = run(extra);
      expect(flipped.first).toBeLessThan(0);
      expect(flipped.min).toBeCloseTo(-E0, 3);
      expect(flipped.max).toBeCloseTo(E0, 3); // the peak read is the same
      expect(flipped.rms).toBeCloseTo(E0 / Math.SQRT2, 6);
      const state = new Float64Array(model.variables.length);
      model.init({ ...inputs, ...extra }, state);
      expect(state[2]).toBeCloseTo(-NBA, 12);
    }
    expect(run({ poleOrder: -1, sensorLead: -1 })).toEqual(run({}));
  });

  it('with the sensor not clipped on, or not plugged in, the logger records 0 V', () => {
    for (const extra of [{ sensorLead: 0 }, { loggerPlug: 0 }]) {
      const none = run(extra);
      expect(none.max).toBe(0);
      expect(none.min).toBe(0);
      expect(none.rms).toBe(0);
      expect(none.time).toBeCloseTo(1.5, 9); // the coil still turns
    }
  });

  it('keeps the theory the textbook’s from the settings, whatever the setup', () => {
    expect(model.predict?.({ ...inputs, centreOffset: 0.02, beltTight: 0, poleOrder: -1 })).toEqual(
      model.predict?.(inputs),
    );
    expect(model.predict?.(inputs).peak).toBeCloseTo(E0, 9);
  });

  it('refuses a setup the apparatus cannot be in', () => {
    const init = (extra: Record<string, number>) =>
      model.init({ ...inputs, ...extra }, new Float64Array(model.variables.length));
    expect(() => init({ centreOffset: 0.11 })).toThrow(/outside the poles/);
    expect(() => init({ poleOrder: 0 })).toThrow(/poleOrder/);
    expect(() => init({ sensorLead: 2 })).toThrow(/sensorLead/);
    expect(() => init({ loggerPlug: -1 })).toThrow(/loggerPlug/);
    expect(() => init({ beltTight: 0.5 })).toThrow(/beltTight/);
  });
});
