import { describe, expect, it } from 'vitest';
import { MOLECULES } from './data/molecules';
import {
  formatEquationText,
  formatFormula,
  ionHint,
  ionSuggestion,
  molarMass,
  parseFormula,
} from './formula';

const counts = (f: string) => Object.fromEntries(parseFormula(f).counts);

describe('formula parser', () => {
  it('parses counts, brackets and hydrates', () => {
    expect(counts('H2SO4')).toEqual({ H: 2, S: 1, O: 4 });
    expect(counts('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(counts('Al2(SO4)3')).toEqual({ Al: 2, S: 3, O: 12 });
    expect(counts('K4[Fe(CN)6]')).toEqual({ K: 4, Fe: 1, C: 6, N: 6 });
    expect(counts('CuSO4·5H2O')).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(counts('(CH3)2C=CH2')).toEqual({ C: 4, H: 8 });
    expect(counts('C₂H₅OH')).toEqual({ C: 2, H: 6, O: 1 });
    expect(counts('Co')).toEqual({ Co: 1 });
    expect(counts('CO')).toEqual({ C: 1, O: 1 });
  });

  it('parses charges in the usual notations', () => {
    expect(parseFormula('Fe^3+').charge).toBe(3);
    expect(parseFormula('Fe{3+}').charge).toBe(3);
    expect(counts('Fe^3+')).toEqual({ Fe: 1 });
    expect(parseFormula('SO4^2-').charge).toBe(-2);
    expect(counts('SO4^2-')).toEqual({ S: 1, O: 4 });
    expect(counts('NH4+')).toEqual({ N: 1, H: 4 });
    expect(parseFormula('O--').charge).toBe(-2);
    expect(parseFormula('SO4{2-}').charge).toBe(-2);
    expect(parseFormula('CO3-2').charge).toBe(-2);
    expect(parseFormula('NH4+').charge).toBe(1);
    expect(parseFormula('OH-').charge).toBe(-1);
    expect(parseFormula('Cr2O7^2-').charge).toBe(-2);
    expect(counts('Cr2O7^2-')).toEqual({ Cr: 2, O: 7 });
    expect(parseFormula('e-')).toEqual({ counts: new Map(), charge: -1 });
    expect(parseFormula('Cu²⁺').charge).toBe(2);
  });

  it('rejects unknown elements and bad brackets', () => {
    expect(() => parseFormula('Xx2')).toThrow();
    expect(() => parseFormula('Ca(OH2')).toThrow();
    expect(() => parseFormula('')).toThrow();
  });

  it('formats formulas and computes molar masses', () => {
    expect(formatFormula('H2SO4')).toBe('H₂SO₄');
    expect(formatFormula('SO4^2-')).toBe('SO₄²⁻');
    expect(formatFormula('Fe^3+')).toBe('Fe³⁺');
    expect(formatFormula('NH4+')).toBe('NH₄⁺');
    expect(formatFormula('FeCl3 + 3CH3NH2 + 3H2O')).toBe('FeCl₃ + 3CH₃NH₂ + 3H₂O');
    expect(molarMass('H2O')).toBeCloseTo(18.015, 3);
    expect(molarMass('NaCl')).toBeCloseTo(58.44, 2);
  });

  it('every molecule’s textbook formula has the same atoms and charge as its Hill formula', () => {
    for (const m of MOLECULES) {
      const a = parseFormula(m.display_formula);
      const b = parseFormula(m.formula);
      expect(Object.fromEntries(a.counts), m.id).toEqual(Object.fromEntries(b.counts));
      expect(a.charge, m.id).toBe(b.charge);
      expect(a.charge, m.id).toBe(m.atoms.reduce((s, x) => s + x.charge, 0));
    }
  });

  it('a cited molecular formula (#192) has the Hill formula’s atoms and a source', () => {
    const cited = MOLECULES.filter((m) => m.molecular_formula !== undefined);
    expect(cited.map((m) => m.id)).toEqual(['hcn']);
    for (const m of cited) {
      const a = parseFormula(m.molecular_formula ?? '');
      const b = parseFormula(m.formula);
      expect(Object.fromEntries(a.counts), m.id).toEqual(Object.fromEntries(b.counts));
      expect(a.charge, m.id).toBe(b.charge);
      expect(m.molecular_formula_source, m.id).toMatch(/PubChem CID \d+/);
      expect(m.review_status, m.id).toBe('pending');
    }
  });
});

describe('hydrate separator', () => {
  it('rejects a formula that starts or ends with "." (not a hydrate)', () => {
    expect(() => parseFormula('.5O2')).toThrow();
    expect(() => parseFormula('CuSO4.')).toThrow();
    expect(parseFormula('CuSO4·5H2O').counts.get('H')).toBe(10);
  });
});

describe('ionSuggestion: a charge typed without "^"', () => {
  it.each([
    ['Fe2+', 'Fe^2+'],
    ['SO42-', 'SO4^2-'],
    ['SO₄2-', 'SO₄^2-'],
    ['CO32-', 'CO3^2-'],
    ['Cr2O72-', 'Cr2O7^2-'],
    ['Hg22+', 'Hg2^2+'],
    ['[Fe(CN)6]4-', '[Fe(CN)6]^4-'],
    ['[Cu(NH3)4]2+', '[Cu(NH3)4]^2+'],
    ['Zn(OH)42-', 'Zn(OH)4^2-'],
    ['Cu(NH3)42+', 'Cu(NH3)4^2+'],
    // Fe(OH)²⁺ (hydrolysis of Fe³⁺) as well as Fe(OH)₂⁺: the learner decides.
    ['Fe(OH)2+', 'Fe(OH)^2+'],
    ['Al(OH)2+', 'Al(OH)^2+'],
  ])('%s → %s', (typed, ion) => {
    expect(ionSuggestion(typed)).toBe(ion);
  });
  it.each(
    'NH4+ H3O+ NO3- HSO4- AlO2- CH3COO- CO3-2 Fe^3+ Fe{3+} Fe³⁺ Cu₂⁺ Ag+ Cl- e- H2O'.split(' '),
  )('%s is left alone', (typed) => {
    expect(ionSuggestion(typed)).toBeNull();
  });
  it.each(
    'Al(OH)4- Ag(NH3)2+ B(OH)4- Ag(CN)2- Zn(OH)3- I3- Cl2+ H2+ Na2+ C6H12+ C5H11+ C12H22O11+'.split(
      ' ',
    ),
  )('%s is read as meant: the digit is a count, no such ion of that charge', (typed) => {
    expect(ionSuggestion(typed)).toBeNull();
  });
  it('names each species once, and says nothing when there is none', () => {
    expect(ionHint(['Fe2+', 'H2', 'Fe2+'])?.vi).toBe(
      'Mình đọc Fe2+ là Fe₂⁺. Nếu là ion Fe²⁺, hãy viết Fe^2+.',
    );
    expect(ionHint(['NH4+', 'H2O'])).toBeNull();
  });
});

describe('ions as learners of grades 10 to 12 type them', () => {
  const read = (typed: string) => {
    const { counts: atoms, charge } = parseFormula(typed);
    return `${[...atoms].map(([el, n]) => `${el}${String(n)}`).join(' ')} | ${String(charge)}`;
  };

  // Typed, atoms and charge read, shown.
  it.each([
    // Charge marked: "^", a space, superscripts, braces, sign first.
    ['SO4^2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4 2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4 ^2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4^ 2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4^2 -', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4 2 -', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4²⁻', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO₄²⁻', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4 ²⁻', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4{2-}', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO4-2', 'S1 O4 | -2', 'SO₄²⁻'],
    ['Fe^3+', 'Fe1 | 3', 'Fe³⁺'],
    ['Fe 3+', 'Fe1 | 3', 'Fe³⁺'],
    ['Fe³⁺', 'Fe1 | 3', 'Fe³⁺'],
    ['Fe+3', 'Fe1 | 3', 'Fe³⁺'],
    ['Cu 2+', 'Cu1 | 2', 'Cu²⁺'],
    ['Al 3+', 'Al1 | 3', 'Al³⁺'],
    ['Hg2 2+', 'Hg2 | 2', 'Hg₂²⁺'],
    ['CO3 2-', 'C1 O3 | -2', 'CO₃²⁻'],
    ['PO4 3-', 'P1 O4 | -3', 'PO₄³⁻'],
    ['HPO4 2-', 'H1 P1 O4 | -2', 'HPO₄²⁻'],
    ['Cr2O7 2-', 'Cr2 O7 | -2', 'Cr₂O₇²⁻'],
    ['CrO4²⁻', 'Cr1 O4 | -2', 'CrO₄²⁻'],
    ['[Fe(CN)6] 4-', 'Fe1 C6 N6 | -4', '[Fe(CN)₆]⁴⁻'],
    ['[Cu(NH3)4]^2+', 'Cu1 N4 H12 | 2', '[Cu(NH₃)₄]²⁺'],
    ['Zn(OH)4 2-', 'Zn1 O4 H4 | -2', 'Zn(OH)₄²⁻'],
    ['Fe(OH) 2+', 'Fe1 O1 H1 | 2', 'Fe(OH)²⁺'],
    ['Fe(OH)^2+', 'Fe1 O1 H1 | 2', 'Fe(OH)²⁺'],
    ['S 2-', 'S1 | -2', 'S²⁻'],
    // Copied from a PDF: a space before the index too.
    ['SO 4 2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['SO 4^2-', 'S1 O4 | -2', 'SO₄²⁻'],
    ['Cr 2 O 7 2 -', 'Cr2 O7 | -2', 'Cr₂O₇²⁻'],
    ['NO 3-', 'N1 O3 | -1', 'NO₃⁻'],
    ['NO 3 -', 'N1 O3 | -1', 'NO₃⁻'],
    ['NH 4+', 'N1 H4 | 1', 'NH₄⁺'],
    ['NH 4 +', 'N1 H4 | 1', 'NH₄⁺'],
    ['MnO 4-', 'Mn1 O4 | -1', 'MnO₄⁻'],
    ['HCO 3-', 'H1 C1 O3 | -1', 'HCO₃⁻'],
    ['HSO 4-', 'H1 S1 O4 | -1', 'HSO₄⁻'],
    ['H 2 PO 4 -', 'H2 P1 O4 | -1', 'H₂PO₄⁻'],
    ['I 3-', 'I3 | -1', 'I₃⁻'],
    ['Al(OH) 4-', 'Al1 O4 H4 | -1', 'Al(OH)₄⁻'],
    ['Ag(NH 3 ) 2 +', 'Ag1 N2 H6 | 1', 'Ag(NH₃)₂⁺'],
    // Charge of 1: the digit is a count.
    ['NH4+', 'N1 H4 | 1', 'NH₄⁺'],
    ['NH4 +', 'N1 H4 | 1', 'NH₄⁺'],
    ['NH₄⁺', 'N1 H4 | 1', 'NH₄⁺'],
    ['H3O+', 'H3 O1 | 1', 'H₃O⁺'],
    ['Cl -', 'Cl1 | -1', 'Cl⁻'],
    ['OH-', 'O1 H1 | -1', 'OH⁻'],
    ['NO3-', 'N1 O3 | -1', 'NO₃⁻'],
    ['HCO3-', 'H1 C1 O3 | -1', 'HCO₃⁻'],
    ['H2PO4-', 'H2 P1 O4 | -1', 'H₂PO₄⁻'],
    ['MnO4-', 'Mn1 O4 | -1', 'MnO₄⁻'],
    ['MnO4^-', 'Mn1 O4 | -1', 'MnO₄⁻'],
    ['CH3COO-', 'C2 H3 O2 | -1', 'CH₃COO⁻'],
    ['CH3NH3+', 'C1 H6 N1 | 1', 'CH₃NH₃⁺'],
    ['[Ag(NH3)2]+', 'Ag1 N2 H6 | 1', '[Ag(NH₃)₂]⁺'],
    ['Ag(NH3)2+', 'Ag1 N2 H6 | 1', 'Ag(NH₃)₂⁺'],
    ['[Al(OH)4]-', 'Al1 O4 H4 | -1', '[Al(OH)₄]⁻'],
    ['Al(OH)4-', 'Al1 O4 H4 | -1', 'Al(OH)₄⁻'],
    ['I3-', 'I3 | -1', 'I₃⁻'],
  ])('%s is read as %s, without a hint', (typed, atoms, shown) => {
    expect(read(typed)).toBe(atoms);
    expect(formatFormula(typed)).toBe(shown);
    expect(ionHint([typed])).toBeNull();
  });

  // Typed, shown (the digit read as a count), the ion the hint proposes.
  it.each([
    ['Fe2+', 'Fe₂⁺', 'Fe²⁺'],
    ['Fe3+', 'Fe₃⁺', 'Fe³⁺'],
    ['Cu2+', 'Cu₂⁺', 'Cu²⁺'],
    ['Al3+', 'Al₃⁺', 'Al³⁺'],
    ['Ca2+', 'Ca₂⁺', 'Ca²⁺'],
    ['S2-', 'S₂⁻', 'S²⁻'],
    ['O2-', 'O₂⁻', 'O²⁻'],
    ['SO42-', 'SO₄₂⁻', 'SO₄²⁻'],
    ['SO32-', 'SO₃₂⁻', 'SO₃²⁻'],
    ['CO32-', 'CO₃₂⁻', 'CO₃²⁻'],
    ['PO43-', 'PO₄₃⁻', 'PO₄³⁻'],
    ['HPO42-', 'HPO₄₂⁻', 'HPO₄²⁻'],
    ['S2O32-', 'S₂O₃₂⁻', 'S₂O₃²⁻'],
    ['Cr2O72-', 'Cr₂O₇₂⁻', 'Cr₂O₇²⁻'],
    ['CrO42-', 'CrO₄₂⁻', 'CrO₄²⁻'],
    ['MnO42-', 'MnO₄₂⁻', 'MnO₄²⁻'],
    ['[Cu(NH3)4]2+', '[Cu(NH₃)₄]₂⁺', '[Cu(NH₃)₄]²⁺'],
    ['[Fe(CN)6]3-', '[Fe(CN)₆]₃⁻', '[Fe(CN)₆]³⁻'],
    ['Cu(NH3)42+', 'Cu(NH₃)₄₂⁺', 'Cu(NH₃)₄²⁺'],
    ['Fe(OH)2+', 'Fe(OH)₂⁺', 'Fe(OH)²⁺'],
    ['Al(OH)2+', 'Al(OH)₂⁺', 'Al(OH)²⁺'],
  ])('%s is read as %s, with a hint for %s', (typed, shown, ion) => {
    expect(formatFormula(typed)).toBe(shown);
    expect(ionHint([typed])?.vi).toContain(`là ${shown}. Nếu là ion ${ion},`);
    // What the hint tells the learner to write is read as that ion.
    expect(formatFormula(ionSuggestion(typed) ?? '')).toBe(ion);
  });
});

describe('formatEquationText (UI-36: sample chips without raw ^ and ->)', () => {
  it('writes charges as superscripts and the arrow as →', () => {
    expect(formatEquationText('MnO4^- + Fe^2+ + H^+ -> Mn^2+ + Fe^3+ + H2O')).toBe(
      'MnO₄⁻ + Fe²⁺ + H⁺ → Mn²⁺ + Fe³⁺ + H₂O',
    );
    expect(formatEquationText('Fe + O2 -> Fe2O3')).toBe('Fe + O₂ → Fe₂O₃');
    expect(formatEquationText('2H2 + O2 = 2H2O')).toBe('2H₂ + O₂ → 2H₂O');
    expect(formatEquationText('Cu + HNO3 -> Cu(NO3)2 + NO + H2O')).toBe(
      'Cu + HNO₃ → Cu(NO₃)₂ + NO + H₂O',
    );
  });

  it('keeps a reversible arrow reversible (#192)', () => {
    expect(formatEquationText('N2 + 3H2 <=> 2NH3')).toBe('N₂ + 3H₂ ⇌ 2NH₃');
    expect(formatEquationText('N2O4 ⇌ 2NO2')).toBe('N₂O₄ ⇌ 2NO₂');
    expect(formatEquationText('H2 + I2 <-> 2HI')).toBe('H₂ + I₂ ⇌ 2HI');
    expect(formatEquationText('CaCO3 = CaO + CO2')).toBe('CaCO₃ → CaO + CO₂');
    expect(formatEquationText('CH4 + 2O2 -> CO2 + 2H2O')).toBe('CH₄ + 2O₂ → CO₂ + 2H₂O');
    expect(formatEquationText('Zn + 2HCl => ZnCl2 + H2')).toBe('Zn + 2HCl → ZnCl₂ + H₂');
    expect(formatEquationText('2Na + Cl2 ⟶ 2NaCl')).toBe('2Na + Cl₂ → 2NaCl');
  });
});
