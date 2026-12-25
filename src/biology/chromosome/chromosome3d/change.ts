/**
 * A structural mutation as it happens on the lower row (pure, no three.js; tested against the
 * model): the row starts as the original and every segment moves to its place in the result
 * (`planOf`, `placePiece`). Which gene is lost, copied, turned or moved is read from the model's
 * letters; the paths and the steps' lengths are illustrations.
 */
import { L } from '../../common';
import type { StoryStep } from '../../view3d/primitives/story';
import type { Structure } from '../model';
import { GENE_W, ROW_AFTER, VIEW_DIR, structure3d, type Vec3 } from './layout';

/** What happens to a gene: it stays, is lost, is an added copy, turns round, changes chromosome. */
export type Role = 'still' | 'lost' | 'copy' | 'turned' | 'moved';

export interface Piece {
  /** The gene's letter; null: a centromere. */
  gene: string | null;
  role: Role;
  /** x in the original and in the result (a lost gene keeps its x0 in both). */
  x0: number;
  x1: number;
  /** Middle of the segment it moves with, before and after. */
  c0: number;
  c1: number;
  /** Chromosome it starts on. */
  chrom: number;
}

export interface Mark {
  role: 'copy' | 'turned' | 'moved';
  genes: string;
  from: number;
  to: number;
}

export interface Plan {
  structure: Structure;
  pieces: Piece[];
  /** x of the breaks in the original. */
  cuts: number[];
  /** The segments that changed, in the result. */
  marks: Mark[];
  lost: string;
}

/** Where a lost segment ends up: beside the shortened chromosome, clearly off it. */
export const LOST_AT: Vec3 = [4.5, -0.95, 0.9];
export const LOST_SCALE = 0.72;

const middle = (xs: number[]) => (Math.min(...xs) + Math.max(...xs)) / 2;

export function planOf(s: Structure): Plan {
  const d = structure3d(s);
  const original = d.top.map((b) => b.gene).join('');
  const result = d.bottom.map((b) => b.gene).join('');
  // Same genes on one chromosome in another order: what differs is the segment that turned round.
  const differs = Array.from(original).map((g, i) => s === 'inversion' && g !== result[i]);
  const first = differs.indexOf(true);
  const last = differs.lastIndexOf(true);

  const seen = new Set<string>();
  const pieces: Piece[] = [];
  const add = (gene: string, role: Role, x0: number, x1: number, chrom: number) => {
    pieces.push({ gene, role, x0, x1, c0: x0, c1: x1, chrom });
  };
  d.bottom.forEach((a, i) => {
    const from = d.top.find((b) => b.gene === a.gene);
    if (!from) return;
    let role: Role = 'still';
    if (seen.has(a.gene)) role = 'copy';
    else if (from.chrom !== a.chrom) role = 'moved';
    else if (first >= 0 && i >= first && i <= last) role = 'turned';
    seen.add(a.gene);
    add(a.gene, role, from.at[0], a.at[0], from.chrom);
  });
  for (const b of d.top) if (!seen.has(b.gene)) add(b.gene, 'lost', b.at[0], b.at[0], b.chrom);

  // A segment moves as one body: about the middle of its genes.
  for (const p of pieces) {
    const body = pieces.filter((o) => o.role === p.role && o.chrom === p.chrom);
    p.c0 = middle(body.map((o) => o.x0));
    p.c1 = middle(body.map((o) => o.x1));
  }
  const genes = [...pieces];
  for (const w of d.bottomWaists) {
    const old = d.topWaists.find((t) => t.pair === w.pair);
    const holder = genes.find((p) => p.gene === w.pair[0]);
    if (old && holder) pieces.push({ ...holder, gene: null, x0: old.x, x1: w.x });
  }

  // A break: two neighbours of the original that are not neighbours in the result.
  const cuts: number[] = [];
  d.top.forEach((b, i) => {
    const n = d.top[i + 1];
    if (n?.chrom !== b.chrom) return;
    const p = result.indexOf(b.gene);
    const q = result.indexOf(n.gene);
    if (p < 0 && q < 0) return;
    if (p < 0 || q < 0 || Math.abs(p - q) !== 1) cuts.push((b.at[0] + n.at[0]) / 2);
  });

  const marks: Mark[] = [];
  for (const role of ['copy', 'turned', 'moved'] as const)
    for (const chrom of [0, 1]) {
      const g = genes.filter((p) => p.role === role && p.chrom === chrom);
      if (g.length === 0) continue;
      const xs = g.map((p) => p.x1);
      marks.push({
        role,
        genes: g.map((p) => p.gene ?? '').join(''),
        from: Math.min(...xs) - GENE_W / 2,
        to: Math.max(...xs) + GENE_W / 2,
      });
    }
  const lost = genes.filter((p) => p.role === 'lost').map((p) => p.gene ?? '');
  return { structure: s, pieces, cuts, marks, lost: lost.join('') };
}

const list = (genes: string) => Array.from(genes).join(', ');
const SECONDS = [2.2, 4.2, 2.2, 2.4];

/** The four steps of the change (break, move, join, compare); the letters are the model's. */
export function storyOf(plan: Plan): StoryStep[] {
  // The original's letters of the segment (an inverted one is listed as it was).
  const seg = list(
    plan.structure === 'inversion'
      ? Array.from(plan.marks[0]?.genes ?? '')
          .reverse()
          .join('')
      : plan.lost || (plan.marks[0]?.genes ?? ''),
  );
  const other = list(plan.marks[1]?.genes ?? '');
  const TEXT: Record<Structure, StoryStep['text'][]> = {
    deletion: [
      L(`NST đứt ở hai bên đoạn ${seg}.`, `The chromosome breaks on both sides of ${seg}.`),
      L(`Đoạn ${seg} rời ra, không được nối lại.`, `The piece ${seg} comes off, not rejoined.`),
      L('Hai phần còn lại nối với nhau.', 'The two remaining parts join.'),
      L(`NST ngắn đi và mất các gene ${seg}.`, `The chromosome is shorter and lacks ${seg}.`),
    ],
    duplication: [
      L(`Đoạn ${seg} có thêm một bản sao.`, `The piece ${seg} gets one more copy.`),
      L('Bản sao đi vào ngay sau đoạn gốc.', 'The copy goes in right after the original piece.'),
      L('Bản sao nối liền với NST.', 'The copy joins the chromosome.'),
      L(`NST dài ra, các gene ${seg} được lặp lại.`, `The chromosome is longer, ${seg} repeated.`),
    ],
    inversion: [
      L(`NST đứt ở hai bên đoạn ${seg}.`, `The chromosome breaks on both sides of ${seg}.`),
      L('Đoạn đó đứt ra và quay ngược 180°.', 'That piece comes out and turns round by 180°.'),
      L('Đoạn đã đảo nối lại vào chỗ cũ.', 'The turned piece rejoins in the same place.'),
      L('NST đủ gene như trước, nhưng thứ tự đã đổi.', 'All genes are there, in another order.'),
    ],
    translocation: [
      L('Mỗi NST đứt ở một chỗ.', 'Each chromosome breaks at one place.'),
      L(`Đoạn ${seg} và đoạn ${other} đổi chỗ.`, `The pieces ${seg} and ${other} change places.`),
      L('Mỗi đoạn nối vào NST kia.', 'Each piece joins the other chromosome.'),
      L('Hai NST mới mang gene của nhau.', 'Two new chromosomes, each with genes of the other.'),
    ],
  };
  return TEXT[plan.structure].map((text, i) => ({ text, seconds: SECONDS[i] ?? 2 }));
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** How far each step has gone at time t (0…1 each, written in place). */
export function stepsAt(steps: readonly StoryStep[], t: number, out: number[]): void {
  let start = 0;
  for (let i = 0; i < steps.length; i++) {
    const seconds = steps[i]?.seconds ?? 1;
    out[i] = clamp01((t - start) / seconds);
    start += seconds;
  }
}

/** A chromosome bends a little (illustration): the offset of its axis at x. */
export const bendY = (x: number) => 0.2 * Math.sin(0.75 * x + 0.6);
export const bendZ = (x: number) => 0.42 * Math.sin(0.5 * x - 0.4);
const slopeY = (x: number) => 0.15 * Math.cos(0.75 * x + 0.6);
const slopeZ = (x: number) => 0.21 * Math.cos(0.5 * x - 0.4);

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Turn in the picture's plane, and out of it (following the bend). */
  turn: number;
  yaw: number;
  scale: number;
  /** 0 its own colour … 1 faded (a lost gene). */
  fade: number;
}
export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, turn: 0, yaw: 0, scale: 1, fade: 0 });

/** A segment of a resting row at x. */
export function rest(x: number, rowY: number, out: Pose): void {
  out.x = x;
  out.y = rowY + bendY(x);
  out.z = bendZ(x);
  out.turn = Math.atan(slopeY(x));
  out.yaw = -Math.atan(slopeZ(x));
  out.scale = 1;
  out.fade = 0;
}

/** Out of the row without a shift on screen: the pieces beside it stay where they are seen. */
function towardsViewer(h: number, out: Pose): void {
  out.x += VIEW_DIR[0] * h;
  out.y += VIEW_DIR[1] * h;
  out.z += VIEW_DIR[2] * h;
}

/** Piece `p` of the lower row when the steps have gone `u` = [break, move, join, compare]. */
export function placePiece(p: Piece, s: Structure, u: readonly number[], out: Pose): void {
  const cut = smooth(u[0] ?? 0);
  const move = u[1] ?? 0;
  const join = smooth(u[2] ?? 0);
  const d = p.x0 - p.c0;
  switch (p.role) {
    case 'still': {
      // A gap opens before the copy arrives; it closes after the lost piece has gone.
      const go = s === 'duplication' ? smooth(move / 0.55) : join;
      rest(lerp(p.x0, p.x1, go), ROW_AFTER, out);
      return;
    }
    case 'lost': {
      const away = smooth(move);
      const scale = lerp(1, LOST_SCALE, away);
      const turn = -0.3 * away;
      const cx = lerp(p.c0, LOST_AT[0], away);
      rest(cx + d * scale, ROW_AFTER, out);
      out.x = cx + d * scale * Math.cos(turn);
      out.y =
        lerp(out.y, ROW_AFTER + LOST_AT[1] + d * scale * Math.sin(turn), away) -
        0.35 * cut * (1 - away) -
        // Under the loose end and its letter, not through them.
        1.1 * Math.sin(Math.PI * away);
      out.z = lerp(out.z + 0.7 * cut, LOST_AT[2], away);
      out.turn = lerp(out.turn, turn, away);
      out.yaw *= 1 - away;
      out.scale = scale;
      out.fade = 0.55 * away;
      return;
    }
    case 'copy': {
      // Out of the original piece, over to the gap, and in.
      const go = smooth((move - 0.25) / 0.75);
      rest(lerp(p.c0, p.c1, go) + d, ROW_AFTER, out);
      const off = cut * (1 - join);
      out.y += 0.85 * off;
      towardsViewer(1.2 * off, out);
      return;
    }
    case 'turned': {
      const turn = Math.PI * smooth(move);
      rest(p.c0 + d * Math.cos(turn), ROW_AFTER, out);
      // While it is out of the row it is one stiff piece.
      const flat = Math.sin(turn);
      out.y = lerp(out.y, ROW_AFTER + bendY(p.c0), flat) + d * flat;
      towardsViewer(1.1 * cut * (1 - join), out);
      out.turn = out.turn * (1 - flat) + turn;
      out.yaw *= 1 - flat;
      return;
    }
    case 'moved': {
      const go = smooth(move);
      rest(lerp(p.x0, p.x1, go), ROW_AFTER, out);
      // The two pieces pass each other, one in front, one behind.
      const side = (p.chrom === 0 ? 1 : -1) * cut * (1 - join);
      const arc = 1 - (1 - Math.sin(Math.PI * go)) ** 2;
      out.y += side * (0.6 + (p.chrom === 0 ? 0.7 : 1) * arc);
      towardsViewer(side * (0.5 + 1.1 * arc), out);
      return;
    }
  }
}

/**
 * How far the lower row's letters stand off their segments: beside them at rest (1), on them while
 * pieces are loose (0), so that no letter ever lies on another gene that passes by.
 */
export const letterOut = (u: readonly number[]): number =>
  1 - smooth((u[0] ?? 0) / 0.8) * (1 - smooth(((u[2] ?? 0) - 0.6) / 0.4));

/** The letters of the lower row as they stand now, left to right (a lost gene has left it). */
export function orderNow(plan: Plan, u: readonly number[]): string {
  const pose = newPose();
  return plan.pieces
    .filter((p) => p.gene !== null && (p.role !== 'lost' || (u[1] ?? 0) === 0))
    .map((p) => {
      placePiece(p, plan.structure, u, pose);
      return { gene: p.gene ?? '', x: pose.x };
    })
    .sort((a, b) => a.x - b.x)
    .map((g) => g.gene)
    .join('');
}
