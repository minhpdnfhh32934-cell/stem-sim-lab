/**
 * What the 3D view of "Đột biến nhiễm sắc thể" (structure tab) draws (pure, no three.js; tested
 * against the model): the chromosomes before and after (the gene letters of Hình 12.1, from
 * `structureChange`), each gene a piece of the chromosome along x, a link from each gene before to
 * where the same gene is after — none for a deleted gene, two for a duplicated one, crossing for an
 * inversion, across chromosomes for a translocation. The change itself, played on the lower row,
 * is in `change.ts`. Lengths and the place of the centromere are illustrations.
 */
import { structureChange, type Structure } from '../model';

export type Vec3 = [number, number, number];

export const GENE_W = 1;
export const CHROM_GAP = 0.85;
export const ROW_BEFORE = 1.95;
export const ROW_AFTER = -1.95;
/** Where the lesson's camera looks from; a piece that leaves its row comes straight towards it. */
export const VIEW_DIR: Vec3 = [-0.28, 0.24, 1];
/** Length of the centromere's waist. */
export const WAIST = 0.55;
/** The centromere is drawn between these neighbours (illustration: Hình 12.1 has none). */
const CENTROMERES = ['bc', '23'];

export interface Bead {
  gene: string;
  at: Vec3;
  /** Which chromosome of the row (0, 1). */
  chrom: number;
  /** Not on the chromosome it is compared with (the 2D picture's mark). */
  isNew: boolean;
}
/** The waist between two neighbouring genes. */
export interface Waist {
  pair: string;
  x: number;
}

const pairAt = (c: string, i: number) => {
  const pair = c.slice(i, i + 2);
  return CENTROMERES.includes(pair) ? pair : null;
};

function row(chroms: readonly string[], y: number, against: (i: number) => string) {
  const long = (c: string) =>
    c.length * GENE_W + Array.from(c).filter((_, i) => pairAt(c, i) !== null).length * WAIST;
  const width = chroms.reduce((s, c) => s + long(c), 0) + CHROM_GAP * (chroms.length - 1);
  let x = -width / 2 + GENE_W / 2;
  const beads: Bead[] = [];
  const waists: Waist[] = [];
  chroms.forEach((c, chrom) => {
    Array.from(c).forEach((gene, i) => {
      beads.push({ gene, at: [x, y, 0], chrom, isNew: !against(chrom).includes(gene) });
      const pair = pairAt(c, i);
      if (pair !== null) {
        waists.push({ pair, x: x + (GENE_W + WAIST) / 2 });
        x += WAIST;
      }
      x += GENE_W;
    });
    x += CHROM_GAP;
  });
  return { beads, waists };
}

export function structure3d(s: Structure) {
  const { before, after } = structureChange(s);
  const all = before.join('');
  const t = row(before, ROW_BEFORE, (i) => before[i] ?? '');
  const b = row(after, ROW_AFTER, (i) => (s === 'translocation' ? (before[i] ?? '') : all));
  const top = t.beads;
  const bottom = b.beads;
  // Each gene before links to every bead with its letter after (the letters are unique before).
  const links = top.flatMap((g) =>
    bottom.filter((a) => a.gene === g.gene).map((a) => ({ gene: g.gene, from: g.at, to: a.at })),
  );
  return { before, after, top, bottom, links, topWaists: t.waists, bottomWaists: b.waists };
}
