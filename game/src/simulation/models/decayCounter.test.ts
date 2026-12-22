import { describe, expect, it } from 'vitest';
import { decayCounterModel as model, poisson } from './decayCounter';
import { seedBits } from './genetics';

// The decay counter: Poisson counts of the right mean and variance, the same draw the same
// counts, the half-life fitted back from them, the refusals.

const SOURCE = {
  halfLife: 69.54,
  initialRate: 40,
  background: 0.4,
  countInterval: 10,
  duration: 300,
  draw: 1,
  timeLapse: 10,
};

function counted(inputs: Record<string, number>) {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  const counts: number[] = [];
  let last = 0;
  while (!model.isComplete?.(state, inputs)) {
    model.step(state, 0.05, inputs);
    const k = state[model.variables.indexOf('intervals')] ?? 0;
    if (k > last) counts.push(state[model.variables.indexOf('counts')] ?? NaN);
    last = k;
  }
  return { counts, end: Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN])) };
}

describe('Poisson sampling', () => {
  it('has the mean and the variance of its mean', () => {
    for (const mean of [3, 40, 400]) {
      const draws = Array.from({ length: 4000 }, (_, i) => poisson(mean, (i + 0.5) / 4000));
      const m = draws.reduce((a, b) => a + b, 0) / draws.length;
      const v = draws.reduce((a, b) => a + (b - m) ** 2, 0) / draws.length;
      expect(m).toBeCloseTo(mean, 0);
      expect(v / mean).toBeGreaterThan(0.95);
      expect(v / mean).toBeLessThan(1.05);
    }
  });
});

describe('decay counter', () => {
  it('counts 30 intervals of 10 s, the same for the same draw, other counts for another', () => {
    const a = counted(SOURCE);
    expect(a.counts).toHaveLength(30);
    expect(a.end.labTime).toBe(300);
    expect(counted(SOURCE).counts).toEqual(a.counts);
    expect(counted({ ...SOURCE, draw: 2 }).counts).not.toEqual(a.counts);
    expect(a.end.totalCounts).toBe(a.counts.reduce((x, y) => x + y, 0));
  });

  it('the first interval averages R0/λ·(1 − e^(−λΔt)) + B·Δt over many draws', () => {
    const p = model.predict?.(SOURCE) ?? {};
    const lambda = Math.LN2 / 69.54;
    expect(p.firstCount).toBeCloseTo((40 / lambda) * (1 - Math.exp(-lambda * 10)) + 4, 9);
    let sum = 0;
    const n = 400;
    for (let s = 0; s < n; s++) sum += counted({ ...SOURCE, draw: s, duration: 20 }).counts[0]!;
    const sigma = Math.sqrt(p.firstCount! / n);
    expect(Math.abs(sum / n - p.firstCount!)).toBeLessThan(4 * sigma);
  });

  it('fits the half-life back within a few per cent from a strong source, every draw', () => {
    for (let s = 0; s < 10; s++) {
      const { end } = counted({ ...SOURCE, initialRate: 60, draw: s, duration: 200 });
      expect(Math.abs(end.halfLifeSeen! / 69.54 - 1)).toBeLessThan(0.08);
    }
  });

  it('a short half-life counted long is not read long: the fit ends where the count meets the background', () => {
    // T½ = 30 s over 300 s: the last intervals hold a few clicks of background. Fitting their
    // upward flukes (only N > B·Δt can be fitted) read 14 % long on average at R0 = 40 /s and
    // 55 % long at 10 /s. Averaged over 40 draws the fit now stays within 6 % of 30 s.
    for (const initialRate of [10, 40]) {
      let sum = 0;
      for (let draw = 1; draw <= 40; draw++) {
        sum += counted({ ...SOURCE, halfLife: 30, initialRate, draw }).end.halfLifeSeen!;
      }
      expect(Math.abs(sum / 40 / 30 - 1)).toBeLessThan(0.06);
    }
  });

  it('fits no interval after the first one not clearly above the background (N − B·Δt ≤ 2√N)', () => {
    const { counts, end } = counted({ ...SOURCE, halfLife: 30, initialRate: 10, draw: 1 });
    const first = counts.findIndex((n) => n - 4 <= 2 * Math.sqrt(n));
    expect(first).toBeGreaterThan(1);
    expect(end.fitPoints).toBe(first);
    expect(end.fitClosed).toBe(1);
  });

  it('refuses more counts per interval than it samples', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...SOURCE, initialRate: 1000, countInterval: 60 }, state)).toThrow(
      /shorter interval/,
    );
  });
});

// Phase N8d: the apparatus as set up. A half-life of 100·ln 2 s makes λ = 0.01 s⁻¹ exactly.
const ROUND = { ...SOURCE, halfLife: 100 * Math.LN2, duration: 20 };
// The source's mean in the first 10 s: R0/λ·(1 − e^(−λΔt)) = 40/0.01·(1 − e^(−0.1)) = 4000 × 0.0951626
// = 380.650; the background adds B·Δt = 0.4 × 10 = 4.
const SOURCE_FIRST = 4000 * (1 - Math.exp(-0.1));

/** The fit of two counts n1, n2 by hand: ln(n − b) against the middles 5 s and 15 s, so
 *  slope = (ln(n2 − b) − ln(n1 − b))/10 and T½ = −ln 2/slope. */
function twoPointHalfLife(n1: number, n2: number, b: number): number {
  return (-Math.LN2 * 10) / (Math.log(n2 - b) - Math.log(n1 - b));
}

describe('decay counter set up wrong (Phase N8d)', () => {
  it('absent setup inputs are the counter as it should be', () => {
    const all = { ...ROUND, backgroundError: 0, tubeFacing: 1, sourceFacing: 1 };
    expect(counted(all).counts).toEqual(counted(ROUND).counts);
    expect(model.predict?.(all)).toEqual(model.predict?.(ROUND));
    expect(model.predict?.(ROUND).firstCount).toBeCloseTo(SOURCE_FIRST + 4, 9);
  });

  it('the tube turned away sees a tenth of the source: mean 0.1 × 380.650 + 4 = 42.065', () => {
    const wrong = { ...ROUND, tubeFacing: 0 };
    expect(model.predict?.(wrong).firstCount).toBeCloseTo(0.1 * SOURCE_FIRST + 4, 9);
    expect(0.1 * SOURCE_FIRST + 4).toBeCloseTo(42.065, 3);
    // Over many draws the first count averages that mean (4σ of the mean of 200 draws).
    let sum = 0;
    for (let s = 0; s < 200; s++) sum += counted({ ...wrong, draw: s }).counts[0]!;
    expect(Math.abs(sum / 200 - 42.065)).toBeLessThan(4 * Math.sqrt(42.065 / 200));
    // Draw 1's own first count is that mean's Poisson draw: the same u as the right counter's.
    const u = seedBits(1, 0) / 4294967296;
    expect(counted(wrong).counts[0]).toBe(poisson(0.1 * SOURCE_FIRST + 4, u));
    expect(counted(ROUND).counts[0]).toBe(poisson(SOURCE_FIRST + 4, u));
  });

  it('the source turned away behind its lead leaks 2 %: 0.02 × 380.650 + 4 = 11.613; both away 4.761', () => {
    expect(model.predict?.({ ...ROUND, sourceFacing: 0 }).firstCount).toBeCloseTo(
      0.02 * SOURCE_FIRST + 4,
      9,
    );
    expect(0.02 * SOURCE_FIRST + 4).toBeCloseTo(11.613, 3);
    // both away: 0.1 × 0.02 × 380.650 + 4 = 4.761
    const both = model.predict?.({ ...ROUND, sourceFacing: 0, tubeFacing: 0 }) ?? {};
    expect(both.firstCount).toBeCloseTo(4.761, 3);
    // and nothing in it falls like a half-life: the counts hover about the background's 4
    const long = counted({ ...ROUND, sourceFacing: 0, tubeFacing: 0, duration: 300 });
    expect(long.end.totalCounts! / 30).toBeLessThan(5.5);
  });

  it('a knob off the background: the fit takes off B + error, from the counts the tube really gave', () => {
    // Two intervals; b = (B + error)·Δt = 4 with the knob right, 7 with it 0.3 /s high.
    for (const [error, b] of [
      [0, 4],
      [0.3, 7],
      [-0.2, 2],
    ] as const) {
      const { counts, end } = counted({ ...ROUND, backgroundError: error });
      // the counts are the tube's own: the knob does not change them
      expect(counts).toEqual(counted(ROUND).counts);
      expect(end.halfLifeSeen).toBeCloseTo(twoPointHalfLife(counts[0]!, counts[1]!, b), 9);
    }
    // so a knob high reads a shorter half-life, low a longer one (counts near 350, falling 10 %)
    const seen = (e: number) => counted({ ...ROUND, backgroundError: e }).end.halfLifeSeen!;
    expect(seen(0.3)).toBeLessThan(seen(0));
    expect(seen(-0.2)).toBeGreaterThan(seen(0));
    // the theory is the source's: the half-life it should give
    expect(model.predict?.({ ...ROUND, backgroundError: 0.3 }).halfLifeSeen).toBeCloseTo(
      100 * Math.LN2,
      9,
    );
  });

  it('a knob far below the background takes off nothing (never below 0)', () => {
    // B + error = 0.4 − 5 < 0: b = 0, so T½ = −10·ln 2/(ln n2 − ln n1)
    const { counts, end } = counted({ ...ROUND, backgroundError: -5 });
    expect(end.halfLifeSeen).toBeCloseTo(twoPointHalfLife(counts[0]!, counts[1]!, 0), 9);
  });

  it('a lead out counts nothing at all, tube or timer, and fits no half-life', () => {
    for (const lead of ['tubeLead', 'timerLead']) {
      const { counts, end } = counted({ ...ROUND, duration: 100, [lead]: 0 });
      expect(counts).toEqual(Array(10).fill(0));
      expect(end.totalCounts).toBe(0);
      expect(end.halfLifeSeen).toBe(0);
      // the theory stays the right counter's: only the counting failed
      expect(model.predict?.({ ...ROUND, [lead]: 0 }).firstCount).toBeCloseTo(SOURCE_FIRST + 4, 9);
    }
  });

  it('refuses a setup value out of its domain with the reason', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...ROUND, tubeFacing: 0.5 }, state)).toThrow(
      /tubeFacing.*turned away/,
    );
    expect(() => model.init({ ...ROUND, timerLead: 2 }, state)).toThrow(/timerLead.*plugged in/);
    expect(() => model.init({ ...ROUND, backgroundError: 11 }, state)).toThrow(/within ±10/);
    expect(() => model.init({ ...ROUND, backgroundError: NaN }, state)).toThrow(/backgroundError/);
  });
});
