/**
 * One round of a metal's reaction as particles: its atoms leave the plate as ions, the electrons
 * they leave behind go to the other substance (through a wire in a cell), which turns into its
 * products. Every number is the balanced ionic equation's; places are the drawing's.
 */
import { ease, lerp } from '@/biology/division/division3d/math';
import { hops } from '../electrons';
import { termText, type Couple, type Reaction, type Term } from './model';

export interface Exchange {
  atom: string;
  ion: string;
  atoms: number;
  electrons: number;
  taken: readonly string[];
  made: readonly string[];
}

const flat = (terms: readonly Term[], k: number) =>
  terms.flatMap(([n, s]) => Array.from({ length: n * k }, () => s));

export function exchange({ reductant, oxidant }: Reaction): Exchange {
  let electrons = reductant.n;
  while (electrons % oxidant.n) electrons += reductant.n;
  const rounds = electrons / oxidant.n;
  return {
    atom: reductant.red[0]?.[1] ?? '',
    ion: reductant.ox[0]?.[1] ?? '',
    atoms: electrons / reductant.n,
    electrons,
    taken: flat(oxidant.ox, rounds),
    made: flat(oxidant.red, rounds),
  };
}

/** A metal that does not react: the plate in the solution, one round of the other couple's ions. */
export const standing = (metal: Couple, against: Couple): Exchange => ({
  atom: metal.red[0]?.[1] ?? '',
  ion: metal.ox[0]?.[1] ?? '',
  atoms: 0,
  electrons: 0,
  taken: flat(against.ox, 1),
  made: [],
});

/** How far each part has gone, 0…1. A plate on its own has no wire: `wire` is 1 from the start. */
export interface Progress {
  leave: number;
  wire: number;
  take: number;
}

/** A plate in its solution. `out`: the side (−1 left, 1 right) its particles use. */
export interface Plate {
  x: number;
  /** Top of the plate, of the liquid, and the first row of particles. */
  top: number;
  liquid: number;
  row: number;
  out: -1 | 1;
}

export interface Mark {
  kind: 'metal' | 'other' | 'electron';
  /** Formula, or 'e'. */
  text: string;
  x: number;
  y: number;
}

const EDGE = 24;
const ROW = 27;
const ROWS = 3;

/** Every particle at a moment. `wire`: the corners between the two plates (none: one plate). */
export function marksAt(
  x: Exchange,
  { leave, wire, take }: Progress,
  anode: Plate,
  cathode: Plate,
  corners: readonly (readonly [number, number])[] = [],
): Mark[] {
  const near = (p: Plate, i: number) => ({
    x: p.x + p.out * (EDGE + Math.floor(i / ROWS) * ROW),
    y: p.row + (i % ROWS) * ROW,
  });
  const far = (p: Plate, i: number) => ({ ...near(p, i), x: near(p, i).x + p.out * 30 });
  const between = (a: { x: number; y: number }, b: { x: number; y: number }, u: number) => ({
    x: lerp(a.x, b.x, u),
    y: lerp(a.y, b.y, u),
  });
  const marks: Mark[] = [];
  for (let i = 0; i < x.atoms; i++)
    marks.push({
      kind: 'metal',
      text: leave > 0 ? x.ion : x.atom,
      ...between(near(anode, i), far(anode, i), ease(leave)),
    });
  // To the plate in the first half, away from it as something else in the second.
  const come = ease(Math.min(1, 2 * take));
  const go = ease(Math.max(0, 2 * take - 1));
  if (take < 0.5)
    x.taken.forEach((text, i) => {
      marks.push({ kind: 'other', text, ...between(far(cathode, i), near(cathode, i), come) });
    });
  else
    x.made.forEach((text, i) => {
      const at = near(cathode, i);
      const end =
        text === 'H2'
          ? // Two at the surface, the third below: no way crosses another's.
            {
              x: cathode.x + cathode.out * (EDGE + ROW * (i % 2)),
              y: cathode.liquid + 6 + ROW * Math.floor(i / 2),
            }
          : /[+-]$/.test(text)
            ? far(cathode, i)
            : at;
      marks.push({ kind: 'other', text, ...between(at, end, go) });
    });
  // The electrons: in the plate once their atom has left, and until the other substance has them.
  if (leave > 0 && take < 0.5)
    for (const [k, u] of hops(x.electrons, wire).entries()) {
      const slot = (p: Plate) => ({
        x: p.x + (k % 2 ? 5 : -5),
        y: p.row + Math.floor(k / 2) * ROW,
      });
      const path = [slot(anode), ...corners.map(([cx, cy]) => ({ x: cx, y: cy })), slot(cathode)];
      marks.push({ kind: 'electron', text: 'e', ...along(path, u) });
    }
  return marks;
}

/** The point at `u` of the length of a broken line. */
export function along(path: readonly { x: number; y: number }[], u: number) {
  const lengths = path.slice(1).map((p, i) => {
    const a = path[i] ?? p;
    return Math.hypot(p.x - a.x, p.y - a.y);
  });
  let left = u * lengths.reduce((s, l) => s + l, 0);
  for (const [i, l] of lengths.entries()) {
    const [a, b] = [path[i], path[i + 1]];
    if (a && b && (left <= l || i === lengths.length - 1)) {
      const f = l === 0 ? 0 : Math.min(1, left / l);
      return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) };
    }
    left -= l;
  }
  return { x: path[0]?.x ?? 0, y: path[0]?.y ?? 0 };
}

/** The particles as labelled discs, the electrons as dots over them. */
export function drawMarks(
  ctx: CanvasRenderingContext2D,
  css: (token: string) => string,
  marks: readonly Mark[],
): void {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 12px system-ui, sans-serif';
  for (const m of marks) {
    ctx.beginPath();
    if (m.kind === 'electron') {
      ctx.fillStyle = css('--accent');
      ctx.arc(m.x, m.y, 4.5, 0, 2 * Math.PI);
      ctx.fill();
      // Seen on the dark plate too.
      ctx.strokeStyle = css('--bg-panel');
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = css('--bg-panel');
    ctx.strokeStyle = css(m.kind === 'metal' ? '--chart-2' : '--chart-4');
    const text = termText(m.text);
    const half = Math.max(12, ctx.measureText(text).width / 2 + 4);
    ctx.roundRect(m.x - half, m.y - 12, 2 * half, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = css('--text');
    ctx.fillText(text, m.x, m.y + 1);
  }
  ctx.restore();
}
