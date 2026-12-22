import { describe, expect, it } from 'vitest';
import { CRYSTALS, countTerms, unitCell } from './lattice';
import { legend, shareToken, siteColor } from './look';

const token = (name: string) => `[${name}]`;

describe('crystal colours', () => {
  it('gives each share of a metal cell its own colour, one legend entry per count term', () => {
    for (const id of ['bcc', 'fcc', 'hcp'] as const) {
      const cell = unitCell(id);
      const terms = countTerms(cell);
      const tokens = terms.map((t) => shareToken(t.share));
      expect(new Set(tokens).size).toBe(terms.length);
      expect(legend(cell).map((l) => l.share)).toEqual(terms.map((t) => t.share));
      for (const s of cell.sites) expect(siteColor(s, token)).toBe(`[${shareToken(s.share)}]`);
    }
  });

  it('keeps the element colours for the ions of NaCl', () => {
    const cell = unitCell('nacl');
    expect(legend(cell).map((l) => [l.kind, l.share])).toEqual([
      ['Cl', null],
      ['Na', null],
    ]);
    const colors = new Set(cell.sites.map((s) => siteColor(s, token)));
    expect(colors.size).toBe(2);
    for (const c of colors) expect(c).toMatch(/^#/);
  });

  it('colours every site of every cell', () => {
    for (const id of CRYSTALS)
      for (const s of unitCell(id).sites) expect(siteColor(s, token)).toBeTruthy();
  });
});
