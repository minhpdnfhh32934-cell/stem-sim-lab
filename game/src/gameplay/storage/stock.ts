import { type Quat, quatFromYaw, type Vec3 } from '../../core/math';
import type { Placement, RoomDefinition } from '../../world/definitions';
import type { ItemDefinition } from '../item';

// The stock of the Physics hall's cabinets (Phase N2, docs/phase-n2-design.md §2.2): pure data
// work, no world. A cabinet is a placement of a hinged item with a carcass and a `cabinet` letter
// (`params.cabinet: "B"`); its shelves are its carcass's horizontal panels, numbered from the top
// ("B1" … "B4"). A piece is a placement naming a shelf (`params.shelf: "B2"`): it starts in that
// shelf's stock, not in the world. What a shelf holds is therefore data — the placements naming
// it, whoever added them — and where its pieces stand is worked out here, from the shelf and what
// else it holds (never from the placements' own positions, which may be anywhere).

/** The placement parameter naming a piece's shelf. */
export const SHELF_PARAM = 'shelf';
/** The placement parameter naming a cabinet's letter. */
export const CABINET_PARAM = 'cabinet';
/** A piece's entity state: true while it is out of its shelf's stock (absent: in it). */
export const OUT_KEY = 'stock.out';

/** A shelf id: its cabinet's letter(s) and its number from the top. */
const SHELF_ID = /^([A-Z]+)([1-9]\d*)$/;
/** Gap (m) round each piece on a shelf, and between two items' groups. */
const SLOT_GAP = 0.015;
const GROUP_GAP = 0.03;
/** The strip (m) along a shelf's front kept for its label. */
const LABEL_STRIP = 0.02;
/** A horizontal panel: thinner than this (m), and as wide and deep as these shares of the box. */
const PANEL_MAX = 0.05;
const PANEL_WIDTH = 0.6;
const PANEL_DEPTH = 0.2;
/** A panel whose top is this close (m) to the box's top is the cabinet's top, not a shelf. */
const TOP_MARGIN = 0.05;
/** The least size (m) of a group's aim box, so a single small piece is easy to aim at. */
const AIM_MIN = 0.12;

/** A shelf id's cabinet letter and number, or null if it is not one. */
export function parseShelf(id: string): { cabinet: string; number: number } | null {
  const m = SHELF_ID.exec(id);
  return m ? { cabinet: m[1] ?? '', number: Number(m[2]) } : null;
}

/** A surface pieces stand on inside a cabinet, in its frame (origin at the box's centre). */
export interface ShelfFrame {
  /** Its top (y). */
  readonly top: number;
  /** Where pieces may stand: x and z ranges (front +z). */
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  /** Height clear above it, up to the next panel. */
  readonly clear: number;
}

/** The kinds of store (Phase N7): a glass-fronted cabinet, a long-item rack, a deep shelf unit. */
export type StoreKind = 'cabinet' | 'rack' | 'deep';

/** What kind of store an item with shelves is: open storage (`storage`), else a cabinet. */
export const storeKind = (item: ItemDefinition): StoreKind => item.storage ?? 'cabinet';

/** The box an item takes in a store (Phase N7: its `stowed` box, a mat rolled), else its own. */
export const stockSize = (item: ItemDefinition): Readonly<Vec3> => item.stowed ?? item.visual.size;

/**
 * The shelves of a cabinet item, top first: its carcass's horizontal panels (the floor and the
 * shelves; not its top), each up to the next panel above. Behind its open aim box nothing stands
 * (that box is where the open cabinet is aimed at to close it); a strip at the front is kept for
 * the shelf's label. None for an item without a carcass. Open storage (Phase N7: a long rack's
 * cradles, a deep shelf unit's shelves) is stocked the same way from its `colliders`.
 */
export function shelfFrames(item: ItemDefinition): ShelfFrame[] {
  const carcass = item.hinged?.carcass ?? (item.storage ? (item.colliders ?? []) : []);
  const [w, h, d] = item.visual.size;
  const flat = carcass.filter(
    ({ size }) => size[1] < PANEL_MAX && size[0] >= PANEL_WIDTH * w && size[2] >= PANEL_DEPTH * d,
  );
  const open = item.visual.openBox;
  const back = open ? open.center[2] + open.size[2] / 2 : -Infinity;
  return flat
    .filter(({ center, size }) => center[1] + size[1] / 2 < h / 2 - TOP_MARGIN)
    .map(({ center, size }) => {
      const top = center[1] + size[1] / 2;
      let next = h / 2;
      for (const o of flat) {
        const bottom = o.center[1] - o.size[1] / 2;
        if (bottom > top + 1e-6 && bottom < next) next = bottom;
      }
      return {
        top,
        x0: center[0] - size[0] / 2,
        x1: center[0] + size[0] / 2,
        z0: Math.max(center[2] - size[2] / 2, back),
        z1: center[2] + size[2] / 2 - LABEL_STRIP,
        clear: next - top,
      };
    })
    .sort((a, b) => b.top - a.top);
}

/** Where one item's pieces stand on a shelf, in the cabinet's frame. */
export interface GroupLayout {
  /** Each piece's centre: the front row first, left to right; then the rows behind. */
  readonly positions: Vec3[];
  /** The box the group is aimed at by (centre, half-extents), the shelf's whole depth. */
  readonly center: Vec3;
  readonly half: Vec3;
  /** Whether it fits: on the shelf, under the next one. */
  readonly fits: boolean;
}

/**
 * Lays out a shelf's groups (one per item, in order) left to right: each a block of columns, as
 * many rows deep as its pieces' depth allows, the front row filled first. Each group's aim box is
 * at least `AIM_MIN` wide where the shelf has room, but never reaches past the middle of the gap
 * to a neighbour: two overlapping boxes hid the narrower one (the nearer face is the one aimed at:
 * B3's string between the pulley and the pendulum's string could not be aimed at).
 */
export function layoutShelf(
  frame: ShelfFrame,
  groups: readonly { readonly size: Readonly<Vec3>; readonly count: number }[],
): GroupLayout[] {
  const laid = placeGroups(frame, groups);
  return laid.map(({ from, to, layout }, i) => {
    const before = laid[i - 1];
    const after = laid[i + 1];
    const half = Math.max(to - from + SLOT_GAP, AIM_MIN) / 2;
    const middle = (from + to) / 2;
    const left = before ? Math.max(middle - half, (before.to + from) / 2) : middle - half;
    const right = after ? Math.min(middle + half, (to + after.from) / 2) : middle + half;
    const { center, half: halves } = layout;
    return {
      ...layout,
      center: [(left + right) / 2, center[1], center[2]],
      half: [(right - left) / 2, halves[1], halves[2]],
    };
  });
}

/** The groups placed left to right, each with the span of its pieces (from, to: x on the shelf). */
function placeGroups(
  frame: ShelfFrame,
  groups: readonly { readonly size: Readonly<Vec3>; readonly count: number }[],
): { readonly from: number; readonly to: number; readonly layout: GroupLayout }[] {
  let x = frame.x0 + SLOT_GAP;
  const depth = frame.z1 - frame.z0;
  return groups.map(({ size: [w, h, d], count }) => {
    const fitRows = Math.max(1, Math.floor((depth + SLOT_GAP) / (d + SLOT_GAP)));
    const cols = Math.max(1, Math.ceil(count / fitRows));
    const rows = Math.max(1, Math.ceil(count / cols));
    const positions: Vec3[] = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      positions.push([
        x + w / 2 + col * (w + SLOT_GAP),
        frame.top + h / 2 + 0.001,
        frame.z1 - SLOT_GAP - d / 2 - row * (d + SLOT_GAP),
      ]);
    }
    const width = cols * w + (cols - 1) * SLOT_GAP;
    const fits =
      x + width <= frame.x1 + 1e-9 && rows * (d + SLOT_GAP) <= depth + 1e-9 && h < frame.clear;
    const tall = Math.min(frame.clear, Math.max(h + 0.04, AIM_MIN));
    const center: Vec3 = [x + width / 2, frame.top + tall / 2, (frame.z0 + frame.z1) / 2];
    const from = x;
    x += width + GROUP_GAP;
    // Its width is the aim box's, settled with its neighbours' (`layoutShelf`).
    const layout = { positions, center, half: [width / 2, tall / 2, depth / 2] as Vec3, fits };
    return { from, to: from + width, layout };
  });
}

/** A cabinet's shelf in the world (or an open store's: Phase N7). */
export interface StockShelf {
  /** "B2". */
  readonly id: string;
  readonly cabinet: string;
  /** The kind of store it is in; only a cabinet has doors to open first. */
  readonly kind: StoreKind;
  /** The cabinet's entity id (`<room>/<placement>`), its room, where it stands (session frame). */
  readonly cabinetId: string;
  readonly roomId: string;
  readonly position: Readonly<Vec3>;
  readonly yaw: number;
  readonly frame: ShelfFrame;
  /** The cabinet's front in its frame (z, the front +z): half its depth. */
  readonly front: number;
}

/** One piece of the stock: a placement naming a shelf. */
export interface StockPiece {
  /** Its entity id, `<room>/<placement>`. */
  readonly entityId: string;
  readonly roomId: string;
  readonly placement: Placement;
  readonly item: ItemDefinition;
}

/** One item's pieces on one shelf: drawn together, aimed at together. */
export interface StockSlot {
  /** `<cabinet entity>|<shelf>|<item>`. */
  readonly key: string;
  readonly shelf: StockShelf;
  readonly item: ItemDefinition;
  /** In content order: the first one in stock is the one taken. */
  readonly pieces: readonly StockPiece[];
  /** Each place on the shelf, world (session frame) centres: the front ones empty first. */
  readonly positions: readonly Vec3[];
  /** The cabinet's turn: every piece stands square to it. */
  readonly rotation: Quat;
  /** The aim box (world centre, half-extents in the cabinet's frame, its rotation). */
  readonly center: Vec3;
  readonly halfExtents: Vec3;
  readonly fits: boolean;
}

/** The stock of one scene's rooms. */
export interface StockIndex {
  readonly shelves: ReadonlyMap<string, StockShelf>;
  readonly slots: readonly StockSlot[];
  /** Each piece's slot, by its entity id. */
  readonly slotOf: ReadonlyMap<string, StockSlot>;
  /** What the data asks for and cannot be: a piece naming no shelf here, a letter used twice. */
  readonly problems: readonly string[];
}

/** A point of a cabinet's frame (origin at its box centre) in the world. */
function toWorld(shelf: StockShelf, [lx, ly, lz]: Readonly<Vec3>): Vec3 {
  const c = Math.cos(shelf.yaw);
  const s = Math.sin(shelf.yaw);
  const [x, y, z] = shelf.position;
  return [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
}

/** Clearance (m) between a piece taken out of a cabinet and the cabinet's front. */
const TAKE_CLEARANCE = 0.02;

/**
 * Where a piece taken from its place `at` on a slot's shelf starts in the hands: straight out of
 * the cabinet, its back `TAKE_CLEARANCE` before the cabinet's front, at the height it stood. A held
 * piece is swept from where it is towards the hold point: from its place on the shelf, a hold point
 * below it (a high shelf, looked at level or down) met the shelf it stood on at once, and the piece
 * stayed there until the hold broke. Out of the cabinet only what lies between it and the hands
 * stops it. The open doors stand beside the front (hinged at its sides, 110° open), not before it.
 */
/** Furthest −z reach of an item's visual box or own colliders from its centre (m). */
export function backExtent(item: Pick<ItemDefinition, 'visual' | 'colliders'>): number {
  let back = item.visual.size[2] / 2;
  if (item.colliders) {
    for (const col of item.colliders) {
      back = Math.max(back, -col.center[2] + col.size[2] / 2);
    }
  }
  return back;
}

export function takenOut(slot: StockSlot, at: Readonly<Vec3>): Vec3 {
  const { shelf } = slot;
  const c = Math.cos(shelf.yaw);
  const s = Math.sin(shelf.yaw);
  const [x, y, z] = shelf.position;
  const lx = (at[0] - x) * c - (at[2] - z) * s; // toWorld's turn undone
  const lz = shelf.front + backExtent(slot.item) + TAKE_CLEARANCE;
  return toWorld(shelf, [lx, at[1] - y, lz]);
}

/**
 * The stock of a scene's rooms (as the world has them: in the session frame): its cabinets'
 * shelves, and each shelf's pieces grouped by item in content order, laid out on the shelf.
 */
export function buildStock(
  rooms: readonly RoomDefinition[],
  itemOf: (id: string) => ItemDefinition | undefined,
): StockIndex {
  const problems: string[] = [];
  const shelves = new Map<string, StockShelf>();
  const letters = new Set<string>();
  for (const room of rooms) {
    for (const p of room.placements) {
      const letter = p.params[CABINET_PARAM];
      if (typeof letter !== 'string') continue;
      const item = itemOf(p.item);
      const frames = item ? shelfFrames(item) : [];
      if (!item || frames.length === 0 || !/^[A-Z]+$/.test(letter)) {
        problems.push(`${room.id}/${p.id}: cabinet "${letter}" has no shelves`);
        continue;
      }
      if (letters.has(letter)) {
        problems.push(`${room.id}/${p.id}: cabinet letter "${letter}" is used twice`);
        continue;
      }
      letters.add(letter);
      const [x, y, z] = p.position;
      frames.forEach((frame, i) => {
        const id = `${letter}${i + 1}`;
        shelves.set(id, {
          id,
          cabinet: letter,
          kind: storeKind(item),
          cabinetId: `${room.id}/${p.id}`,
          roomId: room.id,
          position: [x, y + item.visual.size[1] / 2, z],
          yaw: p.rotationY,
          frame,
          front: item.visual.size[2] / 2,
        });
      });
    }
  }
  // Each shelf's pieces by item, in content order.
  const groups = new Map<string, Map<string, StockPiece[]>>();
  for (const room of rooms) {
    for (const p of room.placements) {
      const shelfId = p.params[SHELF_PARAM];
      if (typeof shelfId !== 'string') continue;
      const item = itemOf(p.item);
      if (!item || !shelves.has(shelfId)) {
        problems.push(`${room.id}/${p.id}: shelf "${shelfId}" is not in this scene`);
        continue;
      }
      let byItem = groups.get(shelfId);
      if (!byItem) groups.set(shelfId, (byItem = new Map<string, StockPiece[]>()));
      let pieces = byItem.get(item.id);
      if (!pieces) byItem.set(item.id, (pieces = []));
      pieces.push({ entityId: `${room.id}/${p.id}`, roomId: room.id, placement: p, item });
    }
  }
  const slots: StockSlot[] = [];
  const slotOf = new Map<string, StockSlot>();
  for (const [shelfId, byItem] of groups) {
    const shelf = shelves.get(shelfId);
    if (!shelf) continue;
    const lists = [...byItem.values()];
    const laid = layoutShelf(
      shelf.frame,
      lists.map((pieces) => ({
        size: pieces[0] ? stockSize(pieces[0].item) : [0, 0, 0],
        count: pieces.length,
      })),
    );
    const rotation = quatFromYaw(shelf.yaw);
    lists.forEach((pieces, g) => {
      const at = laid[g];
      const item = pieces[0]?.item;
      if (!at || !item) return;
      if (!at.fits) problems.push(`shelf ${shelfId}: ${item.id} does not fit`);
      const slot: StockSlot = {
        key: `${shelf.cabinetId}|${shelfId}|${item.id}`,
        shelf,
        item,
        pieces,
        positions: at.positions.map((p) => toWorld(shelf, p)),
        rotation,
        center: toWorld(shelf, at.center),
        halfExtents: at.half,
        fits: at.fits,
      };
      slots.push(slot);
      for (const piece of pieces) slotOf.set(piece.entityId, slot);
    });
  }
  return { shelves, slots, slotOf, problems };
}

/**
 * The places of a slot drawn when `stored` of its pieces are in stock: the last ones (the front
 * of the shelf empties first, as one takes from the front).
 */
export const storedPlaces = (slot: StockSlot, stored: number) =>
  slot.positions.slice(slot.positions.length - stored);

/**
 * The world position on its shelf of stored piece `entityId` (in `slot`), given `isStored`: the
 * stored pieces stand in the slot's last places in content order (the first one stored at the
 * front, `n − stored`, which `StockSystem.take` lifts out). Null if `entityId` is not stored here.
 */
export function storedPosition(
  slot: StockSlot,
  entityId: string,
  isStored: (id: string) => boolean,
): Readonly<Vec3> | null {
  let stored = 0;
  let rank = -1;
  for (const piece of slot.pieces) {
    if (!isStored(piece.entityId)) continue;
    if (piece.entityId === entityId) rank = stored;
    stored++;
  }
  if (rank < 0) return null;
  return slot.positions[slot.positions.length - stored + rank] ?? null;
}
