/**
 * The nucleons of a reaction before and after it (pure, tested): each nucleus a round heap of
 * exactly Z protons and A − Z neutrons, and the same nucleons again in the nuclei that come out.
 * On the way the nuclei come together whole, their nucleons are one heap for a moment, and only
 * then do the products part. Which nucleon goes where, the ways they take and the heaps' shape are
 * illustrations: the book gives no path, speed or mechanism, only that A and Z are the same on
 * both sides.
 */
import { BOOK_REACTIONS, missing, type Particle } from '../nucleusModel';

const NEUTRON: Particle = { A: 1, Z: 0 };
const U235: Particle = { A: 235, Z: 92 };
const MO99: Particle = { A: 99, Z: 42 };

/** X and Y of the question of tr. 97, from the conservation of A and Z. */
export const QUESTION_X = missing([NEUTRON, U235], []);
export const QUESTION_Y = missing([QUESTION_X], [MO99, { ...NEUTRON, count: 3 }]);

/** What there is before, (for the question: in between,) and after a reaction. */
export function sidesOf(id: string): readonly (readonly Particle[])[] {
  if (id === 'question')
    return [[NEUTRON, U235], [QUESTION_X], [MO99, { ...NEUTRON, count: 3 }, QUESTION_Y]];
  const r = BOOK_REACTIONS.find((x) => x.id === id);
  return r ? [r.left, r.right] : [];
}

export interface Heap {
  A: number;
  Z: number;
  x: number;
  /** Radius of the heap. */
  R: number;
}
export interface Dot {
  x: number;
  y: number;
  proton: boolean;
}
export interface Arrangement {
  heaps: Heap[];
  /** All protons first, then all neutrons: the n-th dot of two arrangements is one nucleon. */
  dots: Dot[];
  /** One name per kind, under the middle of its heaps ("3 ¹₀n"); `R`: the largest of them. */
  names: { p: Particle; x: number; R: number }[];
  /** Half the width of the row of heaps, which stands about x = 0. */
  half: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Heap radius of A dots of radius 1, a little loose. */
const heapRadius = (A: number) => (A === 1 ? 1 : 1.15 * Math.sqrt(A) + 0.4);
/** Between two heaps, in dot radii. */
const GAP = 5;

/**
 * A nucleon's radius in pixels: one for the whole way, so that every row of heaps fits the width
 * and the largest heap stands above a line of names (`label` px, as much again at the top). 0: no
 * room at all.
 */
export function dotRadius(
  ways: readonly (readonly Arrangement[])[],
  width: number,
  height: number,
  label: number,
): number {
  const all = ways.flat();
  const half = Math.max(...all.map((a) => a.half));
  const R = Math.max(...all.flatMap((a) => a.heaps.map((h) => h.R)));
  return Math.max(0, Math.min(12, (width / 2 - 16) / half, (height - 2 * label) / (2 * R)));
}

/** One side of a reaction as heaps in a row about (0, 0); the unit is a nucleon's radius. */
export function arrange(side: readonly Particle[], gap = GAP): Arrangement {
  const each = side.flatMap((p) => Array.from({ length: p.count ?? 1 }, () => p));
  const width = each.reduce((w, p) => w + 2 * heapRadius(p.A), gap * (each.length - 1));
  const protons: Dot[] = [];
  const neutrons: Dot[] = [];
  let x = -width / 2;
  const heaps = each.map(({ A, Z }) => {
    const R = heapRadius(A);
    const cx = x + R;
    x += 2 * R + gap;
    for (let k = 0; k < A; k++) {
      const r = A === 1 ? 0 : (R - 1) * Math.sqrt((k + 0.5) / A);
      // Exactly Z protons, spread evenly through the heap.
      const proton = Math.floor(((k + 1) * Z) / A) > Math.floor((k * Z) / A);
      (proton ? protons : neutrons).push({
        x: cx + r * Math.cos(k * GOLDEN),
        y: r * Math.sin(k * GOLDEN),
        proton,
      });
    }
    return { A, Z, x: cx, R };
  });
  const names = side.map((p) => {
    const mine = heaps.filter((_, i) => each[i] === p);
    const xs = mine.map((h) => h.x);
    return { p, x: (Math.min(...xs) + Math.max(...xs)) / 2, R: heapRadius(p.A) };
  });
  return { heaps, dots: [...protons, ...neutrons], names, half: width / 2 };
}

/**
 * `next` with its nucleons in the order of `prev`: the leftmost proton goes to the leftmost place
 * of a proton, and so on, so none crosses the heap to a place another one is nearer to.
 */
function follow(prev: Arrangement, next: Arrangement): Arrangement {
  const dots = [...next.dots];
  for (const proton of [true, false]) {
    const byX = (dots: readonly Dot[]) =>
      dots
        .map((_, i) => i)
        .filter((i) => dots[i]?.proton === proton)
        .sort((i, j) => (dots[i]?.x ?? 0) - (dots[j]?.x ?? 0));
    const to = byX(next.dots);
    byX(prev.dots).forEach((i, k) => {
      const d = next.dots[to[k] ?? -1];
      if (d) dots[i] = d;
    });
  }
  return { ...next, dots };
}

/**
 * The pictures each step of the bar goes through: the nuclei apart, touching, all their nucleons
 * in one heap (without a name: the book gives it none), the products touching, the products apart.
 * One nucleus alone is a heap already: it only parts, or is only made.
 */
export function wayOf(id: string): Arrangement[][] {
  const sides = sidesOf(id);
  return sides.slice(1).map((right, i) => {
    const left = sides[i] ?? [];
    const [a, b] = [arrange(left), arrange(right)];
    const way = [a];
    if (a.heaps.length > 1) way.push(arrange(left, 0));
    if (a.heaps.length > 1 && b.heaps.length > 1) {
      const all = { A: a.dots.length, Z: a.dots.filter((d) => d.proton).length };
      way.push({ ...arrange([all]), names: [] });
    }
    if (b.heaps.length > 1) way.push(arrange(right, 0));
    way.push(b);
    for (let k = 1; k < way.length; k++) {
      const [prev, next] = [way[k - 1], way[k]];
      if (prev && next) way[k] = follow(prev, next);
    }
    return way;
  });
}

/** The picture at `step` of the bar (0: before; 1, 2: after): between two of `wayOf`'s. */
export function between(
  ways: readonly (readonly Arrangement[])[],
  step: number,
): Pick<Arrangement, 'dots' | 'names'> {
  const i = Math.min(ways.length - 1, Math.max(0, Math.floor(step)));
  const way = ways[i] ?? [];
  const along = Math.min(1, Math.max(0, step - i)) * (way.length - 1);
  const k = Math.min(way.length - 2, Math.floor(along));
  const [a, b] = [way[k], way[k + 1]];
  if (!a || !b) return { dots: [], names: [] };
  const u = along - k;
  const s = u * u * (3 - 2 * u);
  // Weighed, so that both ends are exactly the arrangements themselves.
  const mix = (from: number, to: number) => from * (1 - s) + to * s;
  // The names go with their heaps; while the nucleons regroup, those of the nearer picture stay.
  const same = a.names[0] !== undefined && a.names[0].p === b.names[0]?.p;
  const names = same
    ? a.names.map((n, j) => ({ ...n, x: mix(n.x, b.names[j]?.x ?? n.x) }))
    : (u < 0.5 ? a : b).names;
  const dots = a.dots.map((d, j) => {
    const e = b.dots[j] ?? d;
    return { x: mix(d.x, e.x), y: mix(d.y, e.y), proton: d.proton };
  });
  return { dots, names };
}
