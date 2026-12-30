import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { painted } from '../dress/paint';
import { boardOut, boardUp } from './labs';
import { box, part, type PropBuilder, type PropPart } from './parts';
import { reagentCabinetLayout } from './reagent';

// The Physics hall's glass-fronted cabinets (Phase N2, docs/phase-n2-design.md §2.2): the reagent
// cabinet's carcass and doors (`reagentCabinetLayout`, the one source of the item's `hinged`
// numbers: what is drawn, what physics collides with and what the stock stands on are the same
// boxes) with glazed leaves, so what each shelf holds is seen through them. Back at −z, front +z.

/** Its doors' aluminium frame (m): the bars round each pane. */
const FRAME = 0.035;
const PLINTH = 0.08;
const PLINTH_SET = 0.03;

/**
 * A glass-fronted cabinet: painted steel in the item's colour, four shelves (the floor and three),
 * a recessed plinth, and two doors — an aluminium frame round a clear pane, a steel bar handle by
 * the seam — each a leaf that swings out about its hinge while the cabinet is open.
 */
const glassCabinet: PropBuilder = (size) => {
  const [w = 0, h = 0] = size;
  const layout = reagentCabinetLayout(size);
  const [bottom, back] = [-h / 2, -(size[2] ?? 0) / 2];
  const parts: PropPart[] = [
    part(
      'body',
      true,
      layout.carcass.map(({ center: [x, y, z], size: [bw, bh, bd] }) => box(bw, bh, bd, x, y, z)),
    ),
    part('trim', false, [
      box(
        w - 2 * PLINTH_SET,
        PLINTH,
        layout.face - PLINTH_SET - back,
        0,
        bottom + PLINTH / 2,
        (back + layout.face - PLINTH_SET) / 2,
      ),
    ]),
  ];
  for (const leaf of layout.leaves) {
    const hinge = { x: leaf.hinge[0], z: leaf.hinge[1], opens: leaf.opens } as const;
    const [cx, cy, cz] = leaf.center;
    const [lw, lh, ld] = leaf.size;
    const [x0, x1, y0, y1] = [cx - lw / 2, cx + lw / 2, cy - lh / 2, cy + lh / 2];
    const length = Math.min(0.3, lh / 5);
    const hx = cx - (leaf.opens * lw) / 2 + leaf.opens * 0.05; // by the seam
    parts.push(
      part(
        'aluminium',
        true,
        [
          box(FRAME, lh, ld, x0 + FRAME / 2, cy, cz),
          box(FRAME, lh, ld, x1 - FRAME / 2, cy, cz),
          box(lw - 2 * FRAME, FRAME, ld, cx, y0 + FRAME / 2, cz),
          box(lw - 2 * FRAME, FRAME, ld, cx, y1 - FRAME / 2, cz),
        ],
        hinge,
      ),
      part('pane-glass', false, [box(lw - 2 * FRAME, lh - 2 * FRAME, 0.006, cx, cy, cz)], hinge),
      part(
        'steel',
        false,
        [box(0.014, length, 0.014, hx, Math.min(bottom + 1.1, y1 - 0.2), cz + ld / 2 + 0.012)],
        hinge,
      ),
    );
  }
  return parts;
};

/** A box of a store's layout (its item's frame: origin at the box's centre, front +z). */
export interface StoreBox {
  readonly center: readonly [number, number, number];
  readonly size: readonly [number, number, number];
}

/** The long rack's cradle boards' tops above the floor (m), bottom first (Phase N7). */
const CRADLE_TOPS = [0.28, 0.73, 1.18];
const CRADLE = 0.02;
const POST = 0.04;

/**
 * The long-item rack (Phase N7): three posts at its back and three cradle boards across them — the
 * one source of the item's colliders (what physics collides with and what the stock lies on).
 */
export function longRackLayout(size: readonly number[]): StoreBox[] {
  const [w = 0, h = 0, d = 0] = size;
  const back = -d / 2 + POST / 2; // against the wall
  const posts: StoreBox[] = [-1, 0, 1].map((s) => ({
    center: [s * (w / 2 - 0.03), 0, back],
    size: [POST, h, POST],
  }));
  const depth = d - 0.04;
  const cradles: StoreBox[] = CRADLE_TOPS.map((top) => ({
    center: [0, top - CRADLE / 2 - h / 2, d / 2 - depth / 2],
    size: [w - 0.02, CRADLE, depth],
  }));
  return [...posts, ...cradles];
}

/** The deep shelves' tops above the floor (m), bottom first (Phase N7). */
const DEEP_TOPS = [0.1, 0.65, 1.2];
const BOARD = 0.025;
const SIDE = 0.03;
const BACK = 0.02;

/**
 * An open deep shelf unit (Phase N7): two sides, a back, three shelves and a top board — the one
 * source of the item's colliders.
 */
export function deepShelfLayout(size: readonly number[]): StoreBox[] {
  const [w = 0, h = 0, d = 0] = size;
  const inner = w - 2 * SIDE;
  const shelfDepth = d - BACK;
  return [
    { center: [-(w - SIDE) / 2, 0, 0], size: [SIDE, h, d] },
    { center: [(w - SIDE) / 2, 0, 0], size: [SIDE, h, d] },
    { center: [0, 0, -(d - BACK) / 2], size: [inner, h, BACK] },
    ...DEEP_TOPS.map((top): StoreBox => ({
      center: [0, top - BOARD / 2 - h / 2, BACK / 2],
      size: [inner, BOARD, shelfDepth],
    })),
    { center: [0, h / 2 - BOARD / 2, 0], size: [w, BOARD, d] },
  ];
}

/** A station shelf's boards' tops above the floor (m), bottom first (Phase N11). */
const STATION_TOPS = [0.12, 0.55, 0.98];

/**
 * A station's parts shelf (Phase N11): an open unit at its bench's end, two sides, a back, three
 * shelves under the 1.63 m eye height and a top board — the one source of the item's colliders.
 */
export function stationShelfLayout(size: readonly number[]): StoreBox[] {
  const [w = 0, h = 0, d = 0] = size;
  const inner = w - 2 * SIDE;
  return [
    { center: [-(w - SIDE) / 2, 0, 0], size: [SIDE, h, d] },
    { center: [(w - SIDE) / 2, 0, 0], size: [SIDE, h, d] },
    { center: [0, 0, -(d - BACK) / 2], size: [inner, h, BACK] },
    ...STATION_TOPS.map((top): StoreBox => ({
      center: [0, top - BOARD / 2 - h / 2, BACK / 2],
      size: [inner, BOARD, d - BACK],
    })),
    { center: [0, h / 2 - BOARD / 2, 0], size: [w, BOARD, d] },
  ];
}

const DOCK_SIDE = 0.02;
const DOCK_BOARD = 0.025;

/**
 * The tablet dock (Phase N11): a small open box on the wall — two sides, a back and the board the
 * tablets lie on — the one source of the item's colliders.
 */
export function tabletDockLayout(size: readonly number[]): StoreBox[] {
  const [w = 0, h = 0, d = 0] = size;
  const inner = w - 2 * DOCK_SIDE;
  return [
    { center: [-(w - DOCK_SIDE) / 2, 0, 0], size: [DOCK_SIDE, h, d] },
    { center: [(w - DOCK_SIDE) / 2, 0, 0], size: [DOCK_SIDE, h, d] },
    { center: [0, 0, -(d - DOCK_SIDE) / 2], size: [inner, h, DOCK_SIDE] },
    {
      center: [0, -h / 2 + DOCK_BOARD / 2, DOCK_SIDE / 2],
      size: [inner, DOCK_BOARD, d - DOCK_SIDE],
    },
  ];
}

const boxesOf = (layout: readonly StoreBox[]) =>
  layout.map(({ center: [x, y, z], size: [bw, bh, bd] }) => box(bw, bh, bd, x, y, z));

/**
 * The long-item rack: painted steel posts and cradle boards in the item's colour, a low steel lip
 * along each board's front so what lies there is seen to be held.
 */
const longRack: PropBuilder = (size) => {
  const layout = longRackLayout(size);
  const [w = 0, h = 0, d = 0] = size;
  const lips = CRADLE_TOPS.map((top) =>
    box(w - 0.02, 0.03, 0.01, 0, top + 0.015 - h / 2, d / 2 - 0.005),
  );
  return [part('body', true, boxesOf(layout)), part('steel', false, lips)];
};

/** An open shelf's look (m): its frame's edges, a tray's border and how far it lies in its board. */
const SHELF_EDGE = 0.006;
const TRAY_BORDER = 0.015;
const TRAY_CUT = 0.001;
const LIP = 0.008;
/** Its back (what stands on the shelf is seen against it), trays and lips. */
const SHELF_LOOK = { back: '#f3f9ff', tray: '#55626f', lip: '#d3dade' };
/** The same where the room is kept dark (Optics, the booths): nothing white beside a beam. */
const SHELF_DARK: typeof SHELF_LOOK = { back: '#7f8c9a', tray: '#333c46', lip: '#9aa7b3' };

/** How far the shade reaches on a shelf's back (m) under a board and beside a side, and its depth. */
const SHADE = { under: 0.16, beside: 0.14, dark: 0.7 };
/** The back's normals lean down by 45°: no lamp overhead grazes it, whose shadows would be saws. */
const LEAN = Math.PI / 4;

/**
 * The back seen between two boards (y0 to y1, ±x, facing +z at z), painted as deep in its corners
 * as such a recess is: darker under the upper board and beside the sides.
 */
const shelfBack = (x: number, y0: number, y1: number, z: number, hex: string) => {
  const g = new THREE.PlaneGeometry(2 * x, y1 - y0, 3, 2).translate(0, (y0 + y1) / 2, z);
  painted(g, hex);
  const [at, normal] = [g.getAttribute('position'), g.getAttribute('normal')];
  const colour = g.getAttribute('color');
  const [inner, low] = [x - SHADE.beside, y1 - Math.min(SHADE.under, (y1 - y0) / 2)];
  for (let i = 0; i < at.count; i++) {
    const [column, row] = [i % 4, Math.floor(i / 4)];
    if (column === 1 || column === 2) at.setX(i, column === 1 ? -inner : inner);
    if (row === 1) at.setY(i, low);
    const lit = (column % 3 === 0 ? 0.82 : 1) * (row === 0 ? SHADE.dark : 1);
    colour.setXYZ(i, lit * colour.getX(i), lit * colour.getY(i), lit * colour.getZ(i));
    normal.setXYZ(i, 0, -Math.sin(LEAN), Math.cos(LEAN));
  }
  return g;
};

/** A board (its top at y) with an opening for its tray all through it, `border` wide round it. */
const trayBoard = (x: number, z0: number, z1: number, y: number, border: number) => {
  const rectangle = <T extends THREE.Path>(path: T, r: number) => {
    path.moveTo(-x + r, -z1 + r);
    path.lineTo(x - r, -z1 + r);
    path.lineTo(x - r, -z0 - r);
    path.lineTo(-x + r, -z0 - r);
    path.closePath();
    return path;
  };
  const outline = rectangle(new THREE.Shape(), 0);
  outline.holes.push(rectangle(new THREE.Path(), border));
  return new THREE.ExtrudeGeometry(outline, { depth: BOARD, bevelEnabled: false })
    .rotateX(-Math.PI / 2)
    .translate(0, y - BOARD, 0);
};

/** A lip along a board's front from y0 to y1, ±x long, its top edge round. */
const shelfLip = (x: number, y0: number, y1: number, front: number) => {
  const r = LIP / 2;
  const profile = new THREE.Shape();
  profile.moveTo(0, y0);
  profile.lineTo(LIP, y0);
  profile.lineTo(LIP, y1 - r);
  profile.absarc(r, y1 - r, r, 0, Math.PI, false);
  profile.closePath();
  return new THREE.ExtrudeGeometry(profile, { depth: 2 * x, bevelEnabled: false, curveSegments: 5 })
    .rotateY(-Math.PI / 2)
    .translate(x, 0, front);
};

/**
 * An open shelf with boards at `boards` above the floor: a painted steel frame in the item's
 * colour, its edges taken off, before a pale back; a tray let into each board (never above it:
 * the parts stand on the board's top). With `lips`, one along each board's front, round at the
 * top, so that what stands there is seen to be held (a station shelf: its tiers' chips lie on it).
 */
const openShelf =
  (boards: readonly number[], lips: boolean, look = SHELF_LOOK): PropBuilder =>
  ([w = 0, h = 0, d = 0]) => {
    const [x, bottom, top] = [w / 2 - SIDE, -h / 2, h / 2 - BOARD];
    const [back, front] = [-d / 2 + BACK, d / 2 - (lips ? LIP : 0)];
    const tops = boards.map((y) => y - h / 2);
    return [
      part('body', true, [
        boardOut(-w / 2, bottom, -d / 2, -x, top, d / 2, SHELF_EDGE),
        boardOut(x, bottom, -d / 2, w / 2, top, d / 2, SHELF_EDGE),
        boardUp(-w / 2, top, -d / 2, w / 2, h / 2, d / 2, SHELF_EDGE),
        ...tops.map((y) => trayBoard(x, back, front, y, TRAY_BORDER)),
      ]),
      part('paint', true, [
        // Behind all of it a dark panel, seen under the lowest board only.
        painted(box(2 * x, h - BOARD, BACK / 2, 0, -BOARD / 2, -d / 2 + BACK / 4), look.tray),
        ...tops.map((y, i) =>
          shelfBack(x, y, (tops[i + 1] ?? top + BOARD) - BOARD, back, look.back),
        ),
        ...tops.map((y) =>
          painted(
            box(
              2 * (x - TRAY_BORDER),
              BOARD - 2 * TRAY_CUT,
              front - back - 2 * TRAY_BORDER,
              0,
              y - BOARD / 2,
              (front + back) / 2,
            ),
            look.tray,
          ),
        ),
        ...(lips
          ? tops.map((y) => painted(shelfLip(x, y - BOARD, y + 0.02, front), look.lip))
          : []),
      ]),
    ];
  };

/** The tablet dock: painted sides, back and board in the item's colour. */
const tabletDock: PropBuilder = (size) => [part('body', true, boxesOf(tabletDockLayout(size)))];

export const STORAGE_PROPS = {
  'glass-cabinet': glassCabinet,
  'long-rack': longRack,
  'deep-shelf': openShelf(DEEP_TOPS, false),
  'station-shelf': openShelf(STATION_TOPS, true),
  'station-shelf-dark': openShelf(STATION_TOPS, true, SHELF_DARK),
  'tablet-dock': tabletDock,
} satisfies Partial<Record<Prop, PropBuilder>>;
