import { describe, expect, it } from 'vitest';
import { organicCard } from './card';
import {
  BOILING,
  GROUPS,
  ISOMERS,
  MASS,
  PROBLEMS,
  formulaText,
  massPercent,
  molecularFormula,
  smilesFormula,
  type El,
} from './model';
import { organicBasics } from './modules';
import { setOrganic, useOrganicStore } from './store';

const pct = (c: number | null, h: number | null, o: number | null) =>
  ({ C: c, H: h, O: o }) as Record<El, number | null>;

describe('organic chemistry basics (HH11 Bài 10, 12, 13)', () => {
  it('Bảng 10.1: eight classes with the book’s examples; Bảng 10.2 IR bands', () => {
    expect(GROUPS.map((g) => g.example)).toEqual([
      'CH3Cl',
      'CH3OH',
      'CH3CHO',
      'CH3COCH3',
      'CH3COOH',
      'CH3COOCH3',
      'CH3NH2',
      'CH3OCH3',
    ]);
    const alcohol = GROUPS.find((g) => g.id === 'alcohol');
    expect(alcohol?.ir).toEqual([{ bond: 'O–H', low: 3200, high: 3500 }]);
    const acid = GROUPS.find((g) => g.id === 'carboxylic');
    expect(acid?.ir.map((b) => [b.low, b.high])).toEqual([
      [2500, 3300],
      [1690, 1760],
    ]);
  });

  it('the book’s atomic masses (tr. 72): C 12,0, H 1,0, O 16,0', () => {
    expect(MASS).toEqual({ C: 12, H: 1, O: 16 });
  });

  it('camphor (tr. 73): 78,94 % C, 10,53 % H, 10,53 % O, M = 152 → C₁₀H₁₆O', () => {
    const r = molecularFormula({ percent: pct(78.94, 10.53, 10.53), M: 152 });
    if (!r.ok) throw new Error(r.reason);
    expect(formulaText(r.simplest)).toBe('C10H16O');
    expect(r.n).toBe(1);
    expect(formulaText(r.molecular)).toBe('C10H16O');
  });

  it('eugenol (question 3, tr. 73): 73,17 % C, 7,31 % H, the rest O, M = 164 → C₁₀H₁₂O₂', () => {
    const r = molecularFormula({ percent: pct(73.17, 7.31, null), M: 164 });
    if (!r.ok) throw new Error(r.reason);
    expect(formulaText(r.simplest)).toBe('C5H6O');
    expect(r.n).toBe(2);
    expect(formulaText(r.molecular)).toBe('C10H12O2');
    // Independent check: the found formula gives back the percentages within their rounding.
    const back = massPercent(r.molecular);
    expect(Math.abs(back.C - 73.17)).toBeLessThan(0.01);
    expect(Math.abs(back.H - 7.31)).toBeLessThan(0.01);
  });

  it('the data’s problems all solve; the ethanol spectrum’s M⁺ is 46 = C₂H₆O', () => {
    for (const p of PROBLEMS) {
      const r = molecularFormula({
        percent: { C: p.percent.C ?? null, H: p.percent.H ?? null, O: p.percent.O ?? null },
        M: p.M,
      });
      expect(r.ok, p.id).toBe(true);
    }
    const ethanol = { C: 2, H: 6, O: 1 };
    expect(2 * 12 + 6 + 16).toBe(46);
    expect(massPercent(ethanol).C).toBeCloseTo(52.17, 2);
  });

  it.each([
    ['propane', pct(81.7, 18.3, 0), 44, 'C3H8'],
    ['propanol', pct(60, 13.4, null), 60, 'C3H8O'],
    ['vanillin', pct(63.2, 5.3, null), 152, 'C8H8O3'],
    ['vanillin, all three typed (100.1 %)', pct(63.2, 5.3, 31.6), 152, 'C8H8O3'],
    ['nonane (the ratio needs k = 9)', pct(84.38, 15.62, 0), 128, 'C9H20'],
    ['toluene (a wrong k fits the rough ratio)', pct(91.2, 8.8, 0), 92, 'C7H8'],
    ['glycerol, real atomic masses', pct(39.13, 8.76, null), 92, 'C3H8O3'],
    ['camphor to one decimal', pct(78.9, 10.5, null), 152, 'C10H16O'],
  ])('%s: rounded percentages are settled with M', (_, percent, M, formula) => {
    const r = molecularFormula({ percent, M });
    if (!r.ok) throw new Error(r.reason);
    expect(formulaText(r.molecular)).toBe(formula);
    expect(r.simplestMass * r.n).toBe(M);
    for (const e of ['C', 'H', 'O'] as const) {
      expect(r.simplest[e] * r.n).toBe(r.molecular[e]);
      // The steps shown: the ratio times k is near the whole numbers taken.
      expect(Math.abs(r.ratio[e] * r.k - r.simplest[e])).toBeLessThan(0.5);
    }
  });

  it('says when M was needed, and not for the book’s problem', () => {
    const viaM = (percent: ReturnType<typeof pct>, M: number) => {
      const r = molecularFormula({ percent, M });
      return r.ok && r.viaM;
    };
    expect(viaM(pct(81.7, 18.3, 0), 44)).toBe(true);
    expect(viaM(pct(78.94, 10.53, 10.53), 152)).toBe(false);
  });

  it('every CxHyOz up to C20 is found from percentages of one or two decimals, none wrong', () => {
    const wrong: string[] = [];
    for (let C = 1; C <= 20; C++)
      for (let O = 0; O <= 4; O++)
        for (let H = 2; H <= 2 * C + 2; H += 2) {
          const f = { C, H, O };
          const p = massPercent(f);
          for (const d of [1, 2]) {
            // All three typed, then oxygen left as the rest.
            for (const o of O === 0 ? [0] : [Number(p.O.toFixed(d)), null]) {
              const r = molecularFormula({
                percent: pct(Number(p.C.toFixed(d)), Number(p.H.toFixed(d)), o),
                M: 12 * C + H + 16 * O,
              });
              if (!r.ok || formulaText(r.molecular) !== formulaText(f))
                wrong.push(
                  `${formulaText(f)} (${String(d)}, O ${String(o)}): ${r.ok ? formulaText(r.molecular) : r.reason}`,
                );
            }
          }
        }
    expect(wrong).toEqual([]);
  });

  it('refuses percentages that are not those of the formula the ratio gives', () => {
    // Near 1 : 2 : 1 with M = 180, but glucose has 40 % C, not 41 %.
    for (const o of [52.4, null])
      expect(molecularFormula({ percent: pct(41, 6.6, o), M: 180 })).toEqual({
        ok: false,
        reason: 'mismatch',
      });
    // The answer always gives the typed percentages back, however rough the ratio was.
    let found = 0;
    for (let c = 380; c <= 420; c++)
      for (let h = 60; h <= 73; h++) {
        const r = molecularFormula({ percent: pct(c / 10, h / 10, null), M: 180 });
        if (!r.ok) continue;
        found++;
        const back = massPercent(r.molecular);
        const at = `${String(c / 10)} ${String(h / 10)} ${formulaText(r.molecular)}`;
        const tol = c % 10 || h % 10 ? 0.15 : 0.5;
        expect(Math.abs(back.C - c / 10), at).toBeLessThanOrEqual(tol + 1e-9);
        expect(Math.abs(back.H - h / 10), at).toBeLessThanOrEqual(tol + 1e-9);
      }
    expect(found).toBeGreaterThan(0);
  });

  it.each([
    ['ethanol', pct(52, 13, 35), 46, 'C2H6O'],
    ['ethanol, oxygen left as the rest', pct(52, 13, null), 46, 'C2H6O'],
    ['ethene', pct(86, 14, 0), 28, 'C2H4'],
    ['glucose, C and H to one decimal', pct(40, 6.7, 53.3), 180, 'C6H12O6'],
  ])('%s: whole-number percentages still work', (_, percent, M, formula) => {
    const r = molecularFormula({ percent, M });
    if (!r.ok) throw new Error(r.reason);
    expect(formulaText(r.molecular)).toBe(formula);
  });

  it('refuses instead of guessing: percentages over 100, no whole ratio, M not a multiple', () => {
    expect(molecularFormula({ percent: pct(80, 30, null), M: 100 })).toEqual({
      ok: false,
      reason: 'sum',
    });
    // Further from 100 % than rounding to one decimal can take three values.
    for (const o of [31.3, 31.7])
      expect(molecularFormula({ percent: pct(63.2, 5.3, o), M: 152 })).toEqual({
        ok: false,
        reason: 'sum',
      });
    expect(molecularFormula({ percent: pct(78.94, 10.53, 10.53), M: 150 })).toEqual({
      ok: false,
      reason: 'notMultiple',
    });
    expect(molecularFormula({ percent: pct(null, null, 10), M: 100 })).toEqual({
      ok: false,
      reason: 'empty',
    });
  });

  it('the isomers of tr. 76–77 share one molecular formula (checked from their structures)', () => {
    const asText = (c: Record<string, number>) =>
      ['C', 'H', 'O']
        .filter((e) => c[e])
        .map((e) => `${e}${(c[e] ?? 0) > 1 ? String(c[e]) : ''}`)
        .join('');
    for (const set of ISOMERS)
      for (const s of set.structures)
        expect(asText(smilesFormula(s.smiles)), s.name).toBe(set.formula);
  });

  it('boiling points of tr. 75: same formula, different structure, different boiling point', () => {
    const bp = Object.fromEntries(BOILING.map((b) => [b.formula, b.bp_C]));
    expect(bp.CH4).toBe(-161.5);
    expect(bp['CH3-CH=CH2']).toBe(-47.8);
    expect(bp.cyclopropane).toBe(-32.8);
  });

  it('the store and the card', () => {
    setOrganic({ tab: 'formula', problem: 'eugenol' });
    expect(useOrganicStore.getState()).toMatchObject({
      tab: 'formula',
      C: 73.17,
      H: 7.31,
      O: null,
    });
    setOrganic({ tab: 'bad' });
    expect(useOrganicStore.getState().tab).toBe('formula');
    setOrganic({ tab: 'groups' });
    expect(organicCard().sources[0]?.citation).toContain('Bảng 10.1');
  });

  it('files and undo bring every worked example back, "the rest" (null) included', () => {
    const camphor = PROBLEMS[0]?.id ?? '';
    for (const { id } of PROBLEMS) {
      setOrganic({ tab: 'formula', problem: id });
      const { C, H, O, M } = useOrganicStore.getState();
      const saved = organicBasics.state?.get() ?? {};
      setOrganic({ problem: camphor });
      organicBasics.state?.set(saved);
      expect(useOrganicStore.getState(), id).toMatchObject({ C, H, O, M });
    }
  });
});
