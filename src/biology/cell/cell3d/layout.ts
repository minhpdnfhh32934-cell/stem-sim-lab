/**
 * Where each part of the three cells sits in the 3D picture (#37 §15 step 4). Diagram units, not
 * to scale; counts and places are illustration (the caption says so). Fixed, seeded positions:
 * every build is the same picture on every device tier. Rules the tests hold: organelles of the
 * cytoplasm lie inside the plasma membrane; wall, capsule, flagellum and pili lie outside it;
 * the endoplasmic reticulum touches the nuclear envelope; ribosomes sit on the rough ER (and
 * free in the cytoplasm); no thread of the cytoskeleton runs through another organelle.
 */
import { clearestSpot, screenGap } from '../../view3d/sideAnchors';
import { partsFor, type CellKind, type PartId } from '../parts';

export type Vec3 = [number, number, number];

/** The cell's outline: a capsule along x (bacterium), a sphere (animal) or a rounded box (plant). */
export type BodyShape = 'capsule' | 'sphere' | 'box';

export interface Body {
  shape: BodyShape;
  /** Half extents of the plasma membrane: capsule [half length incl. caps, radius, radius]. */
  half: Vec3;
}

export type PieceShape = 'sphere' | 'capsule' | 'torus' | 'disc' | 'rod' | 'helix' | 'fold';

/**
 * A flat sheet folded into sacs that lie over each other around a ball (the ER around the
 * nucleus): in the xy plane between two angles, `width` to each side of it.
 */
export interface Fold {
  /** Radius of the ball the innermost sac lies on. */
  inner: number;
  /** Half thickness of a sac. */
  half: number;
  /** From one sac to the next. */
  pitch: number;
  width: number;
  from: number;
  to: number;
}

export interface Item {
  at: Vec3;
  /** Scale of the unit shape on x, y, z. */
  scale: Vec3;
  /** Euler angles (rad). */
  rot: Vec3;
}

export interface Piece {
  part: PartId;
  shape: PieceShape;
  items: Item[];
  /** Torus pieces: the tube's radius as a share of the ring's (unit) radius. */
  tube?: number;
  /** Fold pieces: the sheet (drawn at scale 1). */
  fold?: Fold;
}

export interface CellLayout {
  kind: CellKind;
  body: Body;
  /** Layers drawn as the body's outline, outermost first (walls and membranes). */
  layers: { part: PartId; grow: number }[];
  /** The cytoplasm (or prokaryotic cytoplasm): the body's inside. */
  fill: PartId;
  pieces: Piece[];
}

/** A small seeded generator (positions never change between builds). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const item = (at: Vec3, scale: Vec3 | number, rot: Vec3 = [0, 0, 0]): Item => ({
  at,
  scale: typeof scale === 'number' ? [scale, scale, scale] : scale,
  rot,
});

/**
 * How far point p lies inside the body's outline (> 0 inside, in diagram units; the box uses
 * its faces, ignoring the rounding of its edges, which only makes it stricter).
 */
export function depthInside(body: Body, p: Vec3): number {
  const [x, y, z] = p;
  const [hx, hy, hz] = body.half;
  if (body.shape === 'sphere') return hx - Math.hypot(x, y, z);
  if (body.shape === 'box') return Math.min(hx - Math.abs(x), hy - Math.abs(y), hz - Math.abs(z));
  // Capsule along x: a segment of half length hx − r with radius r.
  const r = hy;
  const cx = Math.max(-(hx - r), Math.min(hx - r, x));
  return r - Math.hypot(x - cx, y, z);
}

/** A point turned by three.js Euler angles (XYZ: about z, then y, then x). */
function turned([x, y, z]: Vec3, [rx, ry, rz]: Vec3): Vec3 {
  const x1 = x * Math.cos(rz) - y * Math.sin(rz);
  const y1 = x * Math.sin(rz) + y * Math.cos(rz);
  const x2 = x1 * Math.cos(ry) + z * Math.sin(ry);
  const z2 = z * Math.cos(ry) - x1 * Math.sin(ry);
  return [x2, y1 * Math.cos(rx) - z2 * Math.sin(rx), y1 * Math.sin(rx) + z2 * Math.cos(rx)];
}

const FOLD_SACS = 3;
/** Half the angle the ER takes around the nucleus. */
const ER_SPREAD = 1.05;
const sacRadius = (f: Fold, k: number) => f.inner + f.half + k * f.pitch;
/** Where the outermost sac ends. */
const foldOuter = (f: Fold) => sacRadius(f, FOLD_SACS - 1) + f.half;

/** One station of the folded sheet: its middle, its direction, and how thick it is there (0…1). */
export interface FoldStation {
  at: [number, number];
  dir: [number, number];
  size: number;
}

/**
 * The middle line of a fold: along the innermost sac, round the bend, back along the next one …
 * (one sheet, so the sacs open into each other), with rounded ends.
 */
export function foldPath(f: Fold, perSac: number): FoldStation[] {
  const line: FoldStation[] = [];
  const bend = f.pitch / 2;
  for (let k = 0; k < FOLD_SACS; k++) {
    const way = k % 2 === 0 ? 1 : -1;
    const [a0, a1] = way > 0 ? [f.from, f.to] : [f.to, f.from];
    const r = sacRadius(f, k);
    for (let i = 0; i <= perSac; i++) {
      const a = a0 + ((a1 - a0) * i) / perSac;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      line.push({ at: [r * c, r * s], dir: [-s * way, c * way], size: 1 });
    }
    if (k === FOLD_SACS - 1) break;
    const [c, s] = [Math.cos(a1), Math.sin(a1)];
    for (let i = 1; i < 8; i++) {
      const b = (i / 8) * Math.PI;
      const out = r + bend - bend * Math.cos(b);
      const on = bend * Math.sin(b) * way;
      const [dOut, dOn] = [Math.sin(b), Math.cos(b) * way];
      line.push({
        at: [out * c - on * s, out * s + on * c],
        dir: [dOut * c - dOn * s, dOut * s + dOn * c],
        size: 1,
      });
    }
  }
  const cap = (e: FoldStation, sign: number, q: number): FoldStation => ({
    at: [
      e.at[0] + sign * f.half * Math.sin(q) * e.dir[0],
      e.at[1] + sign * f.half * Math.sin(q) * e.dir[1],
    ],
    dir: e.dir,
    size: Math.cos(q),
  });
  const [first, last] = [line[0], line[line.length - 1]];
  if (!first || !last) return line;
  const turns = [Math.PI / 6, Math.PI / 3, Math.PI / 2];
  return [
    ...turns.map((q) => cap(first, -1, q)).reverse(),
    ...line,
    ...turns.map((q) => cap(last, 1, q)),
  ];
}

/** The endoplasmic reticulum of a nucleus of radius rn: from its envelope outwards on one side. */
const erFold = (rn: number, middle: number, spread: number): Fold => ({
  inner: rn,
  half: 0.0625 * rn,
  pitch: 0.225 * rn,
  width: 0.4 * rn,
  from: middle - spread,
  to: middle + spread,
});
/**
 * As the lesson opens, the sheet's edge all but faces the view: its layers show, as in the 2D
 * picture, and a little of the flat sacs' faces.
 */
const ER_TURN: Vec3 = [-0.4, 0.63, 0];

/** A point on sac k of the fold, `a` around the nucleus, `q` from its outer face to its edge. */
function onSac(f: Fold, it: Item, k: number, a: number, q: number): Vec3 {
  const r = sacRadius(f, k) + f.half * Math.cos(q);
  const p = turned([r * Math.cos(a), r * Math.sin(a), f.width * Math.sin(q)], it.rot);
  return [it.at[0] + p[0], it.at[1] + p[1], it.at[2] + p[2]];
}

/** Ribosomes on the outer face of each sac (rough ER), seeded. */
function onEr(f: Fold, it: Item, n: number, rand: () => number): Item[] {
  return Array.from({ length: n }, (_, i) =>
    item(
      onSac(f, it, i % FOLD_SACS, f.from + rand() * (f.to - f.from), (rand() - 0.5) * Math.PI),
      0.09,
    ),
  );
}

/** Balls that hold the fold, each grown by q: what else must stay clear of it. */
function foldBalls(f: Fold, it: Item, q: number): { at: Vec3; r: number }[] {
  const r = Math.hypot(f.pitch + f.half, f.width);
  return Array.from({ length: 9 }, (_, i) => ({
    at: onSac(f, it, 1, f.from + ((f.to - f.from) * i) / 8, 0),
    r: r + q,
  }));
}

/**
 * n seeded points inside the body, at least `margin` from its outline and away from `avoid`, that
 * `ok` accepts next to the ones already taken.
 */
function scatter(
  body: Body,
  n: number,
  margin: number,
  rand: () => number,
  avoid: { at: Vec3; r: number }[] = [],
  ok: (p: Vec3, taken: readonly Vec3[]) => boolean = () => true,
): Vec3[] {
  const out: Vec3[] = [];
  const [hx, hy, hz] = body.half;
  for (let tries = 0; out.length < n && tries < 4000; tries++) {
    const p: Vec3 = [(rand() * 2 - 1) * hx, (rand() * 2 - 1) * hy, (rand() * 2 - 1) * hz];
    if (depthInside(body, p) < margin) continue;
    if (avoid.some((a) => Math.hypot(p[0] - a.at[0], p[1] - a.at[1], p[2] - a.at[2]) < a.r))
      continue;
    if (!ok(p, out)) continue;
    out.push(p);
  }
  return out;
}

const OUTER_MEMBRANE = 0.42;

function bacterium(): CellLayout {
  const rand = seeded(11);
  const body: Body = { shape: 'capsule', half: [4, 1.6, 1.6] };
  // Two rings that face the view, with no ribosome on them.
  const plasmids = [
    item([2.3, 0.6, 0.3], 0.28, [0.4, 0, 0]),
    item([-2.6, -0.5, 0.2], 0.26, [0.3, 0.3, 0]),
  ];
  const ribosomes = scatter(
    body,
    70,
    0.25,
    rand,
    plasmids.map((p) => ({ at: p.at, r: 0.45 })),
  ).map((p) => item(p, 0.09));
  // A pilus stands on the outer membrane.
  const piliAt = body.half[1] + OUTER_MEMBRANE + Math.hypot(0.035, 0.225);
  const pili = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const x = -2.4 + (i % 7) * 0.8;
    // Rod along y, rotated about x to point out of the side.
    return item([x, piliAt * Math.cos(a), piliAt * Math.sin(a)], [0.035, 0.45, 0.035], [a, 0, 0]);
  });
  return {
    kind: 'bacterium',
    body,
    layers: [
      { part: 'outerMembrane', grow: OUTER_MEMBRANE },
      { part: 'bacterialWall', grow: 0.22 },
      { part: 'membrane', grow: 0 },
    ],
    fill: 'prokCytoplasm',
    pieces: [
      // The nucleoid: a tangle of loops near the middle (one twisted torus per loop).
      {
        part: 'nucleoid',
        shape: 'torus',
        tube: 0.12,
        items: [0, 1, 2, 3].map((i) =>
          item([-0.6 + i * 0.4, 0, 0], [0.75, 0.55, 0.75], [i * 0.9, i * 1.3, 0]),
        ),
      },
      {
        part: 'plasmid',
        shape: 'torus',
        tube: 0.18,
        items: plasmids,
      },
      { part: 'ribosome', shape: 'sphere', items: ribosomes },
      // The flagellum: a helix leaving the right pole, outside the cell.
      { part: 'flagellum', shape: 'helix', items: [item([4.45, 0, 0], [5, 0.35, 0.35])] },
      { part: 'pili', shape: 'rod', items: pili },
    ],
  };
}

/** Parts shared by the two eukaryotic cells, around a nucleus of radius rn at `nucleus`. */
function eukaryote(
  kind: 'animal' | 'plant',
  body: Body,
  nucleus: Vec3,
  rn: number,
  extra: Piece[],
  avoid: { at: Vec3; r: number }[],
  seed: number,
  erMiddle: number,
): Omit<CellLayout, 'layers'> {
  const rand = seeded(seed);
  const fold = erFold(rn, erMiddle, ER_SPREAD);
  const er = item(nucleus, 1, ER_TURN);
  /** Clear of the nucleus by `room` and of its ER by the size of the thing itself. */
  const keepOut = (room: number, size: number) => [
    { at: nucleus, r: rn + room },
    ...foldBalls(fold, er, size),
    ...avoid,
  ];
  const free = scatter(body, 40, 0.4, rand, keepOut(1.1, 0.12)).map((p) => item(p, 0.09));
  const ribosomes = [...onEr(fold, er, 36, rand), ...free];
  // Of a few places, the one the nucleus and the large organelles hide least as the view opens.
  // (Its discs reach 1.1 from the middle: clear of the envelope's ER and of the membrane.)
  const golgiAt = clearestSpot(scatter(body, 12, 1.15, rand, keepOut(1.6, 1.15)), [
    { at: nucleus, r: rn },
    ...foldBalls(fold, er, 0),
    ...avoid,
  ]) ?? [0, 0, 0];
  const golgi = [0, 1, 2, 3].map((i) =>
    item(
      [golgiAt[0], golgiAt[1] + (i - 1.5) * 0.24, golgiAt[2]],
      [1.1 - 0.12 * Math.abs(i - 1.5), 0.08, 0.6],
    ),
  );
  const taken = [...keepOut(1.1, 0.7), { at: golgiAt, r: 1.7 }];
  /** A ball of this size there does not hide the nucleus as the view opens. */
  const beside = (p: Vec3, size: number) =>
    screenGap(nucleus, [{ at: p, r: rn + size }], true) >= 0;
  // A mitochondrion reaches 0.7 from its middle: none runs through another.
  const mitoAt = scatter(
    body,
    6,
    0.9,
    rand,
    taken,
    (p, others) =>
      beside(p, 0.7) &&
      others.every((o) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) >= 1.4),
  );
  const mito = mitoAt.map((p, i) => item(p, [0.32, 0.32, 0.32], [i, i * 1.7, 0]));
  const peroxAt = scatter(
    body,
    3,
    0.6,
    rand,
    [...taken, ...mitoAt.map((at) => ({ at, r: 1 }))],
    (p) => beside(p, 0.28),
  );
  // Cytoskeleton: thin rods 2.4 long in the cytoplasm, beside every organelle (illustration).
  const inTheWay = [
    ...keepOut(0.1, 0.1),
    { at: golgiAt, r: 1.2 },
    ...mitoAt.map((at) => ({ at, r: 0.75 })),
    ...peroxAt.map((at) => ({ at, r: 0.4 })),
  ];
  const skeleton = scatter(body, 1200, 1.3, rand)
    .map((p) => item(p, [0.025, 2.4, 0.025], [rand() * Math.PI, 0, rand() * Math.PI]))
    .filter((rod) =>
      [-1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2].every((y) => {
        const [dx, dy, dz] = turned([0, y, 0], rod.rot);
        const [px, py, pz] = [rod.at[0] + dx, rod.at[1] + dy, rod.at[2] + dz];
        return inTheWay.every((o) => Math.hypot(px - o.at[0], py - o.at[1], pz - o.at[2]) > o.r);
      }),
    )
    .slice(0, 10);
  return {
    kind,
    body,
    fill: 'cytoplasm',
    pieces: [
      { part: 'nucleus', shape: 'sphere', items: [item(nucleus, rn)] },
      { part: 'er', shape: 'fold', items: [er], fold },
      { part: 'ribosome', shape: 'sphere', items: ribosomes },
      { part: 'golgi', shape: 'disc', items: golgi },
      { part: 'mitochondrion', shape: 'capsule', items: mito },
      { part: 'peroxysome', shape: 'sphere', items: peroxAt.map((p) => item(p, 0.28)) },
      { part: 'cytoskeleton', shape: 'rod', items: skeleton },
      ...extra,
    ],
  };
}

function animal(): CellLayout {
  const body: Body = { shape: 'sphere', half: [5, 5, 5] };
  const rand = seeded(23);
  const centro: Vec3 = [2.4, 0.6, 1.2];
  const lysoAt = scatter(body, 4, 0.6, rand, [{ at: [0, 0, 0], r: 3.4 }]);
  const e = eukaryote(
    'animal',
    body,
    [0, 0, 0],
    1.6,
    [
      { part: 'lysosome', shape: 'sphere', items: lysoAt.map((p) => item(p, 0.3)) },
      {
        part: 'centrosome',
        shape: 'rod',
        // Two centrioles at right angles.
        items: [
          item(centro, [0.12, 0.4, 0.12]),
          item(centro, [0.12, 0.4, 0.12], [Math.PI / 2, 0, 0]),
        ],
      },
    ],
    [{ at: centro, r: 0.8 }, ...lysoAt.map((at) => ({ at, r: 0.8 }))],
    29,
    Math.PI,
  );
  return {
    ...e,
    layers: [{ part: 'membrane', grow: 0 }],
  };
}

function plant(): CellLayout {
  const body: Body = { shape: 'box', half: [6, 4.2, 4.2] };
  const vacuole: Item = item([1.2, 0, 0], [3.4, 2.7, 2.7]);
  const nucleus: Vec3 = [-4, 1.5, 0];
  const rand = seeded(37);
  // Chloroplasts along the walls (lens shapes), clear of the vacuole and nucleus.
  const chloroAt = scatter(body, 7, 0.9, rand, [
    { at: vacuole.at, r: 3.6 },
    { at: nucleus, r: 2.7 },
  ]);
  const e = eukaryote(
    'plant',
    body,
    nucleus,
    1.2,
    [
      { part: 'vacuole', shape: 'sphere', items: [vacuole] },
      {
        part: 'chloroplast',
        shape: 'sphere',
        items: chloroAt.map((p, i) => item(p, [0.75, 0.3, 0.45], [0, i * 0.9, 0.3])),
      },
    ],
    [{ at: vacuole.at, r: 3.6 }, ...chloroAt.map((at) => ({ at, r: 1 }))],
    41,
    // Below the nucleus: the side away from the vacuole and the wall.
    1.45 * Math.PI,
  );
  return {
    ...e,
    layers: [
      { part: 'plantWall', grow: 0.35 },
      { part: 'membrane', grow: 0 },
    ],
  };
}

const LAYOUTS: Record<CellKind, () => CellLayout> = { bacterium, animal, plant };

export function cellLayout(kind: CellKind): CellLayout {
  return LAYOUTS[kind]();
}

/**
 * Unit shapes the scene draws (scaled by `Item.scale`): sphere radius 1; capsule radius 1 with a
 * straight part 2 long (along y); torus ring radius 1 (in the xy plane); disc and rod: cylinders
 * radius 1, height 1 (along y); helix: from x = 0 to x = 1 around the x axis, radius 1; fold: at
 * its own size (`Piece.fold`).
 * A radius around `Item.at` that holds the whole shape.
 */
export function extent(piece: Piece, it: Item): number {
  const [sx, sy, sz] = it.scale;
  const m = Math.max(sx, sy, sz);
  switch (piece.shape) {
    case 'sphere':
      return m;
    case 'capsule':
      return Math.max(sx, sz) + sy;
    case 'torus':
      return m * (1 + (piece.tube ?? 0));
    case 'fold':
      return piece.fold ? Math.hypot(foldOuter(piece.fold), piece.fold.width) : m;
    case 'helix':
      return Math.hypot(sx, Math.max(sy, sz));
    default:
      return Math.hypot(Math.max(sx, sz), sy / 2);
  }
}

/** The body grown by `g` on every side (an outer layer's outline). */
export function grown(body: Body, g: number): Body {
  return { shape: body.shape, half: [body.half[0] + g, body.half[1] + g, body.half[2] + g] };
}

/** Parts the picture draws: the layers, the fill and every piece (the tests compare with partsFor). */
export function drawnParts(l: CellLayout): PartId[] {
  return [...l.layers.map((x) => x.part), l.fill, ...l.pieces.map((p) => p.part)];
}

/** Parts that lie outside the plasma membrane (walls, capsule layers, flagellum, pili). */
export const OUTSIDE: ReadonlySet<PartId> = new Set([
  'outerMembrane',
  'bacterialWall',
  'plantWall',
  'flagellum',
  'pili',
]);

export { partsFor };
