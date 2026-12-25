/**
 * Where each part of the three cells sits in the 3D picture (#37 §15 step 4). Each cell is cut open
 * like a school's plastic model: half of it lies like a bowl, its cut turned up towards the view
 * (`world`), and the organelles stand in the dished cytoplasm (`DISH`). Diagram units, not to
 * scale; counts and places are illustration (the caption says so). Fixed places: every build is
 * the same picture on every device tier. Rules the tests hold: organelles of the cytoplasm lie
 * inside the plasma membrane; wall, outer membrane, flagellum and pili lie outside it; the
 * endoplasmic reticulum touches the nuclear envelope; ribosomes sit on the rough ER (and free in
 * the cytoplasm); no thread of the cytoskeleton runs through another organelle.
 */
import type { Vec3 } from '../../view3d/numbers';
import { dishAt, type Body, type Dish } from '../../view3d/primitives/cutaway';
import { CHLORO_HALF } from '../../view3d/primitives/organelles';
import { partsFor, type CellKind, type PartId } from '../parts';

export type { Vec3 };

export type { Body, BodyShape } from '../../view3d/primitives/cutaway';

export type PieceShape =
  'sphere' | 'capsule' | 'torus' | 'disc' | 'rod' | 'helix' | 'fold' | 'thread';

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
  /** Thread pieces: the closed line (its own frame, scale 1) and the thread's radius. */
  thread?: { line: Vec3[]; radius: number };
}

/** A wall or membrane: how far it lies outside the body, how thick it is, where it is cut. */
export interface Layer {
  part: PartId;
  grow: number;
  thick: number;
  /** Height of its cut over the middle of the cell: the outer layers are cut lower, as steps. */
  cut: number;
}

/** Smooth ER: a net of tubes that leaves the folded sheet (scene coordinates). */
export interface Net {
  knots: Vec3[];
  joins: Join[];
  radius: number;
}
/** Two knots, and how far the tube between them arches out of the cut (the net's upper layer). */
export type Join = [number, number, number?];

/** The way of a transport vesicle: from, by way of, to (scene coordinates). */
export type Way = readonly [Vec3, Vec3, Vec3];

export interface CellLayout {
  kind: CellKind;
  body: Body;
  /** Layers drawn as the body's outline, outermost first (walls and membranes). */
  layers: Layer[];
  /** The cytoplasm (or prokaryotic cytoplasm): the body's inside, and how its surface is dished. */
  fill: PartId;
  dish: Dish;
  pieces: Piece[];
  /** Smooth ER, drawn as a part of the ER. */
  smoothEr?: Net;
  /** Transport vesicles, drawn as a part of the Golgi apparatus. */
  ways?: Way[];
}

// ── How the open cell lies ────────────────────────────────────────────────────────────────────

const DEG = Math.PI / 180;
/** The cut faces up and towards the view: seen from above the near rim, as a bowl on a table. */
const CUT_AZIMUTH = 17 * DEG;
const CUT_ELEVATION = 55 * DEG;
const [sa, ca, se, ce] = [
  Math.sin(CUT_AZIMUTH),
  Math.cos(CUT_AZIMUTH),
  Math.sin(CUT_ELEVATION),
  Math.cos(CUT_ELEVATION),
];
/** The cell's own axes in the scene: right and up in the cut, and out of it. */
export const RIGHT: Vec3 = [ca, 0, -sa];
export const UP: Vec3 = [-sa * se, ce, -ca * se];
export const OUT: Vec3 = [sa * ce, se, ca * ce];

const sum = (a: Vec3, x: number, b: Vec3, y: number, c: Vec3, z: number): Vec3 => [
  a[0] * x + b[0] * y + c[0] * z,
  a[1] * x + b[1] * y + c[1] * z,
  a[2] * x + b[2] * y + c[2] * z,
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** (x, y) turned by `yaw`. */
const spun = (x: number, y: number, yaw: number): [number, number] => [
  x * Math.cos(yaw) - y * Math.sin(yaw),
  x * Math.sin(yaw) + y * Math.cos(yaw),
];
/** A point of the cell (x right, y up in the cut, z out of it) in the scene; `yaw`: `Body.yaw`. */
export const world = ([x, y, z]: Vec3, yaw = 0): Vec3 => {
  const [a, b] = spun(x, y, yaw);
  return sum(RIGHT, a, UP, b, OUT, z);
};
/** The other way round. */
export const local = (p: Vec3, yaw = 0): Vec3 => [
  ...spun(dot(p, RIGHT), dot(p, UP), -yaw),
  dot(p, OUT),
];

/** Euler angles (three.js XYZ) of the turn that takes x, y, z to three axes (scene directions). */
export function eulerOf(ex: Vec3, ey: Vec3, ez: Vec3): Vec3 {
  const y = Math.asin(Math.max(-1, Math.min(1, ez[0])));
  return Math.abs(ez[0]) < 0.9999999
    ? [Math.atan2(-ez[1], ez[2]), y, Math.atan2(-ey[0], ex[0])]
    : [Math.atan2(ey[2], ey[1]), y, 0];
}

/** The turn of a thing lying in the cut: its x along `yaw` in it, its z out of it. */
export const lying = (yaw: number): Vec3 => {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return eulerOf(sum(RIGHT, c, UP, s, OUT, 0), sum(RIGHT, -s, UP, c, OUT, 0), OUT);
};

/** The turn that takes y along the scene direction d, and z as near to out of the cut as can be. */
function along(d: Vec3): Vec3 {
  const ey = unit(d);
  const near = Math.abs(dot(ey, OUT)) > 0.95 ? RIGHT : OUT;
  const ex = unit(cross(ey, near));
  return eulerOf(ex, ey, cross(ex, ey));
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
  const [x, y, z] = local(p, body.yaw);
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

export const FOLD_SACS = 4;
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
  half: 0.052 * rn,
  pitch: 0.168 * rn,
  width: 0.36 * rn,
  from: middle - spread,
  to: middle + spread,
});
/** A point on sac k of the fold, `a` around the nucleus, `q` from its outer face to its edge. */
function onSac(f: Fold, it: Item, k: number, a: number, q: number): Vec3 {
  const r = sacRadius(f, k) + f.half * Math.cos(q);
  const p = turned([r * Math.cos(a), r * Math.sin(a), f.width * Math.sin(q)], it.rot);
  return [it.at[0] + p[0], it.at[1] + p[1], it.at[2] + p[2]];
}

/** Ribosomes on the outer face of each sac, up to its edge (rough ER), seeded. */
function onEr(f: Fold, it: Item, n: number, rand: () => number): Item[] {
  return Array.from({ length: n }, (_, i) =>
    item(
      onSac(f, it, i % FOLD_SACS, f.from + rand() * (f.to - f.from), rand() * 0.5 * Math.PI),
      0.062,
    ),
  );
}

/** A round spot of the cytoplasm that something stands on, in the cell's own frame. */
interface Spot {
  x: number;
  y: number;
  r: number;
}

const near = (s: readonly Spot[], x: number, y: number, room: number) =>
  s.some((o) => Math.hypot(x - o.x, y - o.y) < o.r + room);

/** Places on the dished cytoplasm of one cell. */
function ground(body: Body, dish: Dish) {
  const at = (x: number, y: number, up: number): Vec3 =>
    world([x, y, dishAt(body, dish, x, y) + up], body.yaw);
  /** The turn of a thing lying on the slope there, its x along `yaw`. */
  const turn = (x: number, y: number, yaw: number): Vec3 => {
    const e = 0.05;
    const dx = (dishAt(body, dish, x + e, y) - dishAt(body, dish, x - e, y)) / (2 * e);
    const dy = (dishAt(body, dish, x, y + e) - dishAt(body, dish, x, y - e)) / (2 * e);
    const ez = unit([-dx, -dy, 1]);
    const ey = unit(cross(ez, [Math.cos(yaw), Math.sin(yaw), 0]));
    return eulerOf(world(cross(ey, ez), body.yaw), world(ey, body.yaw), world(ez, body.yaw));
  };
  return { at, turn };
}

/** What stands where in a eukaryotic cell (its own frame; angles in degrees). */
interface Plan {
  kind: 'animal' | 'plant';
  body: Body;
  dish: Dish;
  nucleus: { at: Vec3; r: number; turn: number };
  /** Middle of the ER around the nucleus and half the angle it takes. */
  er: { middle: number; spread: number };
  smooth: { knots: [number, number][]; joins: Join[] };
  golgi: { x: number; y: number; size: number };
  /** x, y and the direction of the long axis. */
  mito: { size: number; at: [number, number, number][] };
  perox: [number, number][];
  /** Vesicle ways: from, by way of, to. */
  ways: [[number, number], [number, number], [number, number]][];
  /** Everything else that stands in the way of threads and ribosomes. */
  avoid: Spot[];
  extra: Piece[];
  seed: number;
}

const PEROX = 0.28;
const GOLGI_SACS = 5;
const ROD = 1.3;

/** Parts shared by the two eukaryotic cells. */
function eukaryote(p: Plan): Omit<CellLayout, 'layers'> {
  const rand = seeded(p.seed);
  const g = ground(p.body, p.dish);
  const { r: rn } = p.nucleus;
  const [nx, ny] = p.nucleus.at;
  const fold = erFold(rn, p.er.middle * DEG, p.er.spread * DEG);
  const er = item(world(p.nucleus.at), 1, lying(0));
  // The Golgi's sacs stand on edge, one behind the other, away from the nucleus.
  const away = Math.atan2(p.golgi.y - ny, p.golgi.x - nx);
  const golgi = Array.from({ length: GOLGI_SACS }, (_, i) => {
    const k = i - (GOLGI_SACS - 1) / 2;
    const [x, y] = [p.golgi.x + 0.2 * k * Math.cos(away), p.golgi.y + 0.2 * k * Math.sin(away)];
    const s = p.golgi.size * (1 - 0.07 * Math.abs(k - 0.5));
    return item(g.at(x, y, 0.2), [s, 0.085, 0.45 * s], lying(away - Math.PI / 2));
  });
  const mito = p.mito.at.map(([x, y, a]) =>
    item(g.at(x, y, 0.4 * p.mito.size), p.mito.size, g.turn(x, y, (a - 90) * DEG)),
  );
  const smoothEr: Net = {
    // The first knot is the end of the folded sheet.
    knots: p.smooth.knots.map(([x, y], i) =>
      i === 0 ? world([x, y, p.nucleus.at[2] - 0.1]) : g.at(x, y, 0.16 + 0.1 * (i % 3)),
    ),
    joins: p.smooth.joins,
    radius: 0.115,
  };
  const spots: Spot[] = [
    { x: nx, y: ny, r: rn },
    ...foldPath(fold, 14).map((s) => ({ x: nx + s.at[0], y: ny + s.at[1], r: 1.2 * fold.half })),
    ...p.smooth.knots.map(([x, y]) => ({ x, y, r: 0.24 })),
    ...golgi.flatMap((it) => {
      const [x, y] = local(it.at);
      return [-1, -0.5, 0, 0.5, 1].map((u) => ({
        x: x - u * it.scale[0] * Math.sin(away),
        y: y + u * it.scale[0] * Math.cos(away),
        r: 0.18,
      }));
    }),
    ...p.mito.at.flatMap(([x, y, a]) =>
      [-1.2, -0.6, 0, 0.6, 1.2].map((u) => ({
        x: x + u * p.mito.size * Math.cos(a * DEG),
        y: y + u * p.mito.size * Math.sin(a * DEG),
        r: p.mito.size,
      })),
    ),
    ...p.perox.map(([x, y]) => ({ x, y, r: PEROX })),
    ...p.avoid,
  ];
  /** A point on open cytoplasm, at least `room` from the wall and from what stands in it. */
  const open = (x: number, y: number, room: number) =>
    depthInside(p.body, g.at(x, y, 0.1)) > room && !near(spots, x, y, room);
  const pick = (): [number, number] => [
    (rand() * 2 - 1) * p.body.half[0],
    (rand() * 2 - 1) * p.body.half[1],
  ];
  // Cytoskeleton: thin threads lying on the cytoplasm beside every organelle (illustration).
  const skeleton: Item[] = [];
  for (let tries = 0; skeleton.length < 10 && tries < 60_000; tries++) {
    const [x, y] = pick();
    const a = rand() * Math.PI;
    const point = (u: number): [number, number] => [x + u * Math.cos(a), y + u * Math.sin(a)];
    const half = ROD / 2;
    if (
      ![-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].every((u) => open(...point(u * half), 0.09))
    )
      continue;
    if (depthInside(p.body, g.at(x, y, 0.1)) < half + 0.02) continue;
    // No two threads side by side: a net, not a bundle.
    if (skeleton.some((o) => Math.hypot(...sum(o.at, 1, g.at(x, y, 0.1), -1, OUT, 0)) < 0.45))
      continue;
    const [from, to] = [g.at(...point(-half), 0.1), g.at(...point(half), 0.1)];
    const way: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    skeleton.push(item(mid, [0.05, ROD, 0.05], along(way)));
  }
  const free: Item[] = [];
  const taken: Spot[] = [];
  for (let tries = 0; free.length < 48 && tries < 20_000; tries++) {
    const [x, y] = pick();
    if (!open(x, y, 0.14) || near(taken, x, y, 0.16)) continue;
    taken.push({ x, y, r: 0.07 });
    free.push(item(g.at(x, y, 0.03), 0.075));
  }
  return {
    kind: p.kind,
    body: p.body,
    fill: 'cytoplasm',
    dish: p.dish,
    smoothEr,
    ways: p.ways.map(
      ([a, b, c]) => [g.at(...a, 0.25), g.at(...b, 0.34), g.at(...c, 0.25)] as const,
    ),
    pieces: [
      {
        part: 'nucleus',
        shape: 'sphere',
        items: [item(world(p.nucleus.at), rn, lying(p.nucleus.turn * DEG))],
      },
      { part: 'er', shape: 'fold', items: [er], fold },
      { part: 'ribosome', shape: 'sphere', items: [...onEr(fold, er, 80, rand), ...free] },
      { part: 'golgi', shape: 'disc', items: golgi },
      { part: 'mitochondrion', shape: 'capsule', items: mito },
      {
        part: 'peroxysome',
        shape: 'sphere',
        items: p.perox.map(([x, y]) => item(g.at(x, y, 0.12), PEROX, g.turn(x, y, 0.6))),
      },
      { part: 'cytoskeleton', shape: 'rod', items: skeleton },
      ...p.extra,
    ],
  };
}

const ANIMAL_RADIUS = 5;

/**
 * The animal cell of "Từ tế bào đến DNA": the lesson's own, with the nucleus in the middle at the
 * share of the cell's width that the zoom's sizes give (both to scale there).
 */
export const zoomCell = (nucleusShare: number): CellLayout =>
  animal({ at: [0, 0, 0], r: ANIMAL_RADIUS * nucleusShare, turn: -28 }, 0.4);

function animal(
  nucleus: Plan['nucleus'] = { at: [0.2, 0.55, -0.6], r: 1.6, turn: -28 },
  depth = 0.95,
): CellLayout {
  const body: Body = { shape: 'sphere', half: [ANIMAL_RADIUS, ANIMAL_RADIUS, ANIMAL_RADIUS] };
  const dish: Dish = { lip: 0.34, depth };
  // The smooth ER hangs on the end of the folded sheet, which lies around the nucleus.
  const end = 1.47 * nucleus.r;
  const [ex, ey] = [
    nucleus.at[0] + end * Math.cos(240 * DEG),
    nucleus.at[1] + end * Math.sin(240 * DEG),
  ];
  const g = ground(body, dish);
  const lyso: [number, number][] = [
    [2.35, 3.6],
    [-3.15, -2.3],
    [3.65, -2.7],
    [-0.65, 4.05],
  ];
  const [cx, cy] = [2.55, 0.15];
  return {
    ...eukaryote({
      kind: 'animal',
      body,
      dish,
      nucleus,
      er: { middle: 180, spread: 60 },
      smooth: {
        knots: (
          [
            [0.0, 0.0],
            [-0.62, -0.46],
            [0.23, -0.66],
            [-1.22, -0.86],
            [-0.37, -1.21],
            [0.43, -1.41],
            [-1.07, -1.66],
            [-0.27, -2.01],
            [0.93, -0.81],
          ] as [number, number][]
        ).map(([x, y]) => [ex + x, ey + y]),
        joins: [
          [0, 1],
          [0, 2],
          [1, 3],
          [1, 4],
          [2, 4],
          [2, 5],
          [2, 8],
          [3, 6],
          [4, 6],
          [4, 7],
          [5, 7],
          [5, 8],
          [6, 7],
          // The upper layer: tubes that arch over the net.
          [0, 4, 0.8],
          [1, 6, 0.85],
          [2, 7, 0.9],
          [8, 4, 0.75],
        ],
      },
      golgi: { x: 2.05, y: -2.05, size: 1.15 },
      mito: {
        size: 0.42,
        at: [
          [-2.2, 3.3, 38],
          [0.95, 3.75, 8],
          [3.2, 2.3, 128],
          [3.95, -0.55, 84],
          [0.6, -3.9, -8],
          [-3.85, -0.1, 98],
        ],
      },
      perox: [
        [-3.45, 1.75],
        [2.0, -3.75],
        [2.4, 1.4],
      ],
      ways: [
        [
          [-0.05, -2.3],
          [0.7, -1.9],
          [1.35, -1.6],
        ],
        [
          [2.45, -2.55],
          [2.95, -2.9],
          [2.95, -3.85],
        ],
        [
          [2.9, -1.9],
          [3.5, -1.75],
          [4.5, -1.8],
        ],
      ],
      avoid: [{ x: cx, y: cy, r: 0.75 }, ...lyso.map(([x, y]) => ({ x, y, r: 0.34 }))],
      extra: [
        {
          part: 'lysosome',
          shape: 'sphere',
          items: lyso.map(([x, y], i) => item(g.at(x, y, 0.14), 0.34, g.turn(x, y, i))),
        },
        {
          part: 'centrosome',
          shape: 'rod',
          // Two centrioles at right angles.
          items: [
            item(
              g.at(cx + 0.05, cy + 0.32, 0.3),
              [0.27, 0.74, 0.27],
              along(sum(RIGHT, 0.9, UP, 0.3, OUT, 0)),
            ),
            item(
              g.at(cx + 0.1, cy - 0.38, 0.34),
              [0.27, 0.62, 0.27],
              along(sum(RIGHT, 0, UP, -0.35, OUT, 1)),
            ),
          ],
        },
      ],
      seed: 29,
    }),
    layers: [{ part: 'membrane', grow: 0, thick: 0.2, cut: 0 }],
  };
}

function plant(): CellLayout {
  const body: Body = { shape: 'box', half: [6, 4.2, 4.2] };
  const dish: Dish = { lip: 0.4, depth: 0.9 };
  const g = ground(body, dish);
  const vacuole: Vec3 = [1.15, -0.15, -1];
  const size: Vec3 = [2.95, 2.15, 1.55];
  // Chloroplasts along the walls: x, y and the direction of the long axis.
  const chloro: [number, number, number][] = [
    [0.6, 3.2, -4],
    [2.85, 3.2, 6],
    [4.95, 2.05, 92],
    [5.02, -0.35, 84],
    [4.98, -2.7, 97],
    [2.35, -3.2, 5],
    [0.05, -3.22, -5],
  ];
  return {
    ...eukaryote({
      kind: 'plant',
      body,
      dish,
      nucleus: { at: [-3.9, 1.55, -0.5], r: 1.2, turn: -24 },
      // Below the nucleus: the side away from the vacuole and the wall.
      er: { middle: 288, spread: 54 },
      smooth: {
        knots: [
          [-2.2, 1.25],
          [-1.7, 1.75],
          [-2.35, 1.95],
          [-1.35, 2.45],
          [-2.0, 2.7],
          [-0.75, 2.35],
          [-1.45, 3.2],
          [-2.35, 3.35],
        ],
        joins: [
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 4],
          [3, 4],
          [3, 5],
          [3, 6],
          [4, 7],
          [6, 7],
          [0, 3, 0.75],
          [2, 5, 0.85],
          [4, 6, 0.75],
        ],
      },
      golgi: { x: -3.15, y: -1.6, size: 0.95 },
      mito: {
        size: 0.36,
        at: [
          [-5.15, -1.2, 80],
          [-4.9, -3.2, 8],
          [-1.6, -3.3, -16],
          [-5.2, 3.4, 40],
          [-3.5, 3.45, 2],
          [3.8, -2.3, 24],
        ],
      },
      perox: [
        [-1.75, -2.35],
        [-3.3, -3.35],
        [4.05, 3.65],
      ],
      ways: [
        [
          [-3.55, -0.35],
          [-3.2, -0.6],
          [-3.25, -1.05],
        ],
        [
          [-3.0, -2.15],
          [-2.6, -2.7],
          [-2.65, -3.8],
        ],
        [
          [-4.1, -1.8],
          [-4.5, -2.1],
          [-5.65, -2.2],
        ],
      ],
      avoid: [
        // The vacuole, as balls along it.
        ...[-0.95, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 0.95].map((u) => ({
          x: vacuole[0] + u * size[0],
          y: vacuole[1],
          r: size[1] * Math.sqrt(1 - u * u) + 0.05,
        })),
        ...chloro.map(([x, y]) => ({ x, y, r: 0.95 })),
      ],
      extra: [
        { part: 'vacuole', shape: 'sphere', items: [item(world(vacuole), size, lying(0))] },
        {
          part: 'chloroplast',
          shape: 'sphere',
          items: chloro.map(([x, y, a]) =>
            item(
              g.at(x, y, 0.2),
              [0.92 * CHLORO_HALF[0], 0.92 * CHLORO_HALF[1], 0.92 * CHLORO_HALF[2]],
              g.turn(x, y, a * DEG),
            ),
          ),
        },
      ],
      seed: 41,
    }),
    layers: [
      { part: 'plantWall', grow: 0.4, thick: 0.41, cut: -0.2 },
      { part: 'membrane', grow: 0, thick: 0.12, cut: 0 },
    ],
  };
}

/** The bacterium's DNA: one closed thread in many loops (illustration). */
function loopedThread(): Vec3[] {
  const loops = 17;
  const per = 12;
  return Array.from({ length: loops * per }, (_, i): Vec3 => {
    const t = (i / (loops * per)) * 2 * Math.PI;
    const l = loops * t;
    // No two loops of one size, and each a little out of round.
    const r = 0.42 + 0.13 * Math.sin(4 * t + 1) + 0.09 * Math.sin(11 * t);
    return [
      1.4 * Math.cos(t) + r * Math.cos(l + 0.35 * Math.sin(2 * l)),
      0.38 * Math.sin(t) + 0.9 * r * Math.sin(l),
      0.17 * Math.sin(2 * l + 3 * t) + 0.06 * Math.cos(3 * t),
    ];
  });
}

const OUTER_MEMBRANE = 0.42;
/** The bacterium lies across the stage, or its length would leave the picture's height empty. */
const BACTERIUM_YAW = 30 * DEG;
const DNA_RADIUS = 0.055;
/** How far the looped thread keeps clear of the cytoplasm it lies on. */
const DNA_CLEAR = 0.04;

function bacterium(): CellLayout {
  const rand = seeded(11);
  const yaw = BACTERIUM_YAW;
  const body: Body = { shape: 'capsule', half: [4, 1.6, 1.6], yaw };
  const dish: Dish = { lip: 0.2, depth: 0.45 };
  const g = ground(body, dish);
  // Two rings lying on the cytoplasm, with no ribosome on them.
  const rings: [number, number, number][] = [
    [2.75, 0.35, 0.32],
    [-2.95, -0.25, 0.28],
  ];
  const nucleoid = { x: -0.15, y: 0, up: 0.22 };
  // Every loop lies on the cytoplasm: none dives under it, where it would look like a cut end.
  const floorAt = (x: number, y: number) =>
    dishAt(body, dish, nucleoid.x + x, nucleoid.y + y) -
    dishAt(body, dish, nucleoid.x, nucleoid.y) -
    nucleoid.up;
  const line = loopedThread().map(([x, y, z]): Vec3 => [
    x,
    y,
    Math.max(z, floorAt(x, y) + DNA_RADIUS + DNA_CLEAR),
  ]);
  const ribosomes: Item[] = [];
  const taken: Spot[] = rings.map(([x, y, r]) => ({ x, y, r: r + 0.1 }));
  for (let tries = 0; ribosomes.length < 70 && tries < 20_000; tries++) {
    const [x, y] = [(rand() * 2 - 1) * body.half[0], (rand() * 2 - 1) * body.half[1]];
    if (depthInside(body, g.at(x, y, 0.03)) < 0.2 || near(taken, x, y, 0.1)) continue;
    // Around the looped DNA, not on it.
    if (((x - nucleoid.x) / 2) ** 2 + (y / 0.95) ** 2 < 1) continue;
    taken.push({ x, y, r: 0.075 });
    ribosomes.push(item(g.at(x, y, 0.03), 0.08));
  }
  // Pili stand on what is left of the outer membrane: along the side, and around the left end.
  const outer = body.half[1] + OUTER_MEMBRANE;
  const straight = body.half[0] - body.half[1];
  const length = 0.7;
  const pili: Item[] = [];
  const stand = (x: number, d: Vec3) => {
    const r = outer + Math.hypot(0.045, length / 2);
    pili.push(
      item(
        world([x + r * d[0], r * d[1], r * d[2]], yaw),
        [0.045, length, 0.045],
        along(world(d, yaw)),
      ),
    );
  };
  for (let i = 0; i < 33; i++) {
    const a = (197 + 146 * ((i * 0.618) % 1)) * DEG;
    stand(-straight + ((i + 0.5) / 33) * 2 * straight, [0, Math.cos(a), Math.sin(a)]);
  }
  for (let i = 0; i < 12; i++) {
    const a = (200 + 140 * ((i * 0.618) % 1)) * DEG;
    const b = (0.25 + 0.6 * ((i + 0.5) / 12)) * (Math.PI / 2);
    stand(-straight, [-Math.cos(b), Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a)]);
  }
  return {
    kind: 'bacterium',
    body,
    dish,
    layers: [
      { part: 'outerMembrane', grow: OUTER_MEMBRANE, thick: 0.21, cut: -0.66 },
      { part: 'bacterialWall', grow: 0.22, thick: 0.23, cut: -0.34 },
      { part: 'membrane', grow: 0, thick: 0.13, cut: 0 },
    ],
    fill: 'prokCytoplasm',
    pieces: [
      // The nucleoid: one closed DNA thread, folded into loops near the middle.
      {
        part: 'nucleoid',
        shape: 'thread',
        thread: { line, radius: DNA_RADIUS },
        items: [item(g.at(nucleoid.x, nucleoid.y, nucleoid.up), 1, lying(yaw))],
      },
      {
        part: 'plasmid',
        shape: 'torus',
        tube: 0.2,
        items: rings.map(([x, y, r]) => item(g.at(x, y, 0.08), r, g.turn(x, y, 0))),
      },
      { part: 'ribosome', shape: 'sphere', items: ribosomes },
      // The flagellum: a helix leaving the right pole, outside the cell.
      {
        part: 'flagellum',
        shape: 'helix',
        items: [item(world([4.3, 0, -0.8], yaw), [3, 0.21, 0.21], lying(yaw))],
      },
      { part: 'pili', shape: 'rod', items: pili },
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
 * radius 1, height 1 (along y); helix: from x = 0 to x = 1 around the x axis, radius 1; fold and
 * thread: at their own size (`Piece.fold`, `Piece.thread`).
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
    case 'thread':
      return (
        Math.max(...(piece.thread?.line ?? []).map((p) => Math.hypot(...p))) +
        (piece.thread?.radius ?? 0)
      );
    default:
      return Math.hypot(Math.max(sx, sz), sy / 2);
  }
}

/** The body grown by `g` on every side (an outer layer's outline). */
export function grown(body: Body, g: number): Body {
  return { ...body, half: [body.half[0] + g, body.half[1] + g, body.half[2] + g] };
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
