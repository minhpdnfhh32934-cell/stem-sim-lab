import { describe, expect, it } from 'vitest';
import { binomial, rng } from '../genetics/stats';
import {
  BOOK_CELLS_WITH_CROSSOVER,
  BOOK_COUNTS,
  frequencyFromCells,
  frequencyFromCounts,
  gameteShares,
  verdictFromCounts,
} from './model';

describe('linkage and crossing over (SH12 Bài 11)', () => {
  it('complete linkage: the F1 male gives two classes, 50 % each (Hình 11.1)', () => {
    expect(gameteShares(0)).toEqual({ BV: 0.5, bv: 0.5, Bv: 0, bV: 0 });
  });

  it('34 % of cells crossing over: 41,5 % : 41,5 % : 8,5 % : 8,5 % (Hình 11.2, 11.3)', () => {
    const f = frequencyFromCells(BOOK_CELLS_WITH_CROSSOVER);
    expect(f).toBeCloseTo(0.17, 12);
    const g = gameteShares(f);
    expect(g.BV).toBeCloseTo(0.415, 12);
    expect(g.bv).toBeCloseTo(0.415, 12);
    expect(g.Bv).toBeCloseTo(0.085, 12);
    expect(g.bV).toBeCloseTo(0.085, 12);
  });

  it('never above 50 %: every cell crossing over gives 50 %', () => {
    expect(frequencyFromCells(1)).toBe(0.5);
  });

  it('question 2 (tr. 59): 94 recombinants out of 1 566 flies', () => {
    expect(frequencyFromCounts(BOOK_COUNTS)).toBeCloseTo(94 / 1566, 12);
    expect(frequencyFromCounts([0, 0, 0, 0])).toBeNull();
    expect(verdictFromCounts(BOOK_COUNTS)).toBe('linked');
  });

  it('counts typed by the learner: 1 : 1 : 1 : 1, linkage, unequal reciprocal classes', () => {
    expect(verdictFromCounts([248, 252, 255, 245])).toBe('independent');
    // Weak linkage shows in the pair totals (118 : 82), not in a test against 1 : 1 : 1 : 1.
    for (const [counts, f] of [
      [[59, 59, 41, 41], 0.41],
      [[30, 30, 20, 20], 0.4],
    ] as const) {
      expect(verdictFromCounts(counts)).toBe('linked');
      expect(frequencyFromCounts(counts)).toBeCloseTo(f, 12);
    }
    // The two classes of a pair are equal in any testcross, linked or not.
    for (const counts of [
      [10, 100, 12, 100],
      [100, 751, 49, 45],
      [90, 11, 10, 10],
      [20, 6, 0, 0],
    ])
      expect(verdictFromCounts(counts), counts.join()).toBe('noFit');
    for (let k = 0; k < 4; k++)
      expect(verdictFromCounts([0, 1, 2, 3].map((i) => (i === k ? 90 : 10)))).toBe('noFit');
    expect(verdictFromCounts([290, 240, 245, 225])).toBe('independent');
    // Either reciprocal pair may be the recombinants (the parents decide which).
    expect(verdictFromCounts([49, 45, 721, 751])).toBe('linked');
    expect(frequencyFromCounts([49, 45, 721, 751])).toBeCloseTo(94 / 1566, 12);
    expect(verdictFromCounts([300, 300, 0, 0])).toBe('linked');
    expect(frequencyFromCounts([300, 300, 0, 0])).toBe(0);
    expect(verdictFromCounts([0, 0, 0, 0])).toBeNull();
  });

  it('under 10 flies nothing is concluded', () => {
    for (const counts of [
      [4, 4, 0, 0],
      [5, 3, 0, 0],
      [2, 2, 0, 0],
      [1, 0, 0, 0],
      [9, 0, 0, 0],
    ])
      expect(verdictFromCounts(counts), counts.join()).toBe('tooFew');
    expect(verdictFromCounts([5, 5, 0, 0])).toBe('linked');
  });

  it('samples drawn from a known cross: how often each verdict is given', () => {
    const rand = rng(11);
    /** Shares of 1 000 samples of n flies whose first pair has the share 1 − f, split by `split`. */
    const verdicts = (n: number, f: number, split = 0.5) => {
      const share = { independent: 0, noFit: 0, linked: 0, tooFew: 0 };
      for (let k = 0; k < 1000; k++) {
        const parental = binomial(n, 1 - f, rand);
        const a = binomial(parental, split, rand);
        const c = binomial(n - parental, split, rand);
        const v = verdictFromCounts([a, parental - a, c, n - parental - c]);
        if (v) share[v] += 1 / 1000;
      }
      return share;
    };
    for (const n of [100, 400]) {
      // Sound data: about 1 % told to check the numbers; 1 : 1 : 1 : 1 called linked in about 5 %.
      for (const f of [0, 0.05, 0.17, 0.3, 0.4, 0.5])
        expect(verdicts(n, f).noFit, `n ${String(n)}, f ${String(f)}`).toBeLessThan(0.025);
      expect(verdicts(n, 0.5).linked).toBeLessThan(0.08);
      for (const f of [0, 0.05, 0.17, 0.3])
        expect(verdicts(n, f).independent, `n ${String(n)}, f ${String(f)}`).toBeLessThan(0.03);
      // Reciprocal classes 1 : 3, impossible in a testcross.
      for (const f of [0, 0.17, 0.5]) expect(verdicts(n, f, 0.25).noFit).toBeGreaterThan(0.95);
    }
    expect(verdicts(400, 0.4).linked).toBeGreaterThan(0.95);
  });
});
