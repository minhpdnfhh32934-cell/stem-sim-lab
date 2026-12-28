/**
 * What the 3D view of "Liên kết gene và hoán vị gene" (testcross tab) draws (pure, no three.js;
 * tested against the model): one meiotic cell of the BV/bv parent in prophase I — four chromatids,
 * the B/b and V/v loci — whose two inner, non-sister chromatids cross over when the recombination
 * frequency is above 0 (an illustration of Hình 11.3); the kinds of gamete its four chromatids can
 * become (a female's meiosis makes one egg: the caption says so); and four columns whose heights are
 * the model's gamete shares (`gameteShares`), which are also the Fa shares of the testcross. Things
 * stand on a desk: x to the right, y up, z towards the viewer; places, sizes and the pace of the
 * four steps are illustration.
 */
import { GAMETES, gameteShares, type Gamete } from '../model';

export type Vec3 = [number, number, number];
export type Origin = 'maternal' | 'paternal';

/** A chromatid: the origin of its upper part (B/b locus) and of its lower part (V/v locus). */
export interface Chromatid {
  /** Where it lies along the desk, from the middle of the cell. */
  x: number;
  top: Origin;
  bottom: Origin;
}

/** Where the picture opens. */
export const VIEW_DIR: Vec3 = [0.02, 0.4, 1];

/** Heights: a column of share 1 would be COLUMN_MAX tall. */
export const COLUMN_MAX = 10;
export const COLUMN_X: Record<Gamete, number> = { BV: 0.4, bv: 3.1, Bv: 5.8, bV: 8.5 };
export const COLUMN_W = 2.1;
/** Size of the flies on the columns: all six feet stand on the column's flat top. */
export const FLY_SIZE = 0.8;
/** The dark foot every column stands on. */
export const PLINTH = 0.14;

/** The cell drawn on the left, on its stand. */
export const CELL = { at: [-5.35, 3.5, -0.4] as Vec3, r: 3.35 } as const;
/** Heights in the cell, from its middle: the chromatids' ends, centromere, loci and crossover. */
export const TIP = 2.6;
export const CENTROMERE = 1.9;
export const LOCUS_B = 1;
export const LOCUS_V = -1.3;
export const CROSS_Y = -0.1;
export const CHROMATID_R = 0.3;
/** The chromatids stand left of the cell's middle: the crossover's name has its place beside them. */
export const TETRAD_X = -0.45;
/** The BV homologue's two chromatids on the left, the bv homologue's on the right. */
export const CHROMATID_X = [-1.32, -0.58, 0.58, 1.32] as const;

/** The parents' flies in front of the cell, and the row of gametes in front of the columns. */
export const F1_AT: Vec3 = [-7.5, 0, 3.9];
export const TESTER_AT: Vec3 = [-3.3, 0, 3.9];
export const GAMETE_Z = 4;
export const GAMETE_R = 0.7;

/** How far a gamete's rod is bent aside at height y (from its middle): its gene bands sit there. */
export const rodBend = (y: number): number => -0.05 * Math.sin(3.4 * y);

export function chromatids(f: number): Chromatid[] {
  const cross = f > 0;
  const [a, b, c, d] = CHROMATID_X;
  return [
    { x: a, top: 'maternal', bottom: 'maternal' },
    // The two inner, non-sister chromatids exchange their parts below the crossover.
    { x: b, top: 'maternal', bottom: cross ? 'paternal' : 'maternal' },
    { x: c, top: 'paternal', bottom: cross ? 'maternal' : 'paternal' },
    { x: d, top: 'paternal', bottom: 'paternal' },
  ];
}

/** Where a thing at depth z must stand to be seen right below column x (the picture opens there). */
export const under = (x: number, z: number): number => 0.3 + (x - 0.3) * (1 - z / 40);

/** A gamete's two loci: upper (B or b) maternal when it carries B (the BV homologue's). */
export const gameteOrigin = (g: Gamete): { top: Origin; bottom: Origin } => ({
  top: g[0] === 'B' ? 'maternal' : 'paternal',
  bottom: g[1] === 'V' ? 'maternal' : 'paternal',
});

/** The gamete a chromatid becomes. */
export function gameteOf(c: Chromatid): Gamete {
  const g = GAMETES.find((k) => {
    const o = gameteOrigin(k);
    return o.top === c.top && o.bottom === c.bottom;
  });
  return g ?? 'BV';
}

export function columns(f: number) {
  const shares = gameteShares(f);
  return GAMETES.map((g) => ({
    gamete: g,
    share: shares[g],
    height: shares[g] * COLUMN_MAX,
    x: COLUMN_X[g],
  }));
}

/** Where the four gametes of the drawn cell end: in front of the column of their kind. */
export function gametePlaces(f: number): { gamete: Gamete; at: Vec3 }[] {
  const kinds = chromatids(f).map(gameteOf);
  return kinds.map((gamete, k) => {
    const same = kinds.filter((g) => g === gamete).length;
    // Two of one kind (no crossing over) stand side by side, one a little further back.
    const side = same < 2 ? 0 : kinds.indexOf(gamete) === k ? -1 : 1;
    return {
      gamete,
      at: [under(COLUMN_X[gamete], GAMETE_Z) + 0.42 * side, GAMETE_R, GAMETE_Z + 0.45 * side],
    };
  });
}

// ── The four steps ──────────────────────────────────────────────────────────────────────────
export const STEPS = [
  { id: 'prophase', end: 1.6 },
  { id: 'crossing', end: 4.2 },
  { id: 'gametes', end: 7.4 },
  { id: 'offspring', end: 10 },
] as const;
export const TOTAL = 10;
/** The instant the two chromatids are joined the other way round. */
export const SWITCH = 3;

const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};
/** How far the two homologues have come together (0…1). */
export const pairing = (t: number): number => smooth(t / 1.5);
/** How far the inner chromatids have bent towards each other at the crossover (0…1). */
export const bending = (t: number, f: number): number => (f > 0 ? smooth((t - 1.6) / 1.2) : 0);
export const hasCrossed = (t: number, f: number): boolean => f > 0 && t >= SWITCH;
/** How far gamete k is on its way to its place (0…1). */
export const leaving = (t: number, k: number): number => smooth((t - 4.2 - 0.12 * k) / 1.8);
/** How far the tester's gamete is on its way to gamete k (0…1). */
export const meeting = (t: number, k: number): number => smooth((t - 7.4 - 0.1 * k) / 1.2);
/** How far the columns have risen (0…1): all alike, so their heights keep the ratio of the shares. */
export const rising = (t: number): number => smooth((t - 5.9) / 1.4);
/** How grown the Fa fly on column i is (0…1). */
export const hatching = (t: number, i: number): number => smooth((t - 8.4 - 0.15 * i) / 1.1);

const bump = (d: number, width: number) => Math.exp(-(d * d) / (width * width));

/**
 * Where chromatid k runs at height y (from the middle of the cell), into `out`: sisters held
 * together at their centromere, the inner two bent until they touch at the crossover. Once joined
 * the other way round, each goes on along the other's lower part: the parts stay where they are,
 * their owners change (what a crossover does).
 */
export function chromatidAt(k: number, y: number, t: number, f: number, out: Vec3): Vec3 {
  const side = k < 2 ? -1 : 1;
  const inner = k === 1 || k === 2;
  const bend = bending(t, f);
  const near = bump(y - CENTROMERE, 0.5);
  let x = Math.abs(CHROMATID_X[k] ?? 0);
  x += (0.95 + (inner ? -0.22 : 0.22) - x) * near;
  // Living chromosomes are never ruler-straight.
  x += 0.05 * Math.sin(1.4 * y + 2.1 * k);
  if (inner) x += (0.17 - x) * bend * bump(y - CROSS_Y, 0.62);
  x = side * (x + 0.8 * (1 - pairing(t)));
  let z = 0.07 * Math.cos(1.1 * y + 1.9 * k);
  if (inner) {
    if (hasCrossed(t, f)) x *= 1 - 2 * smooth((CROSS_Y + 0.34 - y) / 0.68);
    z += (k === 1 ? 0.3 : -0.3) * bend * bump(y - CROSS_Y, 0.42);
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}
