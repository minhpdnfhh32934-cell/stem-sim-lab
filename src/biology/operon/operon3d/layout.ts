/**
 * What the 3D view of "Điều hòa biểu hiện gene: operon lac" draws (pure, no three.js; tested
 * against the model): the DNA along x with its regions in the book's order (lacI, then the
 * operon P, O, lacZ, lacY, lacA — Hình 3.1), where the repressor, allolactose, RNA polymerase, the
 * mRNA and the enzymes end up for the model's `operon()` result, and the story that leads there
 * (`storyOf`, `momentAt`). The helix keeps the B-DNA proportions of the DNA lesson; the regions'
 * lengths, the molecules' paths and the steps' durations are illustrations (not to scale): only
 * what is bound, free, transcribed or made comes from the model.
 */
import { L } from '../../common';
import { RISE, TWIST } from '../../central/dogma3d/bdna';
import type { StoryStep } from '../../view3d/primitives/story';
import { STRUCTURAL_GENES, type OperonInput, type OperonResult } from '../model';

export type Vec3 = [number, number, number];
export type RegionId = 'lacI' | 'gap' | 'P' | 'O' | 'lacZ' | 'lacY' | 'lacA';

/** Base pairs drawn per region (illustrative; the real genes are thousands of pairs long). */
const DRAWN_BP: readonly (readonly [RegionId, number])[] = [
  ['lacI', 9],
  ['gap', 4],
  ['P', 9],
  ['O', 7],
  ['lacZ', 12],
  ['lacY', 10],
  ['lacA', 9],
];

export interface Region {
  id: RegionId;
  /** Base pairs [first, last). */
  first: number;
  last: number;
  /** Along x (scene units: 1 nm along the helix). */
  from: number;
  to: number;
}

export const REGIONS: readonly Region[] = DRAWN_BP.map(([id, bp], i) => {
  const first = DRAWN_BP.slice(0, i).reduce((s, [, n]) => s + n, 0);
  return { id, first, last: first + bp, from: first * RISE, to: (first + bp) * RISE };
});
export const BASE_PAIRS = DRAWN_BP.reduce((s, [, n]) => s + n, 0);
export const DNA_END = BASE_PAIRS * RISE;

/** A plain loop: asked in every frame (`momentAt`, `enzymeAt`). */
export function region(id: RegionId): Region {
  for (const r of REGIONS) if (r.id === id) return r;
  throw new Error(`no region ${id}`);
}
export const middle = (id: RegionId) => (region(id).from + region(id).to) / 2;
export const regionOfPair = (bp: number): RegionId =>
  REGIONS.find((r) => bp >= r.first && bp < r.last)?.id ?? 'gap';

/** The structural genes as regions, in the model's order. */
export const GENES: readonly RegionId[] = STRUCTURAL_GENES.map((g) => g.gene);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** The helix axis: DNA is never a ruler-straight rod, it bends a little (illustration). */
export const axisY = (x: number) => 0.26 * Math.sin(0.33 * x + 0.4);
export const axisZ = (x: number) => 0.55 * Math.sin(0.27 * x - 0.5);

/** x of base pair i. */
export const xOf = (i: number) => (i + 0.5) * RISE;

/** Base pairs opened on each side of the polymerase's active site. */
const BUBBLE = 3.2;
/** How open pair i is (0 paired … 1 apart) for a polymerase at `x` whose bubble is `open`. */
export function opening(i: number, x: number, open: number): number {
  if (open <= 0) return 0;
  const d = Math.abs(xOf(i) - x) / RISE;
  return open * smooth((BUBBLE + 1.5 - d) / 2.5);
}

/** Point of pair i's backbone (strand 0 coding, 1 template); an open pair stands wider apart. */
export function strandPoint(i: number, strand: 0 | 1, o: number, out: Vec3): void {
  const x = xOf(i);
  const phi = TWIST * i + strand * Math.PI;
  const r = 1 + 0.22 * o;
  out[0] = x;
  out[1] = axisY(x) + r * Math.cos(phi);
  out[2] = axisZ(x) + r * Math.sin(phi);
}

export interface OperonPlacement {
  /** The repressor (none when lacI is damaged: no working repressor is made). */
  repressor: { at: Vec3; onOperator: boolean } | null;
  /** Allolactose drawn bound to the repressor (one molecule shown). */
  allolactoseBound: boolean;
  /** Lactose molecules drawn free in the medium (an illustrative handful) when there is lactose. */
  lactoseFree: number;
  /** RNA polymerase: on the promoter, or on the structural genes it has transcribed. */
  polymerase: { at: Vec3; onGenes: boolean };
  /** The mRNA drawn along the structural genes while they are transcribed. */
  mrna: boolean;
  /** The enzymes of the structural genes, made only when these are transcribed. */
  enzymes: readonly string[];
  broken: RegionId[];
}

export const LACTOSE_SHOWN = 6;

/** Where a free repressor floats, above the regulator gene and the promoter. */
export const FREE: Vec3 = [middle('P') - 0.6, 2.75, 0.4];
/** Where the polymerase ends its run: the end of lacA. */
const RUN_END = region('lacA').to;

export function placement(input: OperonInput, r: OperonResult): OperonPlacement {
  const o = middle('O');
  const repressor =
    input.lacI === 'broken'
      ? null
      : r.repressorOnOperator
        ? { at: [o, axisY(o), axisZ(o)] as Vec3, onOperator: true }
        : { at: [...FREE] as Vec3, onOperator: false };
  const x = r.transcribed ? RUN_END : middle('P');
  return {
    repressor,
    allolactoseBound: r.allolactoseOnRepressor && repressor !== null,
    lactoseFree: input.lactose ? LACTOSE_SHOWN - (r.allolactoseOnRepressor ? 1 : 0) : 0,
    polymerase: { at: [x, axisY(x), axisZ(x)], onGenes: r.transcribed },
    mrna: r.transcribed,
    enzymes: r.transcribed ? STRUCTURAL_GENES.map((g) => g.enzyme) : [],
    broken: [
      ...(input.lacI === 'broken' ? (['lacI'] as const) : []),
      ...(input.operator === 'broken' ? (['O'] as const) : []),
    ],
  };
}

// ── The story ─────────────────────────────────────────────────────────────────────────────

type StepId = 'bind' | 'blocked' | 'induce' | 'release' | 'empty' | 'slip' | 'run' | 'enzymes';

export interface OperonStep extends StoryStep {
  id: StepId;
}

const STEP: Record<StepId, StoryStep> = {
  bind: {
    seconds: 3.6,
    text: L(
      'Gene lacI quy định protein ức chế; protein này bám vào vùng O.',
      'The gene lacI codes for the repressor, which binds O.',
    ),
  },
  blocked: {
    seconds: 3.4,
    text: L(
      'RNA polymerase ở vùng P bị protein ức chế chặn lại: các gene cấu trúc không được phiên mã.',
      'RNA polymerase on P is stopped by the repressor: the structural genes are not transcribed.',
    ),
  },
  induce: {
    seconds: 3.4,
    text: L(
      'Có lactose: allolactose liên kết với protein ức chế.',
      'With lactose: allolactose binds the repressor.',
    ),
  },
  release: {
    seconds: 3.8,
    text: L(
      'Protein ức chế thay đổi hình dạng, không bám được vào vùng O nữa và rời ra.',
      'The repressor changes shape, can no longer hold O and comes off.',
    ),
  },
  empty: {
    seconds: 2.2,
    text: L(
      'Gene lacI bị hỏng: không có protein ức chế hoạt động, vùng O để trống.',
      'lacI is damaged: there is no working repressor and O stays free.',
    ),
  },
  slip: {
    seconds: 4,
    text: L(
      'Vùng O bị hỏng: protein ức chế không bám được vào đó.',
      'O is damaged: the repressor cannot hold on to it.',
    ),
  },
  run: {
    seconds: 6.5,
    text: L(
      'RNA polymerase trượt từ P qua lacZ, lacY, lacA và tổng hợp mRNA.',
      'RNA polymerase slides from P along lacZ, lacY and lacA, making the mRNA.',
    ),
  },
  enzymes: {
    seconds: 3,
    text: L(
      'Từ mRNA, ba enzyme được tổng hợp: β-galactosidase, permease, transacetylase.',
      'From the mRNA three enzymes are made: β-galactosidase, permease, transacetylase.',
    ),
  },
};

const steps = (...ids: StepId[]): OperonStep[] => ids.map((id) => ({ id, ...STEP[id] }));
const STORIES: Record<OperonResult['reason'], readonly OperonStep[]> = {
  repressed: steps('bind', 'blocked'),
  lactose: steps('induce', 'release', 'run', 'enzymes'),
  lacIBroken: steps('empty', 'run', 'enzymes'),
  operatorBroken: steps('slip', 'run', 'enzymes'),
};

/** The steps that lead to the model's result, in order. */
export const storyOf = (r: OperonResult): readonly OperonStep[] => STORIES[r.reason];

/** What stands where at one moment of the story (written in place, nothing allocated). */
export interface OperonMoment {
  rep: {
    x: number;
    y: number;
    z: number;
    /** 0 closed on the DNA … 1 spread. */
    open: number;
    /** The same for the arm next to P: it spreads only above the polymerase, never through it. */
    openLeft: number;
  };
  /** Allolactose: 0 still free … 1 in the repressor's pocket. */
  docked: number;
  /** Allolactose is on the repressor, or on its way to it. */
  allolactose: boolean;
  pol: { x: number; y: number; z: number; /** The opened DNA in it. */ bubble: number };
  /** How far along x the genes are transcribed (null: not at all). */
  transcribedTo: number | null;
  /** The enzymes, 0 none … 1 made, in the genes' order. */
  enzymes: [number, number, number];
}

export const newMoment = (): OperonMoment => ({
  rep: { x: 0, y: 0, z: 0, open: 0, openLeft: 0 },
  docked: 0,
  allolactose: false,
  pol: { x: 0, y: 0, z: 0, bubble: 0 },
  transcribedTo: null,
  enzymes: [0, 0, 0],
});

/** A free repressor's arms rest half open; allolactose spreads them. */
const RELAXED = 0.35;
export const POL_AWAY: Vec3 = [1.4, 4.1, 0];

/** Share of the way through step `id` at time t (0 before it, 1 after it or when it never comes). */
function through(steps: readonly OperonStep[], id: StepId, t: number): number {
  let start = 0;
  for (const s of steps) {
    if (s.id === id) return clamp01((t - start) / s.seconds);
    start += s.seconds;
  }
  return 1;
}

/** Moves `out` to time t of the story of `r` (its end is `placement`). */
export function momentAt(
  steps: readonly OperonStep[],
  r: OperonResult,
  t: number,
  out: OperonMoment,
): void {
  const o = middle('O');
  const p = middle('P');
  const { rep, pol } = out;
  // On O: 1, floating free: 0. Broken O: it comes down and slides off again.
  let on: number;
  if (r.reason === 'repressed') {
    const u = through(steps, 'bind', t);
    on = smooth(u / 0.7);
    rep.open = RELAXED * (1 - smooth((u - 0.65) / 0.3));
  } else if (r.reason === 'lactose') {
    const u = through(steps, 'release', t);
    on = 1 - smooth((u - 0.3) / 0.7);
    rep.open = smooth(u / 0.4);
  } else {
    const u = through(steps, 'slip', t);
    on =
      (r.allolactoseOnRepressor ? 0.68 : 0.86) * smooth(u / 0.42) * (1 - smooth((u - 0.58) / 0.42));
    rep.open = r.allolactoseOnRepressor ? 1 : RELAXED * (1 + 0.5 * Math.sin(u * Math.PI));
  }
  // Over O at the free height first, then straight down on it (and back the same way).
  const side = smooth(on / 0.45);
  const down = smooth((on - 0.4) / 0.6);
  rep.x = lerp(FREE[0], o, side);
  rep.y = lerp(FREE[1], axisY(o), down);
  rep.z = lerp(FREE[2], axisZ(o), down);
  rep.openLeft = rep.open * (1 - smooth(down / 0.45));
  out.allolactose = r.allolactoseOnRepressor;
  out.docked = r.allolactoseOnRepressor ? smooth(through(steps, 'induce', t) / 0.8) : 0;

  const run = r.transcribed ? through(steps, 'run', t) : 0;
  // It arrives on P in the first step of a story that has room for it, and strains at the block.
  const arrive =
    r.reason === 'repressed'
      ? smooth(through(steps, 'blocked', t) / 0.35)
      : r.reason === 'lacIBroken'
        ? smooth(through(steps, 'empty', t) / 0.8)
        : 1;
  const blocked = r.reason === 'repressed' ? through(steps, 'blocked', t) : 1;
  const push = blocked < 1 ? 0.22 * Math.max(0, Math.sin((blocked - 0.4) * 5 * Math.PI)) : 0;
  const strain = blocked > 0.4 ? push * (1 - blocked) * 1.6 : 0;
  const along = smooth(run);
  const x = lerp(p, RUN_END, along) + strain;
  pol.x = lerp(POL_AWAY[0], x, arrive);
  pol.y = lerp(POL_AWAY[1], axisY(x), arrive);
  pol.z = lerp(POL_AWAY[2], axisZ(x), arrive);
  pol.bubble = r.transcribed ? smooth(run / 0.12) : 0;
  out.transcribedTo = r.transcribed && run > 0 ? pol.x : null;

  const made = r.transcribed ? through(steps, 'enzymes', t) : 0;
  for (let k = 0; k < 3; k++) out.enzymes[k] = smooth((made - 0.18 * k) / 0.5);
}

// ── mRNA ──────────────────────────────────────────────────────────────────────────────────

/** Bases of the drawn mRNA: one per base pair of the structural genes. */
export const MRNA_FIRST = region('lacZ').first;
export const MRNA_BASES = region('lacA').last - MRNA_FIRST;
/** Height of the finished mRNA above the DNA. */
const MRNA_Y = 2.7;

/** How many mRNA bases exist when transcription has reached `x`. */
export const mrnaLength = (x: number | null): number =>
  x === null ? 0 : Math.min(MRNA_BASES, Math.max(0, Math.floor(x / RISE - MRNA_FIRST + 0.5)));

/**
 * Backbone point of mRNA base k when transcription has reached `x`: at the active site it leaves
 * the template, and rises to its line above the gene it was copied from.
 */
export function mrnaPoint(k: number, x: number, out: Vec3): void {
  const px = xOf(MRNA_FIRST + k);
  const up = smooth((x - px) / 2.6);
  out[0] = px;
  out[1] = axisY(px) + lerp(0.25, MRNA_Y + 0.14 * Math.sin(px * 1.7), up);
  out[2] = axisZ(px) + lerp(0, 0.35 + 0.22 * Math.sin(px * 1.1 + 1), up);
}

/** Middle of the enzyme of gene k once made, above its part of the mRNA. */
export function enzymeAt(k: number, u: number, out: Vec3): void {
  const x = middle(GENES[k] ?? 'lacZ');
  out[0] = x;
  out[1] = axisY(x) + lerp(MRNA_Y + 0.2, 4.95 + (k === 1 ? 0.35 : 0), u);
  out[2] = axisZ(x) + 0.35;
}

/** Free lactose molecule i in the medium (it drifts a little while the story plays). */
export function lactoseAt(i: number, t: number, out: Vec3): void {
  const a = SPOTS[i % SPOTS.length] ?? SPOTS[0];
  out[0] = a[0] + 0.28 * Math.sin(0.9 * t + i * 2.1);
  out[1] = a[1] + 0.22 * Math.sin(1.2 * t + i * 1.3);
  out[2] = a[2] + 0.25 * Math.sin(0.7 * t + i);
}
const SPOTS: readonly [Vec3, ...Vec3[]] = [
  [0.2, 2.9, 0.6],
  [1.9, 3.9, -0.6],
  [2.5, 5.7, 0.2],
  [0.1, 5.1, 0.4],
  // Behind the repressor's way up from O.
  [10.9, 4.8, -2.8],
  [11.6, 3.3, 0.9],
];
