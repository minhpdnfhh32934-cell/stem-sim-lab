import { describe, expect, it } from 'vitest';
import { soundFrequencyModel as model, soundSignal } from './soundFrequency';

// The oscilloscope's reading of a tuning fork: T = 1/f, the divisions it spans, the signal the
// screen draws, the refusal of a period longer than the screen.

const INPUTS = { frequency: 440, timeBase: 0.0005, signalAmplitude: 2, ringTime: 3, duration: 2 };

describe('sound frequency', () => {
  it('spans T/time base divisions: 440 Hz at 0.5 ms/div is 4.545 divisions, T = 2.273 ms', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.period).toBeCloseTo(1 / 440, 12);
    expect(p.divisions).toBeCloseTo(1 / 440 / 0.0005, 12); // 4.545 45…
    expect(p.divisions).toBeCloseTo(4.54545, 5);
  });

  it('draws a pure tone dying away: zero every half period, its envelope e^(−t/τ)', () => {
    const T = 1 / 440;
    expect(soundSignal(INPUTS, 0)).toBe(0);
    expect(Math.abs(soundSignal(INPUTS, T / 2))).toBeLessThan(1e-9);
    expect(soundSignal(INPUTS, T / 4)).toBeCloseTo(2 * Math.exp(-T / 4 / 3), 12);
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    while (!model.isComplete?.(state, INPUTS)) model.step(state, 0.01, INPUTS);
    expect(state[1]).toBeCloseTo(2 * Math.exp(-2 / 3), 12);
    expect(state[4]).toBe(440);
  });

  const runOut = (inputs: Record<string, number>) => {
    const state = new Float64Array(model.variables.length);
    model.init(inputs, state);
    while (!model.isComplete?.(state, inputs)) model.step(state, 0.01, inputs);
    return { clock: state[0]!, envelope: state[1]!, T: state[2]!, n: state[3]!, f: state[4]! };
  };

  it('the fine knob off CAL: each division is 1.25 time bases, so T is read 1/1.25 and f 1.25× too high', () => {
    // 440 Hz at 0.5 ms/div. At CAL: n = (1/440)/0.0005 = 4.5454…, T = 2.2727 ms.
    // Off CAL a division is 0.625 ms: n = (1/440)/0.000625 = 3.6364 divisions.
    // Read as T = n·TB = 3.6364·0.0005 = 1.8182 ms, f = 1/T = 550 Hz (= 1.25·440).
    const off = runOut({ ...INPUTS, sweepCal: 0 });
    expect(off.n).toBeCloseTo(3.636364, 5);
    expect(off.T).toBeCloseTo(0.0018181818, 9);
    expect(off.f).toBeCloseTo(550, 9);
    const p = model.predict?.({ ...INPUTS, sweepCal: 0 }) ?? {};
    expect(p.period).toBeCloseTo(1 / 440, 12); // the fork's own period, not the misread one
    expect(p.frequency).toBe(440);
    expect(p.divisions).toBeCloseTo(3.636364, 5); // what the screen really shows
    expect(runOut({ ...INPUTS, sweepCal: 1 })).toEqual(runOut(INPUTS)); // CAL = as absent
    expect(runOut(INPUTS).f).toBe(440);
  });

  it('the screen is as long as the sweep really is (256 Hz, period 3.906 ms)', () => {
    // 10 divisions at 0.3 ms: 3 ms at CAL, 3.75 ms off it: both shorter than 3.906 ms, refused.
    // At 0.35 ms: 3.5 ms at CAL (refused), 4.375 ms off CAL (the period fits).
    const state = new Float64Array(model.variables.length);
    const inputs = { ...INPUTS, frequency: 256 };
    const refused = /slower time base/;
    expect(() => model.init({ ...inputs, timeBase: 0.0003, sweepCal: 0 }, state)).toThrow(refused);
    expect(() => model.init({ ...inputs, timeBase: 0.00035 }, state)).toThrow(refused);
    expect(() => model.init({ ...inputs, timeBase: 0.00035, sweepCal: 0 }, state)).not.toThrow();
  });

  it('a microphone not in the oscilloscope’s input shows a flat line: nothing to read', () => {
    for (const micLead of [0, -1]) {
      const out = runOut({ ...INPUTS, micLead });
      expect(out).toMatchObject({ envelope: 0, T: 0, n: 0, f: 0 });
      expect(soundSignal({ ...INPUTS, micLead }, 1 / 880)).toBe(0);
    }
    expect(model.predict?.({ ...INPUTS, micLead: 0 }).frequency).toBe(440); // the theory stands
    expect(runOut({ ...INPUTS, micLead: 1 })).toEqual(runOut(INPUTS));
  });

  it('a trace off the middle line: the top reads against it, the period is unchanged', () => {
    // v = 2·e^(−2/3) = 1.0268 V at the end; 2 V off the line (2 turns × 1 V a turn, a division a
    // turn at 1 V/div): 3.0268 V.
    const off = runOut({ ...INPUTS, traceOffset: 2 });
    expect(off.envelope).toBeCloseTo(2 * Math.exp(-2 / 3) + 2, 12);
    expect(off.T).toBe(runOut(INPUTS).T);
    expect(off.f).toBe(440);
    // a quarter period in: the tone's peak on the offset
    expect(soundSignal({ ...INPUTS, traceOffset: 2 }, 1 / 440 / 4)).toBeCloseTo(
      2 + 2 * Math.exp(-1 / 440 / 4 / 3),
      12,
    );
  });

  it('refuses setup values it cannot draw', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, traceOffset: 6 }, state)).toThrow(/traceOffset/);
    expect(() => model.init({ ...INPUTS, micLead: 2 }, state)).toThrow(/micLead/);
    expect(() => model.init({ ...INPUTS, sweepCal: 0.5 }, state)).toThrow(/sweepCal/);
  });

  it('refuses a period longer than the screen’s 10 divisions', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, frequency: 256, timeBase: 0.0002 }, state)).toThrow(
      /slower time base/,
    );
    expect(() => model.init({ ...INPUTS, frequency: 10 }, state)).toThrow(/frequency/);
  });
});
