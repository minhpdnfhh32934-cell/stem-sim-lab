import { z } from 'zod';
import raw from '@data/molecules.json';
import {
  LocalizedTextSchema,
  ReviewStatusSchema,
  loadDataset,
  type LocalizedText,
  type Source,
} from '@/core/data/dataset';
import { normalizeForSearch } from '@/app/catalog';
import { canonicalFormulaText } from '../formula';
import { GROUPS } from '../molecule/groups';
import { elementBySymbol } from './elements';

const AtomSchema = z.object({
  el: z.string(),
  sym: z.number().int(),
  xyz: z.tuple([z.number(), z.number(), z.number()]),
  /** 2D depiction coordinates (RDKit CoordGen) for Lewis-style drawings; not a geometry. */
  xy: z.tuple([z.number(), z.number()]),
  charge: z.number().int(),
});
const BondSchema = z.object({
  a: z.number().int(),
  b: z.number().int(),
  order: z.number().int().min(1).max(3),
  aromatic: z.boolean(),
});
const MoleculeSchema = z.object({
  id: z.string(),
  name: LocalizedTextSchema,
  aliases: z.array(z.string()),
  category: z.enum(['inorganic', 'organic', 'ion']),
  /** Functional groups found by the data script's SMARTS patterns (organic molecules only). */
  groups: z.array(z.enum(GROUPS)).optional(),
  smiles: z.string(),
  formula: z.string(),
  /** Formula as written in textbooks, e.g. "C2H5OH" (same atoms as `formula`). */
  display_formula: z.string(),
  /** Molecular formula of a carbon compound written out of Hill order ("HCN"), with its source. */
  molecular_formula: z.string().optional(),
  molecular_formula_source: z.string().optional(),
  molar_mass: z.number().positive(),
  atoms: z.array(AtomSchema).min(1),
  bonds: z.array(BondSchema),
  geometry_method: z.enum(['mmff94', 'uff', 'experimental', 'vsepr-ideal']),
  reference: z
    .object({
      bonds: z.record(z.string(), z.number()).optional(),
      angles: z.record(z.string(), z.number()).optional(),
    })
    .nullable(),
  experimental: z.object({ r: z.number(), angle: z.number().optional() }).nullable(),
  review_status: ReviewStatusSchema,
});
export type Molecule = z.infer<typeof MoleculeSchema>;
export type Atom = z.infer<typeof AtomSchema>;
export type Bond = z.infer<typeof BondSchema>;

const dataset = loadDataset('molecules', MoleculeSchema, raw);
export const MOLECULES: readonly Molecule[] = dataset.items;
export const MOLECULES_SOURCE: Source = {
  ...dataset.source,
  en: '3D structures made with RDKit 2026.03.6 (ETKDG v3 + MMFF94/UFF); hypervalent molecules: ideal VSEPR geometry with bond length = sum of the covalent radii of Cordero 2008. Reference data: NIST CCCBDB (experimental).',
};

export function moleculeById(id: string): Molecule | undefined {
  return MOLECULES.find((m) => m.id === id);
}

export type Vec3 = readonly [number, number, number];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3) => Math.sqrt(dot(a, a));
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / (norm(a) || 1));

/** Distance between atoms i and j (Å). */
export function distance(m: Molecule, i: number, j: number): number {
  const a = m.atoms[i];
  const b = m.atoms[j];
  return a && b ? norm(sub(a.xyz, b.xyz)) : NaN;
}

/** Angle i–j–k at atom j (degrees). */
export function angle(m: Molecule, i: number, j: number, k: number): number {
  const a = m.atoms[i];
  const b = m.atoms[j];
  const c = m.atoms[k];
  if (!a || !b || !c) return NaN;
  const u = sub(a.xyz, b.xyz);
  const v = sub(c.xyz, b.xyz);
  const cos = dot(u, v) / (norm(u) * norm(v));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

export function neighbors(m: Molecule, i: number): number[] {
  const out: number[] = [];
  for (const b of m.bonds) {
    if (b.a === i) out.push(b.b);
    else if (b.b === i) out.push(b.a);
  }
  return out;
}

/** Valence electrons of a main-group element (group 1–2 → group, 13–18 → group − 10). */
export function valenceElectrons(symbol: string): number | null {
  const e = elementBySymbol(symbol);
  if (!e || e.group === null) return null;
  if (e.group <= 2) return e.group;
  if (e.group >= 13) return e.group - 10;
  return null;
}

/** Non-bonding electrons on atom i: valence − formal charge − Σ bond orders (Lewis), ≥ 0. */
function nonbonding(m: Molecule, i: number): number {
  const a = m.atoms[i];
  if (!a || a.el === 'H') return 0;
  const v = valenceElectrons(a.el);
  if (v === null) return 0;
  const bonded = m.bonds.filter((b) => b.a === i || b.b === i).reduce((s, b) => s + b.order, 0);
  return Math.max(0, v - a.charge - bonded);
}

/** Lone pairs on atom i from its valence electrons, formal charge and bond orders (Lewis). */
export function lonePairs(m: Molecule, i: number): number {
  return Math.floor(nonbonding(m, i) / 2);
}

/** 1 when atom i keeps an odd number of electrons (an unpaired electron, e.g. N in NO), else 0. */
export function unpairedOn(m: Molecule, i: number): number {
  return nonbonding(m, i) % 2;
}

export type GeometryId =
  | 'linear'
  | 'trigonalPlanar'
  | 'bent'
  | 'tetrahedral'
  | 'trigonalPyramidal'
  | 'trigonalBipyramidal'
  | 'seesaw'
  | 'tShaped'
  | 'octahedral'
  | 'squarePyramidal'
  | 'squarePlanar';

export const GEOMETRY: Record<GeometryId, { name: LocalizedText; ideal: string }> = {
  linear: { name: { vi: 'Đường thẳng', en: 'Linear' }, ideal: '180°' },
  trigonalPlanar: { name: { vi: 'Tam giác phẳng', en: 'Trigonal planar' }, ideal: '120°' },
  bent: { name: { vi: 'Gấp khúc (chữ V)', en: 'Bent (V-shaped)' }, ideal: '< 109,5°' },
  tetrahedral: { name: { vi: 'Tứ diện', en: 'Tetrahedral' }, ideal: '109,5°' },
  trigonalPyramidal: {
    name: { vi: 'Chóp tam giác', en: 'Trigonal pyramidal' },
    ideal: '< 109,5°',
  },
  trigonalBipyramidal: {
    name: { vi: 'Lưỡng chóp tam giác', en: 'Trigonal bipyramidal' },
    ideal: '90°, 120°',
  },
  seesaw: { name: { vi: 'Cái bập bênh', en: 'Seesaw' }, ideal: '< 90°, < 120°' },
  tShaped: { name: { vi: 'Chữ T', en: 'T-shaped' }, ideal: '< 90°' },
  octahedral: { name: { vi: 'Bát diện', en: 'Octahedral' }, ideal: '90°' },
  squarePyramidal: { name: { vi: 'Chóp vuông', en: 'Square pyramidal' }, ideal: '< 90°' },
  squarePlanar: { name: { vi: 'Vuông phẳng', en: 'Square planar' }, ideal: '90°' },
};

/** VSEPR class AXₙEₘ → molecular shape (standard VSEPR table). */
const SHAPES: Record<string, GeometryId> = {
  '2,0': 'linear',
  '3,0': 'trigonalPlanar',
  '2,1': 'bent',
  '4,0': 'tetrahedral',
  '3,1': 'trigonalPyramidal',
  '2,2': 'bent',
  '5,0': 'trigonalBipyramidal',
  '4,1': 'seesaw',
  '3,2': 'tShaped',
  '2,3': 'linear',
  '6,0': 'octahedral',
  '5,1': 'squarePyramidal',
  '4,2': 'squarePlanar',
};

export interface Vsepr {
  atom: number;
  n: number;
  e: number;
  label: string;
  geometry: GeometryId | null;
}

/** VSEPR description of atom i (only meaningful when it has ≥ 2 neighbours). */
export function vsepr(m: Molecule, i: number): Vsepr {
  const n = neighbors(m, i).length;
  const e = lonePairs(m, i);
  const label = `AX${n > 1 ? sub2(n) : n === 1 ? '' : '₀'}${e ? `E${e > 1 ? sub2(e) : ''}` : ''}`;
  return { atom: i, n, e, label, geometry: SHAPES[`${n},${e}`] ?? null };
}
/** The shape's ideal angle(s); a bent AX₂E centre comes from the triangle, AX₂E₂ from the tetrahedron. */
export function idealAngle({ geometry, e }: Pick<Vsepr, 'geometry' | 'e'>): string {
  if (!geometry) return '—';
  return geometry === 'bent' && e === 1 ? '< 120°' : GEOMETRY[geometry].ideal;
}
const SUBS = '₀₁₂₃₄₅₆₇₈₉';
function sub2(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUBS[Number(d)] ?? d)
    .join('');
}

const heavyNeighbors = (m: Molecule, i: number) =>
  neighbors(m, i).filter((j) => m.atoms[j]?.el !== 'H').length;

/**
 * The molecule's "centre" for VSEPR: a non-hydrogen atom bonded to the most non-hydrogen
 * atoms (a CH3 or NH2 end group is never the centre), then the one with the most neighbours in
 * total, then the less electronegative element (the usual textbook rule), then the first.
 */
export function centralAtom(m: Molecule): number {
  const en = (i: number) => elementBySymbol(m.atoms[i]?.el ?? '')?.en_pauling ?? Infinity;
  const heavy = (i: number) => (m.atoms[i]?.el === 'H' ? 0 : 1);
  let best = 0;
  m.atoms.forEach((_, i) => {
    const d =
      heavy(i) - heavy(best) ||
      heavyNeighbors(m, i) - heavyNeighbors(m, best) ||
      neighbors(m, i).length - neighbors(m, best).length ||
      en(best) - en(i);
    if (d > 0) best = i;
  });
  return best;
}

/**
 * True when the skeleton has branch points that are not symmetry-equivalent (e.g. ethyl
 * acetate, glycine, toluene): no single atom describes the shape, so the panel does not show
 * one "central atom" VSEPR class.
 */
export function hasSeveralCentres(m: Molecule): boolean {
  const classes = new Set<number>();
  m.atoms.forEach((a, i) => {
    if (a.el !== 'H' && heavyNeighbors(m, i) >= 2) classes.add(a.sym);
  });
  return classes.size > 1;
}

export type BondPolarity = 'nonpolar' | 'polar' | 'ionic';

/**
 * Bond type from the Pauling electronegativity difference, with the thresholds of SGK Hóa học 10
 * KNTT, Bài 12, Bảng 12.1 (printed p. 59, read 15/11/2026): 0 ≤ |Δχ| < 0,4 non-polar covalent,
 * 0,4 ≤ |Δχ| < 1,7 polar covalent, |Δχ| ≥ 1,7 ionic (the book's footnote: "trừ một số trường hợp
 * ngoại lệ như: HF, MnI₂,…").
 */
export function bondPolarity(deltaEn: number): BondPolarity {
  if (deltaEn < 0.4) return 'nonpolar';
  if (deltaEn < 1.7) return 'polar';
  return 'ionic';
}

/**
 * |Δχ| of two elements, rounded to the 2 decimals the Pauling values have: 3.44 − 3.04 is
 * 0.3999… in floating point, and N–O must read 0,40 (polar), not fall under the 0,4 threshold.
 */
export function paulingDelta(a: string, b: string): number | null {
  const x = elementBySymbol(a)?.en_pauling ?? null;
  const y = elementBySymbol(b)?.en_pauling ?? null;
  return x === null || y === null ? null : Math.round(Math.abs(x - y) * 100) / 100;
}

/**
 * Qualitative partial charge sign per atom: the sum of the signed electronegativity differences of
 * its polar bonds only (|Δχ| ≥ 0,4, SGK Bảng 12.1; a non-polar C–H, 0,35, adds nothing), each read
 * to 2 decimals like `paulingDelta` (N–O is 0,40, polar, and gives O a δ−).
 */
export function partialSigns(m: Molecule): ('+' | '−' | '')[] {
  const acc = m.atoms.map(() => 0);
  for (const b of m.bonds) {
    const xa = elementBySymbol(m.atoms[b.a]?.el ?? '')?.en_pauling ?? null;
    const xb = elementBySymbol(m.atoms[b.b]?.el ?? '')?.en_pauling ?? null;
    if (xa === null || xb === null) continue;
    if (
      bondPolarity(paulingDelta(m.atoms[b.a]?.el ?? '', m.atoms[b.b]?.el ?? '') ?? 0) === 'nonpolar'
    ) {
      continue;
    }
    acc[b.a] = (acc[b.a] ?? 0) + (xa - xb);
    acc[b.b] = (acc[b.b] ?? 0) + (xb - xa);
  }
  return acc.map((sum) => {
    const d = Math.round(sum * 100) / 100;
    return d >= 0.4 ? '−' : d <= -0.4 ? '+' : '';
  });
}

export function deltaEn(m: Molecule, b: Bond): number | null {
  return paulingDelta(m.atoms[b.a]?.el ?? '', m.atoms[b.b]?.el ?? '');
}

export type MolecularPolarity = 'nonpolar' | 'weak' | 'polar' | 'ion' | 'unknown';

/**
 * Qualitative molecular polarity: vector sum of bond dipoles (Δχ along each bond, towards
 * the more electronegative atom) plus, for neutral molecules, the dipole of the formal
 * charges averaged over resonance-equivalent atoms. Result is in "Δχ·unit-vector" units —
 * a qualitative indicator, not a dipole moment in debye.
 */
export function polarity(m: Molecule): {
  verdict: MolecularPolarity;
  magnitude: number;
  /** Direction of the net dipole arrow (towards δ−), in molecule coordinates. */
  vector: Vec3;
} {
  const net = m.atoms.reduce((s, a) => s + a.charge, 0);
  if (net !== 0) return { verdict: 'ion', magnitude: NaN, vector: [0, 0, 0] };
  let sum: Vec3 = [0, 0, 0];
  for (const b of m.bonds) {
    const A = m.atoms[b.a];
    const B = m.atoms[b.b];
    const xa = elementBySymbol(A?.el ?? '')?.en_pauling ?? null;
    const xb = elementBySymbol(B?.el ?? '')?.en_pauling ?? null;
    if (!A || !B) continue;
    if (xa === null || xb === null)
      return { verdict: 'unknown', magnitude: NaN, vector: [0, 0, 0] };
    sum = add(sum, scale(unit(sub(B.xyz, A.xyz)), xb - xa));
  }
  // Formal charges averaged over symmetry-equivalent atoms (resonance).
  const classes = new Map<number, { q: number; count: number }>();
  for (const a of m.atoms) {
    const c = classes.get(a.sym) ?? { q: 0, count: 0 };
    classes.set(a.sym, { q: c.q + a.charge, count: c.count + 1 });
  }
  for (const a of m.atoms) {
    const c = classes.get(a.sym);
    const q = c ? c.q / c.count : 0;
    // Negative charge attracts the dipole arrow (chemistry convention: arrow → δ−).
    sum = add(sum, scale(a.xyz, -q));
  }
  const mag = norm(sum);
  return {
    verdict: mag < 0.05 ? 'nonpolar' : mag < 0.3 ? 'weak' : 'polar',
    magnitude: mag,
    vector: sum,
  };
}

/**
 * Directions of the lone pairs on atom i (unit vectors), placed by minimising repulsion
 * with the bonds on the unit sphere. Illustration only.
 */
export function lonePairDirections(m: Molecule, i: number): Vec3[] {
  const count = lonePairs(m, i);
  const center = m.atoms[i];
  if (!count || !center) return [];
  const bonds = neighbors(m, i).map((j) => unit(sub(m.atoms[j]?.xyz ?? center.xyz, center.xyz)));
  const base = unit(scale(bonds.reduce<Vec3>(add, [0, 0, 0]), -1));
  const seed: Vec3 = norm(base) > 0.1 ? base : [0, 0, 1];
  // Deterministic initial spread around the seed direction.
  let lps: Vec3[] = Array.from({ length: count }, (_, k) => {
    const a = (2 * Math.PI * k) / count;
    const perp = unit(Math.abs(seed[0]) < 0.9 ? [0, -seed[2], seed[1]] : [-seed[2], 0, seed[0]]);
    const perp2: Vec3 = [
      seed[1] * perp[2] - seed[2] * perp[1],
      seed[2] * perp[0] - seed[0] * perp[2],
      seed[0] * perp[1] - seed[1] * perp[0],
    ];
    return unit(add(seed, add(scale(perp, 0.6 * Math.cos(a)), scale(perp2, 0.6 * Math.sin(a)))));
  });
  for (let it = 0; it < 300; it++) {
    lps = lps.map((u, k) => {
      let f: Vec3 = [0, 0, 0];
      const push = (v: Vec3, w: number) => {
        const d = sub(u, v);
        const r = norm(d) || 1e-6;
        f = add(f, scale(d, w / (r * r * r)));
      };
      bonds.forEach((b) => {
        push(b, 1);
      });
      lps.forEach((v, j) => {
        if (j !== k) push(v, 1.3);
      });
      const tangential = sub(f, scale(u, dot(f, u)));
      return unit(add(u, scale(tangential, 0.05)));
    });
  }
  return lps;
}

/**
 * Molecular formula as Vietnamese textbooks write it: Hill order for carbon compounds ("C2H6O"
 * for ethanol) unless the data gives a cited exception ("HCN", not Hill's "CHN"), the textbook
 * order otherwise ("NH3", "HCl", not Hill's "H3N", "ClH").
 */
export function textbookFormula(
  m: Pick<Molecule, 'formula' | 'display_formula' | 'molecular_formula'>,
): string {
  return m.molecular_formula ?? (/^C(?![a-z])/.test(m.formula) ? m.formula : m.display_formula);
}

/** "C2H4O2" → "C₂H₄O₂", "CO3-2" → "CO₃²⁻" (RDKit formula format). */
export function prettyFormula(f: string): string {
  const m = /^(.*?)([+-])(\d*)$/.exec(f);
  const body = m?.[1] ?? f;
  const charge = m ? `${m[3] && m[3] !== '1' ? toSup(m[3]) : ''}${m[2] === '+' ? '⁺' : '⁻'}` : '';
  return body.replace(/\d+/g, (d) => sub2(Number(d))) + charge;
}
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function toSup(s: string): string {
  return s
    .split('')
    .map((d) => SUPS[Number(d)] ?? d)
    .join('');
}

/** A formula as text without bond marks or spaces: "CH2=CH–CH3" and "CH2=CHCH3" are the same. */
const formulaKey = (s: string) =>
  canonicalFormulaText(s)
    .replace(/[\s=≡–-]/g, '')
    .toLowerCase();

/** Search by Vietnamese/English name, alias, formula (with or without subscripts) or SMILES. */
export function findMolecules(query: string): Molecule[] {
  const q = normalizeForSearch(query.replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))));
  if (!q) return [...MOLECULES];
  const key = formulaKey(query);
  return MOLECULES.filter(
    (m) =>
      normalizeForSearch(m.name.vi).includes(q) ||
      normalizeForSearch(m.name.en).includes(q) ||
      m.aliases.some((a) => normalizeForSearch(a).includes(q)) ||
      m.formula.toLowerCase() === q.replace(/\s/g, '') ||
      // As the app writes it: `formula` is RDKit's Hill order (H3N), `display_formula` is NH3.
      formulaKey(m.display_formula) === key ||
      m.smiles === query.trim(),
  );
}
