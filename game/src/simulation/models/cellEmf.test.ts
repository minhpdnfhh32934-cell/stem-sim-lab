import { describe, expect, it } from 'vitest';
import { cellEmfModel as model } from './cellEmf';

// EMF and internal resistance: I = E/(R + r) and U = E − I·r worked out by hand, E on the open
// voltmeter, the U–I line of slope −r through E, the refusals.

const INPUTS = { cell: 0, rheostat: 2, switchTime: 0.5, duration: 3 };

function at(inputs: Record<string, number>, t: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  if (t > 0) model.step(state, t, inputs);
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

describe('cell EMF', () => {
  it('reads E open, and U = E − I·r closed: 1.5 V, 0.3 Ω into 2 Ω gives 0.652 A and 1.304 V', () => {
    expect(at(INPUTS, 0.2).voltage).toBe(1.5);
    expect(at(INPUTS, 0.2).current).toBe(0);
    const closed = at(INPUTS, 1);
    expect(closed.current).toBeCloseTo(1.5 / 2.3, 12); // 0.652 17
    expect(closed.voltage).toBeCloseTo(1.5 - (1.5 / 2.3) * 0.3, 12); // 1.304 35
    expect(closed.voltage).toBeCloseTo(closed.current! * 2, 12); // = I·R
  });

  it('puts runs at several R on U = E − r·I: slope −r, intercept E', () => {
    const points = [1, 2, 4, 8].map((R) => model.predict?.({ ...INPUTS, rheostat: R }) ?? {});
    for (const p of points) expect(p.voltage).toBeCloseTo(1.5 - 0.3 * (p.current ?? NaN), 12);
    const [a, b] = [points[0] ?? {}, points[3] ?? {}];
    const slope = ((b.voltage ?? 0) - (a.voltage ?? 0)) / ((b.current ?? 0) - (a.current ?? 0));
    expect(slope).toBeCloseTo(-0.3, 12);
    expect(model.predict?.({ ...INPUTS, cell: 1 }).negativeInternalResistance).toBe(-1.2);
  });

  it('refuses what it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, cell: 3 }, state)).toThrow(/cell/);
    expect(() => model.init({ ...INPUTS, rheostat: 0 }, state)).toThrow(/rheostat/);
  });
});

// Phase N8d: the meters as the hand left them.
describe('cell EMF read on meters not zeroed (Phase N8d)', () => {
  // The ammeter's needle 1.5 divisions of 0.1 A up (+0.15 A), the voltmeter's 1 division of
  // 0.5 V down (−0.5 V).
  const OFF = { ...INPUTS, ammeterZero: 0.15, voltmeterZero: -0.5 };

  it('each reads its needle’s offset on top, also with the switch open', () => {
    // Open: the voltmeter 1.5 − 0.5 = 1.0 V (E is 1.5 V), the ammeter 0 + 0.15 = 0.15 A.
    expect(at(OFF, 0.2).voltage).toBeCloseTo(1.0, 12);
    expect(at(OFF, 0.2).current).toBeCloseTo(0.15, 12);
    // Closed on 2 Ω: I = 1.5/2.3 = 0.652174 A, U = 1.304348 V; read 0.802174 A and 0.804348 V.
    const closed = at(OFF, 1);
    expect(closed.current).toBeCloseTo(1.5 / 2.3 + 0.15, 12);
    expect(closed.voltage).toBeCloseTo(1.5 - (1.5 / 2.3) * 0.3 - 0.5, 12);
    expect(closed.current).toBeCloseTo(0.802174, 6);
    expect(closed.voltage).toBeCloseTo(0.804348, 6);
    // The power is the product of the readings: 0.802174 × 0.804348 = 0.645226 W.
    expect(closed.power).toBeCloseTo(0.802174 * 0.804348, 5);
    expect(at(INPUTS, 1).power).toBeCloseTo((1.5 / 2.3) * (1.5 - (1.5 / 2.3) * 0.3), 12);
  });

  it('the theory is the cell’s own: no offsets', () => {
    expect(model.predict?.(OFF)).toEqual(model.predict?.(INPUTS));
  });

  it('two runs read on them give slope −r still, but cut the U axis at E + zeroV + r·zeroA', () => {
    // R = 1 Ω: I = 1.5/1.3 = 1.153846 A, U = 1.153846 V → read (1.303846 A, 0.653846 V).
    // R = 2 Ω: read (0.802174 A, 0.804348 V). Slope = (0.653846 − 0.804348)/(1.303846 − 0.802174)
    // = −0.150502/0.501672 = −0.3; intercept = 0.804348 + 0.3 × 0.802174 = 1.045 V = 1.5 − 0.5 +
    // 0.3 × 0.15, not 1.5 V.
    const a = at({ ...OFF, rheostat: 1 }, 1);
    const b = at({ ...OFF, rheostat: 2 }, 1);
    expect(a.current).toBeCloseTo(1.303846, 6);
    expect(a.voltage).toBeCloseTo(0.653846, 6);
    const slope = ((b.voltage ?? 0) - (a.voltage ?? 0)) / ((b.current ?? 0) - (a.current ?? 0));
    expect(slope).toBeCloseTo(-0.3, 12);
    const intercept = (b.voltage ?? 0) - slope * (b.current ?? 0);
    expect(intercept).toBeCloseTo(1.5 - 0.5 + 0.3 * 0.15, 12);
    expect(intercept).toBeCloseTo(1.045, 12);
  });

  it('refuses an offset that is not a number', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, ammeterZero: Number.NaN }, state)).toThrow(/ammeterZero/);
    expect(() => model.init({ ...INPUTS, voltmeterZero: Infinity }, state)).toThrow(
      /voltmeterZero/,
    );
  });
});
