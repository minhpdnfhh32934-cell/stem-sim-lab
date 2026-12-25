/**
 * What the 3D view of "Di truyền giới tính và liên kết với giới tính" draws (pure, no three.js;
 * tested against `cross()`): the parents' sex chromosomes, their gametes (each 1/2) and the four
 * cells of the cross (each 1/4), with which chromosome came from whom — a son's X is always his
 * mother's. The gene is on X only (no allele on Y, Hình 10.2). Things lie on a desk: x to the right,
 * z towards the viewer, y up; places, sizes and the pace of the four steps are illustration.
 */
import { motherGametes, type Father, type Mother, type XAllele } from '../model';

export type Vec3 = [number, number, number];
export type Origin = 'maternal' | 'paternal';

export interface Chrom {
  kind: 'X' | 'Y';
  /** The allele on X (none on Y). */
  allele: XAllele | null;
  from: Origin;
}

export interface Cell {
  egg: XAllele;
  sperm: XAllele | 'Y';
  sex: 'female' | 'male';
  /** As `cross()` writes them: two for a daughter (sorted), one for a son. */
  alleles: string;
  dominant: boolean;
  fraction: number;
  chroms: [Chrom, Chrom];
  /** The middle of its square on the board. */
  at: Vec3;
}

/** Where the picture opens: looking down on the desk. */
export const VIEW_DIR: Vec3 = [0.03, 0.92, 1];

/** The board: a square per pair of gametes, the eggs down its left edge, the sperm along its back. */
export const TILE = { w: 5.5, d: 3.9 } as const;
export const COLS = [2, 7.7] as const;
export const ROWS = [0, 4.1] as const;
export const EGG_X = -2.35;
export const SPERM_Z = -3.15;
export const PARENT_Z = -6.3;
/** Heights of the board and of the squares on it. */
export const BOARD_TOP = 0.2;
export const TILE_TOP = 0.32;
/** Radius of a cell, half the distance between its two chromosomes. */
export const CELL_R = 0.96;
export const PAIR = 0.35;

/** Each parent: its fly and the cell that holds its sex chromosomes. */
export const PARENTS = {
  mother: { fly: [-5.2, 0, PARENT_Z] as Vec3, cell: [-2.35, CELL_R, PARENT_Z] as Vec3 },
  father: { fly: [6.05, 0, PARENT_Z] as Vec3, cell: [3.5, CELL_R, PARENT_Z] as Vec3 },
} as const;
/** In a square, from its middle: the child's cell on the left, the fly it becomes on the right. */
export const CHILD_CELL: Vec3 = [-1.45, CELL_R, -0.35];
export const CHILD_FLY: Vec3 = [1.25, 0, 0.15];

export const eggPlace = (i: number): Vec3 => [EGG_X, BOARD_TOP + CELL_R, ROWS[i] ?? 0];
export const spermPlace = (j: number): Vec3 => [COLS[j] ?? 0, BOARD_TOP + CELL_R, SPERM_Z];

export function cells(mother: Mother, father: Father): Cell[] {
  const eggs = motherGametes(mother);
  const sperms = [father, 'Y'] as const;
  const out: Cell[] = [];
  eggs.forEach((egg, i) => {
    sperms.forEach((sperm, j) => {
      const male = sperm === 'Y';
      const alleles = male ? egg : [egg, sperm].sort().join('');
      out.push({
        egg,
        sperm,
        sex: male ? 'male' : 'female',
        alleles,
        dominant: alleles.includes('A'),
        fraction: 0.25,
        chroms: [
          { kind: 'X', allele: egg, from: 'maternal' },
          male
            ? { kind: 'Y', allele: null, from: 'paternal' }
            : { kind: 'X', allele: sperm, from: 'paternal' },
        ],
        at: [COLS[j] ?? 0, TILE_TOP, ROWS[i] ?? 0],
      });
    });
  });
  return out;
}

/** One chromosome drawn: where it stays, or where it sets out from and the step that moves it. */
export interface Body extends Chrom {
  start: Vec3;
  end: Vec3;
  /** Which move brings it: none (a parent's own), into the gamete, or into child `k`'s cell. */
  move: 'none' | 'gamete' | { child: number };
}

/** Every chromosome of the picture, each one following where the model says it comes from. */
export function bodies(mother: Mother, father: Father): Body[] {
  const pair = (c: Vec3, side: number): Vec3 => [c[0] + (side ? PAIR : -PAIR), c[1], c[2]];
  const out: Body[] = [];
  const parent = (own: Chrom[], cell: Vec3, gamete: (k: number) => Vec3) => {
    own.forEach((c, k) => {
      const home = pair(cell, k);
      out.push({ ...c, start: home, end: home, move: 'none' });
      out.push({ ...c, start: home, end: gamete(k), move: 'gamete' });
    });
  };
  parent(
    motherGametes(mother).map((allele): Chrom => ({ kind: 'X', allele, from: 'maternal' })),
    PARENTS.mother.cell,
    eggPlace,
  );
  parent(
    [
      { kind: 'X', allele: father, from: 'paternal' },
      { kind: 'Y', allele: null, from: 'paternal' },
    ],
    PARENTS.father.cell,
    spermPlace,
  );
  cells(mother, father).forEach((c, child) => {
    const cell: Vec3 = [c.at[0] + CHILD_CELL[0], c.at[1] + CHILD_CELL[1], c.at[2] + CHILD_CELL[2]];
    const starts = [eggPlace(Math.floor(child / 2)), spermPlace(child % 2)] as const;
    c.chroms.forEach((x, side) => {
      out.push({ ...x, start: starts[side] ?? cell, end: pair(cell, side), move: { child } });
    });
  });
  return out;
}

/** The four steps and when each is finished (s). */
export const STEPS = [
  { id: 'parents', end: 1.4 },
  { id: 'gametes', end: 3.8 },
  { id: 'fertilisation', end: 7.4 },
  { id: 'children', end: 10 },
] as const;
export const TOTAL = 10;

const smooth = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/** How far the chromosomes are on their way into the gametes (0…1). */
export const intoGametes = (t: number): number => smooth((t - 1.4) / 2.2);
/**
 * Where a gamete is on its way (into `out`): out of the parent's cell towards the viewer first,
 * then aside, so it never passes across the parent's fly.
 */
export function gameteAt(b: Body, u: number, out: Vec3): Vec3 {
  const ahead = u * (2 - u);
  out[0] = b.start[0] + (b.end[0] - b.start[0]) * u * u;
  out[1] = b.start[1] + (b.end[1] - b.start[1]) * ahead + 1.2 * u * (1 - u);
  out[2] = b.start[2] + (b.end[2] - b.start[2]) * ahead;
  return out;
}
/** How far egg and sperm are on their way to child `k`'s square (0…1), one pair after another. */
export const intoChild = (t: number, k: number): number => smooth((t - 3.9 - 0.75 * k) / 1.1);
/** How grown child `k`'s fly is (0…1). */
export const grown = (t: number, k: number): number => smooth((t - 7.5 - 0.35 * k) / 1.2);
