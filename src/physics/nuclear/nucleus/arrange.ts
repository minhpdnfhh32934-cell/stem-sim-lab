/**
 * The nucleons of a reaction before and after it (pure, tested): each nucleus a round heap of
 * exactly Z protons and A − Z neutrons, and the same nucleons again in the nuclei that come out.
 * Which nucleon goes where, the straight way it takes and the heaps' shape are illustrations: the
 * book gives no path, speed or mechanism, only that A and Z are the same on both sides.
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

/** One side of a reaction as heaps in a row about (0, 0); the unit is a nucleon's radius. */
export function arrange(side: readonly Particle[]): Arrangement {
  const each = side.flatMap((p) => Array.from({ length: p.count ?? 1 }, () => p));
  const width = each.reduce((w, p) => w + 2 * heapRadius(p.A), GAP * (each.length - 1));
  const protons: Dot[] = [];
  const neutrons: Dot[] = [];
  let x = -width / 2;
  const heaps = each.map(({ A, Z }) => {
    const R = heapRadius(A);
    const cx = x + R;
    x += 2 * R + GAP;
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

/** The nucleons at `step` (0: before; 1, 2: after), each on a straight line between its places. */
export function between(all: readonly Arrangement[], step: number): Dot[] {
  const i = Math.min(all.length - 2, Math.max(0, Math.floor(step)));
  const [a, b] = [all[i], all[i + 1]];
  if (!a || !b) return [];
  const u = Math.min(1, Math.max(0, step - i));
  const s = u * u * (3 - 2 * u);
  return a.dots.map((d, k) => {
    const e = b.dots[k] ?? d;
    // Weighed, so that both ends are exactly the arrangements themselves.
    return { x: d.x * (1 - s) + e.x * s, y: d.y * (1 - s) + e.y * s, proton: d.proton };
  });
}
