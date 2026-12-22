import type { Prop } from '../../../gameplay/props';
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

/** The deep shelves: painted steel sides, back, shelves and top in the item's colour. */
const deepShelf: PropBuilder = (size) => [part('body', true, boxesOf(deepShelfLayout(size)))];

/**
 * A station shelf: painted steel sides, back, shelves and top in the item's colour, a steel lip
 * along each shelf's front so what stands there is seen to be held.
 */
const stationShelf: PropBuilder = (size) => {
  const [w = 0, h = 0, d = 0] = size;
  const lips = STATION_TOPS.map((top) =>
    box(w - 2 * SIDE, 0.02, 0.008, 0, top + 0.01 - h / 2, d / 2 - 0.004),
  );
  return [part('body', true, boxesOf(stationShelfLayout(size))), part('steel', false, lips)];
};

/** The tablet dock: painted sides, back and board in the item's colour. */
const tabletDock: PropBuilder = (size) => [part('body', true, boxesOf(tabletDockLayout(size)))];

export const STORAGE_PROPS = {
  'glass-cabinet': glassCabinet,
  'long-rack': longRack,
  'deep-shelf': deepShelf,
  'station-shelf': stationShelf,
  'tablet-dock': tabletDock,
} satisfies Partial<Record<Prop, PropBuilder>>;
