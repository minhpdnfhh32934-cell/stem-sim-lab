/**
 * How a biomolecule is turned for its pictures (pure maths): the data's conformer rotated as a
 * whole, so that seen from the front (+z) no atom's disc covers another one and a learner counts
 * exactly the formula's atoms; of the views that show them all, the widest one. A long molecule
 * then lies along the picture's diagonal, which also leaves room for the names. A rotation only:
 * bond lengths, angles and the mirror image (chirality) are the data's.
 */
import type { Biomolecule, PartId } from './data';
import { atomRadius } from './look';

type V3 = [number, number, number];

/** Directions tried over the half sphere (a view from behind shows the same discs). */
const VIEWS = 1200;
/** A gap between two discs (Å) wide enough: beyond it the widest view wins. */
const CLEAR = 0.2;
/** Width / height the turned molecule fills best (the stage between its controls). */
const ASPECT = 1.35;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Smallest gap (Å) between the discs of two atoms seen from the front; < 0: one covers another. */
export function frontGap(m: Biomolecule): number {
  let gap = Infinity;
  const r = m.atoms.map((a) => atomRadius(a.el));
  m.atoms.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      const b = m.atoms[j];
      if (!b) continue;
      const d = Math.hypot(a.xyz[0] - b.xyz[0], a.xyz[1] - b.xyz[1]);
      gap = Math.min(gap, d - (r[i] ?? 0) - (r[j] ?? 0));
    }
  });
  return gap;
}

const turned = (m: Biomolecule, x: V3, y: V3, z: V3): Biomolecule => ({
  ...m,
  atoms: m.atoms.map((a) => ({ ...a, xyz: [dot(a.xyz, x), dot(a.xyz, y), dot(a.xyz, z)] as V3 })),
});

const cache = new WeakMap<Biomolecule, Biomolecule>();

/** The molecule turned for its pictures (the same object for the same molecule). */
export function posed(m: Biomolecule): Biomolecule {
  const known = cache.get(m);
  if (known) return known;
  const total = m.atoms.reduce((s, a) => s + dot(a.xyz, a.xyz), 0) || 1;
  let best = m;
  let bestScore = -Infinity;
  for (let i = 0; i < VIEWS; i++) {
    // A Fibonacci half sphere: even steps, the same every time.
    const h = (i + 0.5) / VIEWS;
    const s = Math.sqrt(1 - h * h);
    const phi = i * Math.PI * (3 - Math.sqrt(5));
    const z: V3 = [s * Math.cos(phi), s * Math.sin(phi), h];
    // x: the data's long axis as seen from z.
    const l = Math.hypot(1 - z[0] * z[0], z[0] * z[1], z[0] * z[2]);
    if (l < 1e-6) continue;
    const x: V3 = [(1 - z[0] * z[0]) / l, (-z[0] * z[1]) / l, (-z[0] * z[2]) / l];
    const t = turned(m, x, cross(z, x), z);
    const deep = m.atoms.reduce((sum, a) => sum + dot(a.xyz, z) ** 2, 0);
    const score = 1000 * Math.min(frontGap(t), CLEAR) + 1 - deep / total;
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }
  // Turned in its plane until it fills the picture best.
  let out = best;
  let bestFit = 0;
  for (let deg = 0; deg < 90; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const t = turned(
      best,
      [Math.cos(a), -Math.sin(a), 0],
      [Math.sin(a), Math.cos(a), 0],
      [0, 0, 1],
    );
    const [w, hgt] = [0, 1].map((k) => {
      const v = t.atoms.map((at) => at.xyz[k] ?? 0);
      return Math.max(...v) - Math.min(...v) + 1;
    }) as [number, number];
    const fit = Math.min(ASPECT / w, 1 / hgt);
    if (fit > bestFit + 1e-9) {
      out = t;
      bestFit = fit;
    }
  }
  cache.set(m, out);
  return out;
}

/** The atom a part's name points at: its heavy atom nearest the part's middle (−1: none). */
export function partAtom(m: Biomolecule, part: PartId): number {
  const all = m.parts.find((p) => p.id === part)?.atoms ?? [];
  const heavy = all.filter((i) => m.atoms[i]?.el !== 'H');
  const atoms = heavy.length > 0 ? heavy : all;
  const at = (i: number): V3 => m.atoms[i]?.xyz ?? [0, 0, 0];
  const mid = [0, 1, 2].map((k) => atoms.reduce((s, i) => s + (at(i)[k] ?? 0), 0) / atoms.length);
  let best = -1;
  let near = Infinity;
  for (const i of atoms) {
    const d = Math.hypot(...at(i).map((v, k) => v - (mid[k] ?? 0)));
    if (d < near) {
      near = d;
      best = i;
    }
  }
  return best;
}
