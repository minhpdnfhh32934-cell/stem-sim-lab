import type { Molecule } from '../data/molecules';
import { octetCounts } from './octet';

/** One electron group drawn beside an atom: a lone pair (2 dots) or an unpaired electron. */
export interface DotGroup {
  /** Direction from the atom, radians, y up. */
  angle: number;
  electrons: 1 | 2;
}

export interface LewisLayout {
  /** Atom centres in px (y down, SVG), with a margin around the drawing. */
  points: { x: number; y: number }[];
  width: number;
  height: number;
  /** Electron groups of each atom (from `octetCounts`). */
  dots: DotGroup[][];
  /** Direction of the formal-charge sign, clear of bonds and dots (null: no charge). */
  chargeAngle: (number | null)[];
}

const BOND_PX = 72;
const MARGIN = 44;
const TURN = 2 * Math.PI;

/**
 * Places k electron groups around an atom: each goes into the free arc between two bonds where the
 * groups end up farthest apart, and the groups of one arc share it evenly, so the two pairs of water
 * stand symmetrically opposite the two O–H bonds. Deterministic; illustration only.
 */
export function placeGroups(bondAngles: readonly number[], k: number): number[] {
  if (!bondAngles.length) return Array.from({ length: k }, (_, j) => (TURN * j) / k);
  const bonds = bondAngles.map((a) => ((a % TURN) + TURN) % TURN).sort((a, b) => a - b);
  const arcs = bonds.map((start, i) => ({
    start,
    width: (bonds[i + 1] ?? (bonds[0] ?? 0) + TURN) - start,
    groups: 0,
  }));
  // Equal arcs: the one in the middle of a side (up, down, left, right) comes first.
  const slant = (a: (typeof arcs)[number]) => Math.abs(Math.sin(2 * (a.start + a.width / 2)));
  arcs.sort((a, b) => slant(a) - slant(b));
  for (let i = 0; i < k; i++) {
    const room = (a: (typeof arcs)[number]) => a.width / (a.groups + 2);
    const best = arcs.reduce((a, b) => (room(b) > room(a) + 1e-6 ? b : a));
    best.groups += 1;
  }
  return arcs.flatMap((a) =>
    Array.from(
      { length: a.groups },
      (_, j) => (a.start + (a.width * (j + 1)) / (a.groups + 1)) % TURN,
    ),
  );
}

/** Lewis-style drawing of the structure: the data's 2D depiction scaled to 72 px bonds. */
export function lewisLayout(m: Molecule): LewisLayout {
  const lengths = m.bonds.map((b) => {
    const p = m.atoms[b.a]?.xy ?? [0, 0];
    const q = m.atoms[b.b]?.xy ?? [0, 0];
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  });
  const unit = lengths.length ? Math.min(...lengths) : 1;
  const s = BOND_PX / (unit || 1);
  const xs = m.atoms.map((a) => a.xy[0] * s);
  const ys = m.atoms.map((a) => -a.xy[1] * s);
  const x0 = Math.min(...xs) - MARGIN;
  const y0 = Math.min(...ys) - MARGIN;
  const points = xs.map((x, i) => ({ x: x - x0, y: (ys[i] ?? 0) - y0 }));
  const counts = octetCounts(m);
  const chargeAngle: (number | null)[] = [];
  const dots = m.atoms.map((a, i) => {
    const here = points[i] ?? { x: 0, y: 0 };
    const bondAngles = m.bonds
      .filter((b) => b.a === i || b.b === i)
      .map((b) => {
        const there = points[b.a === i ? b.b : b.a] ?? here;
        return Math.atan2(-(there.y - here.y), there.x - here.x);
      });
    const c = counts[i];
    if (!c) return [];
    const angles = placeGroups(bondAngles, c.lonePairs + c.unpaired);
    chargeAngle[i] = a.charge ? (placeGroups([...bondAngles, ...angles], 1)[0] ?? 0) : null;
    return angles.map((angle, k): DotGroup => ({ angle, electrons: k < c.lonePairs ? 2 : 1 }));
  });
  return {
    points,
    width: Math.max(...xs) - x0 + MARGIN,
    height: Math.max(...ys) - y0 + MARGIN,
    dots,
    chargeAngle,
  };
}
