import { describe, expect, it } from 'vitest';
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

  it('counts typed by the learner: 1 : 1 : 1 : 1, a pair that is not reciprocal, linkage', () => {
    expect(verdictFromCounts([248, 252, 255, 245])).toBe('independent');
    expect(verdictFromCounts([1, 0, 0, 0])).toBe('independent');
    expect(verdictFromCounts([10, 100, 12, 100])).toBe('noFit');
    // Three equal smallest classes name no pair, whichever class is the large one.
    for (let k = 0; k < 4; k++)
      expect(verdictFromCounts([0, 1, 2, 3].map((i) => (i === k ? 90 : 10)))).toBe('noFit');
    // Either reciprocal pair may be the recombinants (the parents decide which).
    expect(verdictFromCounts([49, 45, 721, 751])).toBe('linked');
    expect(frequencyFromCounts([49, 45, 721, 751])).toBeCloseTo(94 / 1566, 12);
    expect(verdictFromCounts([300, 300, 0, 0])).toBe('linked');
    expect(frequencyFromCounts([300, 300, 0, 0])).toBe(0);
    expect(verdictFromCounts([0, 0, 0, 0])).toBeNull();
  });
});
