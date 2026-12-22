import { expect, type Page } from '@playwright/test';
import { type Quat, rotate } from '../src/core/math';
import { type ItemDefinition, ItemDefinitionSchema } from '../src/gameplay/item';
import { mountedPose, turned, type Mount } from '../src/gameplay/experiment/assembly';
import { BENCH_PIECE_POSES, type PiecePose } from '../src/gameplay/experiment/benchPiecePoses';
import { FINE_ADJUST } from '../src/gameplay/experiment/HandleSystem';
import { buildStock, type StockSlot } from '../src/gameplay/storage/stock';
import { PHASE_N7_BASES, PHASE_N7B_BASES, placeAllBasesAsBefore } from '../src/persistence/phaseN7';
import { RoomDefinitionSchema } from '../src/world/definitions';
import { bundledContent } from './bundledContent';
import { beforeStore, Frame, HOOKE, LAUNCHER, placed, TOWER, type WingStation } from './station';
import {
  actionOver,
  afterFrame,
  type Aim,
  approach,
  EYE_HEIGHT,
  expectDebug,
  gameFrame,
  handsFree,
  lookAngles,
  menuContinue,
  position,
  SENSITIVITY,
  use,
  type Vec3,
} from './support';

// Helpers for the specs that work a station by hand (Phase N3, one helper for the four N3 slices):
// where each piece stands on its shelf (the stock's own layout, stock.ts, from the content files: no
// JSON module is imported), fetching it, carrying it to its station, fitting it there (E aimed at
// the apparatus: its step decides where it goes), turning it, dragging a part held with the left
// button, putting it back. Since Phase N11 the nine open stations are in the Physics wing, each
// with its parts on its own shelf beside its bench (e2e/station.ts: its frame, stand and shelf;
// `wingHand` here); the old hall's cabinets, the O-bench and the tall-rig corner are parked, and the
// helpers below that name them (`withBasesAsBefore`, `yawBefore`, `placedBefore`) are kept only
// for the `@planned` specs of the parked experiments (not in the default run, playwright.config.ts),
// which come back with their rooms. Every room is open since 2026-12-15 and no spec is @planned
// any more; Dynamics' six (N11 phase 2a) came back first: the spring stand's helpers below are its
// floor bay's in Dynamics.
//
// Pieces are interchangeable (Phase N3): identical instruments share one slot, and a slot hands out
// its first piece in stock, whatever station that piece was placed for; fitted, it serves the
// station it is fitted on. A spec asks for a piece by the id of its own station's (that names its
// slot) and gets the one the shelf hands out: `takeFromShelf`, `take` and `fit` return its id, and
// `pieceFor` gives it later. Each page's stock is followed here: what was taken, put back, or out
// in the save the page continued from (`outOfStock`, `nextSave`).

const items = new Map(
  bundledContent.items.map((raw) => {
    const item = ItemDefinitionSchema.parse(raw);
    return [item.id, item] as const;
  }),
);
/** The hall's scene: its rooms in its own order (the stock's order, as the game builds it). */
const HALL = 'physics-lab';
const rooms = (bundledContent.scenes.find((s) => s.id === HALL)?.rooms ?? []).map((id) =>
  RoomDefinitionSchema.parse(bundledContent.rooms.find((r) => r.id === id)),
);
/** The stock of the Physics scene (the wing: its shelves, docks and the spares shelf), as the game builds it. */
export const stock = buildStock(rooms, (id) => items.get(id));

interface PlacementRecord {
  readonly roomId: string;
  readonly id: string;
  readonly item: string;
  readonly position: Vec3;
  readonly rotationY: number;
  readonly params: Record<string, unknown>;
}

const placements = new Map<string, PlacementRecord>();
for (const rawRoom of bundledContent.rooms) {
  const room = RoomDefinitionSchema.parse(rawRoom);
  for (const p of room.placements) {
    placements.set(`${room.id}/${p.id}`, {
      roomId: room.id,
      id: p.id,
      item: p.item,
      position: [p.position[0], p.position[1], p.position[2]],
      rotationY: p.rotationY,
      params: p.params,
    });
  }
}

/**
 * A save (`labSave`, `sceneSave`) with each apparatus Phase N7a keeps in a store standing where it
 * stood before N7a — the air track, the lever pivot and Ohm's law's work mat on the O-bench, out of
 * their stores, their poses saved — and Ohm's law's baseboard out of its stock (back on H2 unless
 * the save fits it): what the v16 migration writes into an older save (`phaseN7.ts`). A spec of such
 * a station starts from it, so it keeps testing what it tested before N7a.
 */
/** The held piece's heading (°) on the debug panel's Dynamic line (Phase N7a: `yaw N°`). */
export async function heldYaw(page: Page, id: string): Promise<number> {
  const text = await page.locator('.debug-text').innerText();
  const line = new RegExp(`${id.replace(/[|.]/g, (c) => `\\${c}`)}\\s+.* yaw (-?\\d+)°`).exec(text);
  if (!line) throw new Error(`no heading for ${id} on the debug panel`);
  return Number(line[1]);
}

/**
 * Phase N8b: turns the held piece `id` with the wheel (15° a notch) until its heading is
 * `holderYaw` (°: the apparatus it goes on) within half a notch — square to it, the right way round
 * — or, `either`, half a turn off it too (a piece that goes on either way along: a glider, a gate).
 */
export async function squareHeld(page: Page, id: string, holderYaw: number, either = false) {
  // The piece its shelf handed out for `id` (interchangeable pieces: the first in stock).
  const held = pieceFor(page, id);
  for (let i = 0; i < 30; i++) {
    let off = (((((await heldYaw(page, held)) - holderYaw) % 360) + 540) % 360) - 180;
    if (either && Math.abs(off) > 90) off -= Math.sign(off) * 180;
    if (Math.abs(off) < 8) return;
    // The wheel down turns it clockwise seen from above: its heading falls.
    await page.mouse.wheel(0, off > 0 ? 100 : -100);
    await page.waitForTimeout(400); // physics turns it on its steps
  }
  throw new Error(`${id} did not come square to its apparatus`);
}

/**
 * The heading (°, as the debug panel prints it) of an apparatus a `withBasesAsBefore` save stands
 * where it stood before N7, read from that pose: the debug panel lists only four dynamic bodies
 * (the held or focused one first), and a standing apparatus is often not among them.
 */
export function yawBefore(entityId: string): number {
  const pose = PHASE_N7B_BASES[entityId] ?? PHASE_N7_BASES[entityId];
  if (!pose) throw new Error(`${entityId} has no pose from before N7`);
  const [, qy, , qw] = pose.rotation;
  return Math.round((2 * Math.atan2(qy, qw) * 180) / Math.PI);
}

export function withBasesAsBefore<T extends { world: object }>(save: T): T {
  return { ...save, world: placeAllBasesAsBefore(save.world as Record<string, unknown>) };
}

/**
 * An apparatus placement as it stood before N7 (its pose in the saves `withBasesAsBefore` writes):
 * the content's own placement is now its shelf's, so a spec's points are worked from this one. Base
 * point (box bottom), yaw from the saved turn about +y.
 */
export function placedBefore(
  entityId: string,
  itemId: string,
): { position: Vec3; rotationY: number; item: string } {
  const pose = PHASE_N7B_BASES[entityId] ?? PHASE_N7_BASES[entityId];
  if (!pose) throw new Error(`${entityId} has no pose from before N7`);
  const [x, y, z] = pose.position;
  const [, qy, , qw] = pose.rotation;
  return {
    position: [x, y - itemOf(itemId).visual.size[1] / 2, z],
    rotationY: 2 * Math.atan2(qy, qw),
    item: itemId,
  };
}

/** An item as the game has it. */
export function itemOf(id: string): ItemDefinition {
  const item = items.get(id);
  if (!item) throw new Error(`no item "${id}"`);
  return item;
}

/** The stock slot of the piece placed as `entityId` (`<room>/<placement>`). */
export function slotOf(entityId: string): StockSlot {
  const slot = stock.slotOf.get(entityId);
  if (!slot) throw new Error(`${entityId} is in no cabinet's stock`);
  return slot;
}

/** A slot's id as the Focus line's pattern (`expectDebug` takes a regular expression). */
export const focusOf = (slot: StockSlot) => `stock:${slot.key}`.replace(/[|.]/g, (c) => `\\${c}`);

/** Before the north wall's cabinets, clear of their doors' swing (stationZones). */
export const CABINET_ROW_Z = -10.2;
/** Out from before a cabinet, clear of every open door: the way along that wall (m). */
const WAY_OUT = 1.4;
/** Below this height (m) a slot is on a store's bottom shelf: what is taken from it is lifted first. */
const BOTTOM_SHELF_Y = 0.3;
/** How near (m) the player stands to the spot before a slot to take from it. */
const AT_SLOT = 0.15;

/**
 * Where to stand to take from a slot: before its store, level with the slot (any wall) — a
 * station's parts shelf at arm's length (`beforeStore`, Phase N11), a cabinet clear of its doors.
 */
export function beforeSlot(slot: StockSlot): { x: number; z: number } {
  const [x, , z] = slot.shelf.position;
  const c = Math.cos(slot.shelf.yaw);
  const s = Math.sin(slot.shelf.yaw);
  const lx = (slot.center[0] - x) * c - (slot.center[2] - z) * s;
  const out = beforeStore(slot.shelf.cabinetId);
  return { x: x + lx * c + out * s, z: z - lx * s + out * c };
}

/**
 * Out along the way before a slot's wall, level with the slot: clear of every open door. `out`
 * (m): a station's own (`HandStation.wayOut`: cabinet G in the booth has its front row 2.5 m away).
 */
function wayBefore(slot: StockSlot, out = WAY_OUT): { x: number; z: number } {
  const before = beforeSlot(slot);
  const yaw = slot.shelf.yaw;
  return { x: before.x + out * Math.sin(yaw), z: before.z + out * Math.cos(yaw) };
}

// ---- each page's stock -----------------------------------------------------------------------

interface PageStock {
  /** The cabinets opened in this page's game. */
  readonly opened: Set<string>;
  /** Stock pieces out of their shelves (taken, or out in the save the game continued from). */
  readonly out: Set<string>;
  /** Per piece asked for, the one its shelf handed out. */
  readonly handed: Map<string, string>;
}
const pages = new WeakMap<Page, PageStock>();

function stockOf(page: Page): PageStock {
  let s = pages.get(page);
  if (!s) pages.set(page, (s = { opened: new Set(), out: new Set(), handed: new Map() }));
  return s;
}

/** Pieces a save the page continues from has out of the stock (an assembly fitted, say). */
export function outOfStock(page: Page, ids: Iterable<string>): void {
  for (const id of ids) stockOf(page).out.add(id);
}

/** The piece a slot hands out now in the page's game: its first in stock. */
export function handedOut(page: Page, slot: StockSlot): string {
  const { out } = stockOf(page);
  const piece = slot.pieces.find((p) => !out.has(p.entityId));
  if (!piece) throw new Error(`shelf ${slot.shelf.id} has no ${slot.item.id} left`);
  return piece.entityId;
}

/** The piece standing for `entityId`: the one its shelf handed out when it was asked for. */
export const pieceFor = (page: Page, entityId: string) =>
  stockOf(page).handed.get(entityId) ?? entityId;

// ---- taking, carrying, fitting, putting back -------------------------------------------------

/** The prompts the helpers check, in the language the page is played in. */
export interface Prompts {
  readonly open: string;
  readonly take: string;
  readonly fit: string;
}
export const ENGLISH: Prompts = { open: 'Open', take: 'Take one', fit: 'Fit the' };
export const VIETNAMESE: Prompts = { open: 'Mở', take: 'Lấy một cái', fit: 'Lắp' };

/**
 * Takes from the shelf of the piece placed as `entityId` (its cabinet opened first, once), standing
 * before it: the first in stock comes into the hands. Returns its id.
 */
export async function takeFromShelf(
  page: Page,
  aim: Aim,
  entityId: string,
  prompts: Prompts = ENGLISH,
): Promise<string> {
  const slot = slotOf(entityId);
  const s = stockOf(page);
  const before = beforeSlot(slot);
  // Within 0.15 m of the spot, not approach's 0.3 m: a slot on a bottom shelf (0.16 m up), seen from
  // 0.28 m short of the spot, is 2.33 m from the eye, past the hands' 2.2 m reach (Focus: —; the
  // magnetic force's U-magnet at H4, the lever's and Hooke's hangers at B4, GPU 2026-12-04).
  await approach(page, aim, before.x, before.z, AT_SLOT);
  const cabinet = slot.shelf.cabinetId;
  // Open storage (Phase N7: the long rack, deep shelves) has no doors to open.
  if (slot.shelf.kind === 'cabinet' && !s.opened.has(cabinet)) {
    const [x, y, z] = slot.shelf.position;
    await use(page, aim, [x, y + 0.2, z], cabinet, prompts.open);
    await page.waitForTimeout(800); // the doors swing open (0.5 s)
    s.opened.add(cabinet);
  }
  const id = handedOut(page, slot);
  await use(page, aim, slot.center, focusOf(slot), prompts.take);
  await expectDebug(page, 'Holding', id);
  s.out.add(id);
  s.handed.set(entityId, id);
  // Still looking at the shelf: out of the cabinet and up into the hands before turning away.
  await page.waitForTimeout(800);
  if (slot.center[1] < BOTTOM_SHELF_Y) {
    // From a bottom shelf, taken looking down at it, it comes up low by the shelf: turned away at
    // once, the hold point swings round past the bench beside the shelf and the piece, below the
    // bench's top, is held back by the bench's end until the hands let it go (Young's screen at DS3,
    // the decay source at RD3: fallen between the shelf and the bench, GPU 2026-12-15). Lifted first,
    // the view level, still facing the shelf, as a player looks up before turning with it.
    await aim.at([slot.center[0], EYE_HEIGHT, slot.center[2]]);
    await page.waitForTimeout(800);
    await expectDebug(page, 'Holding', id);
  }
  return id;
}

/** Walks along floor points (x, z), in order. */
export async function walkPath(page: Page, aim: Aim, path: readonly (readonly [number, number])[]) {
  for (const [x, z] of path) await approach(page, aim, x, z);
}

/** Aimed at `target` (focused as `focus`) with a piece held: E fits it where its step puts it. */
export async function fitHeld(
  page: Page,
  aim: Aim,
  target: Vec3,
  focus: string,
  prompts: Prompts = ENGLISH,
) {
  await aim.at(target);
  await expectDebug(page, 'Focus', focus);
  await expect(page.locator('.hud-prompt')).toContainText(prompts.fit);
  await seatHeld(page, aim);
}

/** How far (m) from where E was pressed counts as having stepped in, and is stepped back within. */
const STEPPED_IN = 0.1;

/**
 * E with a held piece aimed where it goes: fitted (hung, plugged in) with both hands. The player
 * may step in to the apparatus first (ActionSystem's step in: out of reach where E was pressed);
 * once the piece is seated and the hands are back they step back to where they pressed it, so the
 * views after it are from where the spec stood as before. From the step in, a view along the bench
 * met another piece first (the supply before the joulemeter, the ball under the magnet).
 */
export async function seatHeld(page: Page, aim: Aim) {
  const from = await position(page);
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  await handsFree(page); // fitted with both hands: they come back first
  const here = await position(page);
  if (Math.hypot(here[0] - from[0], here[2] - from[2]) > STEPPED_IN) {
    await approach(page, aim, from[0], from[2], STEPPED_IN);
  }
}

/** One station worked by hand: where it is worked from, the way to it, where it is aimed at. */
export interface HandStation {
  readonly id: string;
  /** Where the player stands to work it, facing it. */
  readonly stand: { readonly x: number; readonly z: number };
  /**
   * Floor points from the hall's way before the cabinets to the stand, in order (walked back
   * reversed); none: straight. From the first of them the cabinets are reached along the way
   * before their wall, clear of every open door.
   */
  readonly via?: readonly (readonly [number, number])[];
  /** A way of its own from the stand to before a slot's cabinet (both walls, round the benches). */
  readonly toShelf?: (slot: StockSlot) => readonly (readonly [number, number])[];
  /** A point of the apparatus clear of every piece: aimed at to fit a held piece. */
  readonly fitAt: Vec3;
  /** How far (m) out from before a cabinet its way runs, if not the hall's 1.4 m (N5: the booth). */
  readonly wayOut?: number;
}

/**
 * A station of the Physics wing worked by hand (Phase N11): from its stand straight to before its
 * own parts shelf beside the bench and back (open, no doors to keep clear of), aimed at `fitAt` to
 * fit a held piece (a point of its apparatus clear of every piece; default its box's centre).
 */
export function wingHand(station: WingStation, fitAt?: Vec3): HandStation {
  return {
    id: station.id,
    stand: station.stand,
    toShelf: () => [],
    wayOut: 0,
    fitAt: fitAt ?? station.onApparatus(0, 0, 0),
  };
}

/** The floor points from a station's stand to the way before `slot`'s cabinet. */
function wayToShelf(station: HandStation, slot: StockSlot): (readonly [number, number])[] {
  if (station.toShelf) return [...station.toShelf(slot)];
  const way = wayBefore(slot, station.wayOut);
  const [fx] = station.via?.[0] ?? [station.stand.x, station.stand.z];
  return [...[...(station.via ?? [])].reverse(), [fx, way.z], [way.x, way.z]];
}

/** From the station to the way before a slot's cabinet. */
export async function toShelf(page: Page, aim: Aim, station: HandStation, slot: StockSlot) {
  await walkPath(page, aim, wayToShelf(station, slot));
}

/** From before a slot's cabinet back to the station's stand. */
export async function toStation(page: Page, aim: Aim, station: HandStation, slot: StockSlot) {
  const way = wayBefore(slot, station.wayOut);
  await approach(page, aim, way.x, way.z); // straight out from the cabinet first
  await walkPath(page, aim, [...wayToShelf(station, slot)].reverse());
  await approach(page, aim, station.stand.x, station.stand.z);
}

/** Fetches a piece (the first in stock of its slot), carries it to the station, aims at it. */
export async function take(
  page: Page,
  aim: Aim,
  station: HandStation,
  entityId: string,
  prompts: Prompts = ENGLISH,
): Promise<string> {
  const slot = slotOf(entityId);
  await toShelf(page, aim, station, slot);
  const id = await takeFromShelf(page, aim, entityId, prompts);
  await toStation(page, aim, station, slot);
  await expectDebug(page, 'Holding', id);
  await aim.at(station.fitAt);
  await expectDebug(page, 'Focus', station.id);
  await expect(page.locator('.hud-prompt')).toContainText(prompts.fit);
  return id;
}

/** Takes a piece and fits it (E aimed at the station: its step decides where). Returns its id. */
export async function fit(
  page: Page,
  aim: Aim,
  station: HandStation,
  entityId: string,
  prompts: Prompts = ENGLISH,
): Promise<string> {
  const id = await take(page, aim, station, entityId, prompts);
  await seatHeld(page, aim);
  return id;
}

/** Puts the held piece back on its shelf (E aimed at its slot), from the station if one is named. */
export async function putBack(page: Page, aim: Aim, entityId: string, station?: HandStation) {
  const id = pieceFor(page, entityId);
  const slot = slotOf(id);
  if (station) await toShelf(page, aim, station, slot);
  const before = beforeSlot(slot);
  await approach(page, aim, before.x, before.z);
  await aim.at(slot.center);
  await expectDebug(page, 'Focus', focusOf(slot));
  await expect(page.locator('.hud-prompt')).toContainText(`Put it back on shelf ${slot.shelf.id}`);
  await page.keyboard.press('e');
  await afterFrame(page);
  await expectDebug(page, 'Holding', '—');
  stockOf(page).out.delete(id);
}

/** E (or F, `key`) on a piece aimed at `point`, its prompt checked first, `times` times. */
export async function press(
  page: Page,
  aim: Aim,
  point: Vec3,
  entityId: string,
  prompt: string,
  key: 'e' | 'g' = 'e',
  times = 1,
) {
  await actionOver(page); // a two-handed fit just made: its hands come back first
  await aim.at(point);
  await expectDebug(page, 'Focus', entityId);
  await expect(page.locator('.hud-prompt')).toContainText(prompt);
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await afterFrame(page);
  }
}

/**
 * Turns a fitted piece `times` with `key`, aimed at it: E is the turn up where E reads nothing else,
 * F the next action (on an instrument that reads results, E reads them and F turns it up).
 */
export const turn = (page: Page, aim: Aim, at: Vec3, id: string, key: 'e' | 'g', times: number) =>
  press(page, aim, at, id, 'Turn the', key, times);

/** Turns the view from `from` to `point` with the left button held (deltas to the captured pointer). */
export async function dragTo(page: Page, aim: Aim, from: Vec3, point: Vec3) {
  const [yaw, pitch] = lookAngles(from, point);
  // A constructed MouseEvent's movementX/Y reach the page as whole pixels, cut towards zero
  // (3.7 → 3, Edge 2026-12-04): rounded here, and the view tracked from what was sent (cut, a drag
  // fell up to 1 px short, and every aim after it was off by that much).
  const x = Math.round((aim.yaw - yaw) / SENSITIVITY);
  const y = Math.round((aim.pitch - pitch) / SENSITIVITY);
  await page.evaluate(
    ({ x, y }) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })),
    { x, y },
  );
  aim.yaw -= x * SENSITIVITY;
  aim.pitch -= y * SENSITIVITY;
  await gameFrame(page);
  await gameFrame(page);
}

/**
 * Standing at `from`, holds the left button on `part` (its prompt checked), drags the view to
 * `point` (none: lets go at once), lets go.
 */
export async function drag(
  page: Page,
  aim: Aim,
  _from: Vec3,
  part: Vec3,
  point: Vec3 | null,
  prompt: string,
) {
  // Where the player stands now, not where the spec meant (a bench or a collider can stop the walk
  // short): the angles are worked from it.
  await page.waitForTimeout(300); // the 4 Hz debug text
  const here = await position(page);
  await aim.at(part, here);
  await expect(page.locator('.hud-prompt')).toContainText(prompt);
  await page.mouse.down();
  await gameFrame(page);
  if (point) await dragTo(page, aim, here, point);
  await page.mouse.up();
  await gameFrame(page);
}

/**
 * Holds the left button on a fitted piece at `part` and slides it `delta` m along its world `axis`
 * (a unit vector), as precisely as whole pixels allow, then lets go. A slide follows the point of
 * its line nearest the view (HandleSystem's `valueNearestRay`), and one pixel of the view moves
 * that point by millimetres from a stand (6 mm at 1.25 m with the line 30° off the view): an
 * alignment checked to ±0.5 or ±1 mm is met by aiming at its mark only by chance. So the view's
 * whole-pixel move (both yaw and pitch) is chosen whose nearest point lies `delta` along, worked out
 * here with the game's own construction from the eye and the view — under fine adjust (Shift held,
 * a quarter of the view's move: FINE_ADJUST), as a student lines a piece up, so what the pixels and
 * the aim leave is a quarter as large and the piece settles on the graduation of its scale it is
 * let go near (its mount's `notch`, owner's decision 2026-12-05). `settled`, if given, says the piece
 * is where it must be (its station's step reached): no further nudge once it does.
 */
export async function dragAlong(
  page: Page,
  aim: Aim,
  part: Vec3,
  axis: Vec3,
  delta: number,
  prompt: string,
  settled?: () => Promise<boolean>,
) {
  // Lined up as a student does: slid, looked at, nudged again until it sits where it was meant to
  // (what the view's move leaves can exceed the notch's third of a graduation: GPU 2026-12-05,
  // Charles' ruler once let go 0.1 mm short of its 0, unsettled). The slide's value is read on the
  // debug panel's Slide line, the piece looked at where it should be.
  const at = (v: number): Vec3 => [
    part[0] + axis[0] * v,
    part[1] + axis[1] * v,
    part[2] + axis[2] * v,
  ];
  await aim.at(part);
  const start = await slideValue(page);
  if (start === null) {
    await slideOnce(page, aim, part, axis, delta, prompt);
    return;
  }
  const target = start + delta;
  let now = start;
  for (let i = 0; i < 4 && Math.abs(now - target) > 1e-7; i++) {
    await slideOnce(page, aim, at(now - start), axis, target - now, prompt);
    await aim.at(at(delta));
    now = (await slideValue(page)) ?? now;
    if (settled && (await settled())) return;
  }
}

/** The value of the fitted piece's slide aimed at, on the debug panel's Slide line, or null. */
async function slideValue(page: Page): Promise<number | null> {
  await page.waitForTimeout(300); // the 4 Hz debug text
  const text = await page.locator('.debug-text').innerText();
  const line = /Slide:\s+\S+ \S+ (-?[\d.]+)/.exec(text);
  return line ? Number(line[1]) : null;
}

/**
 * Aimed at `part` from `here` till the HUD offers `prompt`; if it does not, a few millimetres up,
 * down and either way along `axis` (an aim that grazes an edge of the piece passes it by a
 * millimetre: the view's whole pixels and the player's few millimetres of drift decide; GPU
 * 2026-12-12, light gate B's arm). Returns the point the prompt came at.
 */
async function aimWithPrompt(
  page: Page,
  aim: Aim,
  part: Vec3,
  axis: Vec3,
  here: Vec3,
  prompt: string,
): Promise<Vec3> {
  const prompted = page.locator('.hud-prompt');
  const step = 0.003;
  const offsets: Vec3[] = [
    [0, step, 0],
    [0, -step, 0],
    [axis[0] * step, axis[1] * step, axis[2] * step],
    [-axis[0] * step, -axis[1] * step, -axis[2] * step],
  ];
  await aim.at(part, here);
  try {
    await expect(prompted).toContainText(prompt, { timeout: 2500 });
    return part;
  } catch {
    // Not offered here: the nearby points, then the last one held to the usual wait.
  }
  for (let i = 0; i < offsets.length; i++) {
    const o = offsets[i] ?? [0, 0, 0];
    const p: Vec3 = [part[0] + o[0], part[1] + o[1], part[2] + o[2]];
    await aim.at(p, here);
    if (i === offsets.length - 1) {
      await expect(prompted).toContainText(prompt);
      return p;
    }
    try {
      await expect(prompted).toContainText(prompt, { timeout: 1500 });
      return p;
    } catch {
      // The next point.
    }
  }
  return part;
}

/** One slide by dragAlong's whole-pixel move under fine adjust (no checking where it went). */
async function slideOnce(
  page: Page,
  aim: Aim,
  part: Vec3,
  axis: Vec3,
  delta: number,
  prompt: string,
) {
  await page.waitForTimeout(300); // the 4 Hz debug text
  const here = await position(page);
  part = await aimWithPrompt(page, aim, part, axis, here, prompt);
  const eye: Vec3 = [here[0], here[1] + EYE_HEIGHT, here[2]];
  const along = (yaw: number, pitch: number) => {
    const dir: Vec3 = [
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    ];
    const w = [part[0] - eye[0], part[1] - eye[1], part[2] - eye[2]];
    const dot = (a: readonly number[], b: readonly number[]) =>
      (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
    const b = dot(axis, dir);
    return (b * dot(dir, w) - dot(axis, w)) / (1 - b * b);
  };
  const start = along(aim.yaw, aim.pitch);
  let best: [number, number, number] = [0, 0, Infinity];
  for (let x = -160; x <= 160; x++) {
    for (let y = -160; y <= 160; y++) {
      const moved = along(aim.yaw - x * SENSITIVITY, aim.pitch - y * SENSITIVITY) - start;
      const off = Math.abs(moved * FINE_ADJUST - delta);
      if (off < best[2]) best = [x, y, off];
    }
  }
  await page.keyboard.down('Shift'); // fine adjust from the grab
  await gameFrame(page);
  await page.mouse.down();
  await gameFrame(page);
  const [x, y] = best;
  await page.evaluate(
    ({ x, y }) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })),
    { x, y },
  );
  aim.yaw -= x * SENSITIVITY;
  aim.pitch -= y * SENSITIVITY;
  await gameFrame(page);
  await gameFrame(page);
  await page.mouse.up();
  await gameFrame(page);
  await page.keyboard.up('Shift');
  await gameFrame(page);
}

/** At a station's stand: holds the left button on `part`, drags the view to `point`, lets go. */
export async function dragAt(
  page: Page,
  aim: Aim,
  station: HandStation,
  part: Vec3,
  point: Vec3 | null,
  prompt: string,
) {
  await approach(page, aim, station.stand.x, station.stand.z, 0.15);
  await drag(page, aim, [station.stand.x, 0, station.stand.z], part, point, prompt);
}

/** A point of an apparatus's frame (from its box's centre) in the world: its placement turned. */
export function onApparatus(
  placement: { position: Vec3; rotationY: number; item: string },
  local: Vec3,
): Vec3 {
  const item = itemOf(placement.item);
  const [x, y, z] = local;
  const c = Math.cos(placement.rotationY);
  const s = Math.sin(placement.rotationY);
  const [px, py, pz] = placement.position;
  // A yaw turn (three.js about +y): x' = x·cos + z·sin, z' = −x·sin + z·cos.
  return [px + x * c + z * s, py + item.visual.size[1] / 2 + y, pz - x * s + z * c];
}

/** Optional overrides when aiming at an item's action-scoped aim box (`aimAtBox`). */
export interface AimBoxOptions {
  /** Override the mount's slide value (in the mount's unit) when it differs from `slide.start`. */
  readonly slide?: number;
  /** Override the mount's turn value (degrees) when it differs from `turn.start`. */
  readonly turn?: number;
  /** Override the mount's hinge angle (degrees) instead of reading it from the `Station:` line. */
  readonly hinge?: number;
  /** Approximate world point of a free dynamic body so it can be focused and read from `Dynamic:`. */
  readonly hint?: Vec3;
  /** Approximate world point on a dynamic station (clear of pieces) to read its live pose from `Dynamic:`. */
  readonly stationHint?: Vec3;
}

interface WorldPose {
  readonly position: Vec3;
  readonly rotation: Quat;
}

const FRONT_AXIS: Readonly<Vec3> = [0, 0, 1];

function placementOf(entityId: string): PlacementRecord {
  const p = placements.get(entityId);
  if (!p) throw new Error(`no placement "${entityId}"`);
  return p;
}

function basePoseOf(entityId: string): WorldPose {
  const saved = PHASE_N7B_BASES[entityId] ?? PHASE_N7_BASES[entityId];
  if (saved) {
    return {
      position: [saved.position[0], saved.position[1], saved.position[2]],
      rotation: [saved.rotation[0], saved.rotation[1], saved.rotation[2], saved.rotation[3]],
    };
  }
  const placement = placementOf(entityId);
  const item = itemOf(placement.item);
  const ry = placement.rotationY;
  return {
    position: [
      placement.position[0],
      placement.position[1] + item.visual.size[1] / 2,
      placement.position[2],
    ],
    rotation: [0, Math.sin(ry / 2), 0, Math.cos(ry / 2)],
  };
}

function dynamicPoseOf(debugText: string, liveId: string): WorldPose | null {
  const escaped = liveId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(
    `^\\s+${escaped}\\s+(-?[\\d.]+),\\s*(-?[\\d.]+),\\s*(-?[\\d.]+)\\s+m\\b([^\\n]*)`,
    'm',
  ).exec(debugText);
  if (!m) return null;
  const yawMatch = /\byaw\s+(-?\d+)°/.exec(m[4] ?? '');
  const yaw = (Number(yawMatch?.[1] ?? 0) * Math.PI) / 180;
  return {
    position: [Number(m[1]), Number(m[2]), Number(m[3])],
    rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
  };
}

function stationParamsOf(debugText: string): Record<string, number> {
  const params: Record<string, number> = {};
  const line = /Station:\s+[^\n]+/.exec(debugText)?.[0] ?? '';
  for (const m of line.matchAll(/\b([A-Za-z0-9_]+)=(-?[\d.eE+-]+)/g)) {
    const key = m[1];
    if (key) params[key] = Number(m[2]);
  }
  return params;
}

function findMountChain(
  holderItem: ItemDefinition,
  targetTags: readonly string[],
  preferredMountId?: string,
  depth = 0,
): Mount[] | null {
  const chains: Mount[][] = [];
  for (const mount of holderItem.mounts ?? []) {
    if (mount.accepts.some((t) => targetTags.includes(t))) chains.push([mount]);
    if (depth < 3) {
      for (const candidate of items.values()) {
        if (!candidate.mounts || !mount.accepts.some((t) => candidate.tags.includes(t))) continue;
        const sub = findMountChain(candidate, targetTags, preferredMountId, depth + 1);
        if (sub) chains.push([mount, ...sub]);
      }
    }
  }
  if (chains.length === 0) return null;
  if (preferredMountId) {
    const exact = chains.find((c) => c[c.length - 1]?.id === preferredMountId);
    if (exact) return exact;
  }
  chains.sort((a, b) => a.length - b.length);
  return chains[0] ?? null;
}

/**
 * Computes the world centre of `entityId`'s aim box for `action` (an action id listed in
 * `item.aimBoxes[*].actions`, or an aim box index) from the entity's live pose (the debug panel's
 * `Dynamic:` line for free dynamic bodies, or the station's placement pose + mount / bench rig
 * pose + live `Station:` parameters for mounted pieces and apparatus), aims there, and returns the
 * world point.
 */
export async function aimAtBox(
  page: Page,
  aim: Aim,
  entityId: string,
  action: string | number,
  options: AimBoxOptions = {},
): Promise<Vec3> {
  await actionOver(page); // a two-handed fit just made: its hands come back first
  const placement = placementOf(entityId);
  const item = itemOf(placement.item);
  const box =
    typeof action === 'number'
      ? item.aimBoxes?.[action]
      : item.aimBoxes?.find((b) => b.actions?.includes(action));
  if (!box) throw new Error(`item "${item.id}" has no aimBox for ${String(action)}`);

  const liveId = pieceFor(page, entityId);
  let debugText = await page.locator('.debug-text').innerText();
  let pose = dynamicPoseOf(debugText, liveId);
  if (!pose && options.hint) {
    await aim.at(options.hint);
    await expectDebug(page, 'Focus', liveId);
    await page.waitForTimeout(300);
    debugText = await page.locator('.debug-text').innerText();
    pose = dynamicPoseOf(debugText, liveId);
  }
  if (!pose) {
    const stationName =
      typeof placement.params.station === 'string' ? placement.params.station : null;
    const pieceName = typeof placement.params.piece === 'string' ? placement.params.piece : null;
    if (stationName && pieceName) {
      const stationId = `${placement.roomId}/${stationName}`;
      const stationItem = itemOf(placementOf(stationId).item);
      let stationPose = dynamicPoseOf(debugText, stationId);
      if (!stationPose && options.stationHint) {
        await aim.at(options.stationHint);
        await expectDebug(page, 'Focus', stationId);
        await page.waitForTimeout(300);
        debugText = await page.locator('.debug-text').innerText();
        stationPose = dynamicPoseOf(debugText, stationId);
      }
      stationPose ??= basePoseOf(stationId);
      const params = stationParamsOf(debugText);
      const model = stationItem.bench?.model;
      const benchPose = model ? BENCH_PIECE_POSES[model] : undefined;
      const drawn: PiecePose = { x: 0, y: 0, z: 0, turnZ: 0 };
      if (benchPose?.(pieceName, (id) => params[id], stationItem.visual.size, drawn)) {
        const shift = rotate(stationPose.rotation, [drawn.x, drawn.y, drawn.z], [0, 0, 0]);
        pose = {
          position: [
            stationPose.position[0] + shift[0],
            stationPose.position[1] + shift[1],
            stationPose.position[2] + shift[2],
          ],
          rotation: turned(stationPose.rotation, FRONT_AXIS, drawn.turnZ, [0, 0, 0, 1]),
        };
      } else {
        const chain = findMountChain(stationItem, item.tags, pieceName);
        if (!chain) throw new Error(`no mount chain for ${entityId} on ${stationId}`);
        let curPos: Vec3 = [...stationPose.position];
        let curRot: Quat = [...stationPose.rotation];
        chain.forEach((mount, i) => {
          const last = i === chain.length - 1;
          const slide = last
            ? (options.slide ?? mount.slide?.start ?? 0)
            : (mount.slide?.start ?? 0);
          const turnVal = last
            ? (options.turn ?? mount.turn?.start ?? 0)
            : (mount.turn?.start ?? 0);
          const hinge =
            last && options.hinge !== undefined
              ? options.hinge
              : mount.hinge
                ? (params[mount.hinge.parameter] ?? 0)
                : 0;
          const nextPos: Vec3 = [0, 0, 0];
          const nextRot: Quat = [0, 0, 0, 1];
          mountedPose(curPos, curRot, mount, slide, turnVal, nextPos, nextRot, hinge);
          if (last && mount.stands) {
            const lift = rotate(curRot, [0, item.visual.size[1] / 2, 0], [0, 0, 0]);
            nextPos[0] += lift[0];
            nextPos[1] += lift[1];
            nextPos[2] += lift[2];
          }
          curPos = nextPos;
          curRot = nextRot;
        });
        pose = { position: curPos, rotation: curRot };
      }
    } else {
      pose = basePoseOf(entityId);
    }
  }

  const shift = rotate(pose.rotation, box.center, [0, 0, 0]);
  const target: Vec3 = [
    pose.position[0] + shift[0],
    pose.position[1] + shift[1],
    pose.position[2] + shift[2],
  ];
  await aim.at(target);
  return target;
}

// ---- stations assembled by hand, from saves ---------------------------------------------------
//
// The generic specs (results, runs, measurement, history, settings, languages, progress, pause, the
// bench) start from saves of a station assembled by hand: the entity states an assembly keeps
// (each piece out of its cabinet's stock, `stock.out`, fitted where its mount says, its slide and
// turn; the station's settings, `param.*`, and its done steps, `setup.*`). No desk is needed, so
// these specs outlive the desks (N4–N6). The free-fall tower, the projectile launcher and the
// spring stand are the stations used; each set of states is the one a hand assembly saves (the unit
// tests check the same: FreeFallStation.test, StationSystem.test, HookeStation.test, Continue).

/** One entity's saved states (the save's `world.entityStates[id]`). */
export type EntityStates = Record<string, Record<string, unknown>>;

/** A piece out of its cabinet, fitted on `mount` ("<holder id>/<mount id>"). */
const fitted = (mount: string, slide = 0, turn = 0) => ({
  mount,
  slide,
  turn,
  'stock.out': true,
});

/** The free-fall tower on its floor bay in Kinematics (Phase N3-A by hand; N11: its own bay). */
export const TOWER_ID = TOWER.id;
const towerPiece = (name: string) => TOWER.piece(`tower-${name}`);
/** The ball falls on the tower's front side (its frame's +z), 0.22 m out from the rail. */
const DROP_OUT = 0.22;
export const TOWER_HAND = {
  /** Before the tower, facing it: the electromagnet, the gate and the timer in reach. */
  stand: TOWER.stand,
  column: TOWER.at(0, 1.0, 0.06),
  instructions: TOWER.board,
  /** The timer by the tower's foot: E on it reads the results. */
  timer: TOWER.at(-0.3, 0.05, 0),
  /**
   * The electromagnet at h: 0.0715 m over the ball's lowest point is its centre; aimed 12 mm above
   * that (its box is 35 mm high), so a view rising to it passes over the ball hung under it.
   */
  magnet: (h: number): Vec3 => TOWER.at(0, h + 0.0835, DROP_OUT),
  /** The light gate on the foot, `off` m beside the ball's path (along the frame's x). */
  gate: (off: number): Vec3 => TOWER.at(off, 0.072, DROP_OUT),
};
/** The tower's timer and electromagnet, as entity ids. */
export const TOWER_TIMER = towerPiece('timer');
export const TOWER_MAGNET = towerPiece('magnet');

/**
 * The free-fall tower assembled by hand: the electromagnet on its rail at h with the ball held up
 * to it, the light gate plumb on the foot (`plumb: false`: 3 cm off, D5), the timer by it; the
 * motion sensor under the head when asked. g and the timer's d as given.
 */
export function towerStates(
  options: {
    height?: number;
    gravity?: number;
    resolution?: number;
    sensor?: boolean;
    plumb?: boolean;
  } = {},
): EntityStates {
  const height = options.height ?? 1.5;
  const states: EntityStates = {
    [TOWER_ID]: {
      'param.height': height,
      'param.gravity': options.gravity ?? 9.81,
      'param.resolution': options.resolution ?? 0.01,
      'setup.magnet': true,
      'setup.ball': true,
      'setup.height': true,
      'setup.gate': true,
      'setup.gate-plumb': options.plumb !== false,
      'setup.timer': true,
      'setup.sensor': options.sensor === true,
    },
    [towerPiece('magnet')]: fitted(`${TOWER_ID}/magnet`, height),
    [towerPiece('ball')]: fitted(`${towerPiece('magnet')}/ball`),
    [towerPiece('light-gate')]: fitted(`${TOWER_ID}/gate`, options.plumb === false ? 0.03 : 0),
    // Phase N8d: both leads plugged in (`finish` 2 of its 2 finishing actions): the timer times.
    [towerPiece('timer')]: { ...fitted(`${TOWER_ID}/timer`), finish: 2 },
  };
  if (options.sensor) states[towerPiece('motion-sensor')] = fitted(`${TOWER_ID}/sensor`);
  return states;
}

/** E on the electromagnet at h: switched off, the ball drops (RUN). */
export async function switchOff(page: Page, aim: Aim, h: number) {
  await approach(page, aim, TOWER_HAND.stand.x, TOWER_HAND.stand.z);
  await use(page, aim, TOWER_HAND.magnet(h), TOWER_MAGNET, 'Switch off the electromagnet');
}

/** E on the electromagnet after a run: the ball back on it (RESET). */
export async function ballBack(page: Page, aim: Aim, h: number) {
  await approach(page, aim, TOWER_HAND.stand.x, TOWER_HAND.stand.z);
  await use(
    page,
    aim,
    TOWER_HAND.magnet(h),
    TOWER_MAGNET,
    'Put the ball back on the electromagnet',
  );
}

/** The electromagnet dragged up or down the column from h to `to` (left button): h set by hand. */
export async function dragHeight(page: Page, aim: Aim, h: number, to: number) {
  const from: Vec3 = [TOWER_HAND.stand.x, 0, TOWER_HAND.stand.z];
  await approach(page, aim, from[0], from[2]);
  await drag(
    page,
    aim,
    from,
    TOWER_HAND.magnet(h),
    TOWER_HAND.magnet(to),
    'Drag the Electromagnet',
  );
}

/**
 * The timer's range switch turned `times` (F: up to its next preset, round past the last; E reads
 * the results), aimed at its range switch knob.
 */
export async function turnTimer(page: Page, aim: Aim, key: 'e' | 'g', times: number) {
  await approach(page, aim, TOWER_HAND.stand.x, TOWER_HAND.stand.z);
  await aimAtBox(page, aim, TOWER_TIMER, 'turn-up');
  await expectDebug(page, 'Focus', TOWER_TIMER);
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await afterFrame(page);
  }
}

/**
 * The projectile launcher on its launch pad in Kinematics (Phase N3-A by hand: carried anywhere,
 * D2; N11: it fires −z down the lane). Its frame: +x along the barrel (the way it fires), +z its
 * front, the side its speed knob and tape are on, towards the east wall.
 */
export const LAUNCHER_ID = LAUNCHER.id;
const launcherPiece = (name: string) => LAUNCHER.piece(`launcher-${name}`);
/** The muzzle at rest (a point of the launcher's frame on the floor). */
const MUZZLE = { x: 0.1, y: 0.62 };
/** The cart the balls wait on (beside the lane's foot) and its middle ball. */
const CART = placed(LAUNCHER.piece('launcher-cart'));
const ballCentre = (id: string): Vec3 => {
  const b = placed(id);
  return [b.position[0], b.position[1] + b.item.visual.size[1] / 2, b.position[2]];
};
export const LAUNCHER_HAND = {
  /** Before the launcher's front, facing it: its knob, barrel and cord, the tape on its foot. */
  stand: LAUNCHER.stand,
  launcher: LAUNCHER.at(0, 0.2, 0),
  muzzle: LAUNCHER.at(MUZZLE.x, MUZZLE.y, 0),
  /** The tape hooked on its foot: E on it reads the results. */
  tape: LAUNCHER.at(0.1, 0.04, 0.26),
  /** The barrel's rear half about the pivot at θ: behind and below it, 0.18 m out. */
  barrel: (deg: number): Vec3 => {
    const a = (deg * Math.PI) / 180;
    return LAUNCHER.at(MUZZLE.x - 0.18 * Math.cos(a), MUZZLE.y - 0.18 * Math.sin(a), 0);
  },
  /** The speed knob on the near side's scale: 0.28 m for 1–15 m/s. */
  knob: (v: number): Vec3 => LAUNCHER.at(-0.2 + ((v - 1) / 14) * 0.28, 0.225, 0.185),
  /** The cart's middle ball, and where it is taken from (behind the cart, the lane's side). */
  ball: ballCentre(LAUNCHER.piece('ball-2')),
  balls: [1, 2, 3].map((n) => ballCentre(LAUNCHER.piece(`ball-${n}`))),
  atCart: new Frame(CART.position[0], CART.position[2], CART.rotationY).floor(0, -0.9),
  /** Where a held ball is loaded from: behind the launcher's front corner, clear of shelf PM. */
  atLoad: LAUNCHER.floor(-0.9, 0.9),
  /** Where the barrel is dragged from (closer in than the stand). */
  atBarrel: LAUNCHER.floor(0, 0.85),
  /** Down the lane: a point over its far end (aimed at to watch a flight). */
  downLane: LAUNCHER.at(5, 1.4, 0),
};
export const LAUNCHER_TAPE = launcherPiece('tape');

/**
 * The launcher with the tape on its foot (and the camera at its side when asked), v₀, θ, g and the
 * tape's d as given, `loaded`: a ball in it (the cart's middle one by default).
 */
export function launcherStates(
  options: {
    velocity?: number;
    angle?: number;
    gravity?: number;
    resolution?: number;
    camera?: boolean;
    loaded?: string | null;
  } = {},
): EntityStates {
  const loaded = options.loaded === undefined ? LAUNCHER.piece('ball-2') : options.loaded;
  const states: EntityStates = {
    [LAUNCHER_ID]: {
      'param.velocity': options.velocity ?? 8,
      'param.angle': options.angle ?? 45,
      'param.gravity': options.gravity ?? 9.81,
      'param.resolution': options.resolution ?? 0.01,
      'setup.tape': true,
      'setup.camera': options.camera === true,
      ...(loaded !== null && { loaded }),
    },
    [launcherPiece('tape')]: fitted(`${LAUNCHER_ID}/tape`),
  };
  if (options.camera) states[launcherPiece('camera')] = fitted(`${LAUNCHER_ID}/camera`);
  return states;
}

/** E on the launcher: the cord pulled (RUN), a ball loaded. */
export async function pullCord(page: Page, aim: Aim) {
  await approach(page, aim, LAUNCHER_HAND.stand.x, LAUNCHER_HAND.stand.z);
  await use(page, aim, LAUNCHER_HAND.launcher, LAUNCHER_ID, 'Pull the cord');
}

/**
 * A ball from the cart (`ball`, its entity id) loaded into the launcher: after a finished run it
 * starts the next one (that run is done with: RESET by hand).
 */
export async function loadBall(
  page: Page,
  aim: Aim,
  ball = LAUNCHER.piece('ball-2'),
  at = LAUNCHER_HAND.ball,
) {
  await approach(page, aim, LAUNCHER_HAND.atCart.x, LAUNCHER_HAND.atCart.z);
  await use(page, aim, at, ball, 'Grab');
  await approach(page, aim, LAUNCHER_HAND.atLoad.x, LAUNCHER_HAND.atLoad.z);
  await use(page, aim, LAUNCHER_HAND.launcher, LAUNCHER_ID, 'Load into the launcher');
}

/** The speed knob dragged from v to `to` (m/s), or the barrel from θ to `to` (°), left button. */
export async function dragLauncher(
  page: Page,
  aim: Aim,
  control: 'knob' | 'barrel',
  from: number,
  to: number,
) {
  // The barrel from closer in: a steeper view ends inside the launcher's box, where from the stand
  // a ray at the barrel at 45° only grazes its rear top edge and finds no target.
  const from2 = control === 'barrel' ? LAUNCHER_HAND.atBarrel : LAUNCHER_HAND.stand;
  const at: Vec3 = [from2.x, 0, from2.z];
  await approach(page, aim, at[0], at[2], 0.15);
  const point = control === 'knob' ? LAUNCHER_HAND.knob : LAUNCHER_HAND.barrel;
  const prompt = control === 'knob' ? 'Drag the speed knob' : 'Drag the barrel';
  await drag(page, aim, at, point(from), point(to), prompt);
}

/**
 * The tape's graduation turned `times` (F: up to its next preset, round past the last; E reads the
 * results), aimed at its graduation dial.
 */
export async function turnTape(page: Page, aim: Aim, key: 'e' | 'g', times: number) {
  await approach(page, aim, LAUNCHER_HAND.stand.x, LAUNCHER_HAND.stand.z);
  await aimAtBox(page, aim, LAUNCHER_TAPE, 'turn-up', { slide: 0 });
  await expectDebug(page, 'Focus', LAUNCHER_TAPE);
  await expect(page.locator('.hud-prompt')).toContainText('Turn the');
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await afterFrame(page);
  }
}

/**
 * Leaves the game for another save (one assembly per run): reload (leaving saves the game), put
 * `save` in the slot before Continue reads it, Continue. Ended runs stay in the run history store,
 * so earlier runs are listed after it. The page's stock is the save's from then on.
 */
export async function nextSave(page: Page, save: object) {
  await page.reload();
  const s = stockOf(page);
  s.opened.clear();
  s.out.clear();
  s.handed.clear();
  const states = (save as { world?: { entityStates?: EntityStates } }).world?.entityStates ?? {};
  for (const [id, state] of Object.entries(states)) if (state['stock.out'] === true) s.out.add(id);
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
    key: 'simlab.save.slot-1',
    value: JSON.stringify(save),
  });
  await menuContinue(page);
  await expectDebug(page, 'Phase', 'playing');
}

// ---- the spring stand (Hooke's law), on its floor bay in Dynamics since N11 phase 2a -------------

const SPRING_ID = HOOKE.id;
const springPiece = (name: string) => HOOKE.piece(`spring-${name}`);

/**
 * The entity states of the spring stand assembled by hand (Phase N3), as the game saves them: each
 * piece out of its cabinet's stock (`stock.out`) and fitted where its mount says, the station's
 * settings (`param.*`: the load the masses add up to, k from the spring's label, ζ from the vane's)
 * and its done steps. `spring`: "k20"…; `masses`: "mass-50g"…; `vane`: "vane-005"…
 */
export function springStates(options: {
  spring: string;
  masses: readonly string[];
  vane: string;
  sensor?: boolean;
  zeroed?: boolean;
  resolution?: number;
}): EntityStates {
  const out = (mount: string, slide = 0) => ({ mount, slide, turn: 0, 'stock.out': true });
  // `mass-100g-2` is the second 100 g piece: one item, `slotted-mass-100g`.
  const massKg = (name: string) =>
    items.get(`slotted-${name.replace(/-[0-9]+$/, '')}`)?.physical.massKg ?? NaN;
  const load = Math.round((0.05 + options.masses.reduce((s, m) => s + massKg(m), 0)) * 1e9) / 1e9;
  const vaneZeta: Record<string, number> = {
    '005': 0.05,
    '01': 0.1,
    '02': 0.2,
    '05': 0.5,
    '1': 1,
    '2': 2,
  };
  const states: EntityStates = {
    [SPRING_ID]: {
      'param.mass': load,
      'param.stiffness': Number(options.spring.slice(1)),
      'param.resolution': options.resolution ?? 0.001,
      'param.offset': 0,
      'param.damping': vaneZeta[options.vane.slice('vane-'.length)] ?? NaN,
      'setup.spring': true,
      'setup.rule': true,
      'setup.hanger': true,
      'setup.masses': options.masses.length > 0,
      'setup.vane': true,
      'setup.sensor': options.sensor === true,
    },
    [springPiece(options.spring)]: out(`${SPRING_ID}/spring`),
    [springPiece('rule')]: out(`${SPRING_ID}/rule`, options.zeroed === false ? 0.03 : 0),
    [springPiece('hanger')]: out(`${springPiece(options.spring)}/hook`),
    [springPiece(options.vane)]: out(`${springPiece('hanger')}/vane`),
  };
  options.masses.forEach((m, i) => {
    states[springPiece(m)] = out(`${springPiece('hanger')}/slot-${i + 1}`);
  });
  if (options.sensor) states[springPiece('motion-sensor')] = out(`${SPRING_ID}/sensor`);
  return states;
}

/** Before the spring stand, 1.1 m out from its column (the stand's frame: local +z the player's). */
export const AT_SPRING = HOOKE.stand;
/**
 * The spring stand worked by hand: aimed at its column, under everything that hangs; its shelf HK
 * beside it, walked to straight (wingHand).
 */
export const SPRING_STAND: HandStation = wingHand(HOOKE, HOOKE.at(0, 0.7, 0.04));
/** The hook, 1.9 m up and 0.32 m out from the stand's centre. */
export const SPRING_HOOK: Vec3 = HOOKE.at(0, 1.9, 0.32);
/** The spring's lower end (the hanger's top) at rest with `extension` (m): drawn down from there. */
export const springEnd = (extension: number): Vec3 => HOOKE.at(0, 1.9 - 0.2 - extension, 0.32);
/** The rule's mount on the scale board, and where the rule is read (below the hanger). */
export const RULE_AT: Vec3 = HOOKE.at(-0.115, 1.325, 0.32);
export const RULE_READ: Vec3 = HOOKE.at(-0.115, 1.05, 0.32);

/**
 * At the spring stand (assembled by hand), the hanger at rest with `m` kg on `k` N/m taken hold
 * of, drawn `y0` m down (0: let go at once, a static measurement) and let go: RUN.
 */
export async function letGoSpring(
  page: Page,
  aim: Aim,
  m: number,
  k: number,
  y0: number,
  prompt = 'Drag the',
) {
  await approach(page, aim, AT_SPRING.x, AT_SPRING.z);
  const end = springEnd((m * 9.81) / k);
  // Taken 30 mm below the top, on the hanger's stem: its top edge is where its box ends.
  const grab: Vec3 = [end[0], end[1] - 0.03, end[2]];
  await drag(
    page,
    aim,
    [AT_SPRING.x, 0, AT_SPRING.z],
    grab,
    [grab[0], grab[1] - y0, grab[2]],
    prompt,
  );
}

// ---- the results on a lab tablet (Dynamics' dock TD, N11 phase 2a) ------------------------------

/** The lab tablet's panel. */
export const tabletPanel = (page: Page) => page.locator('.lab-tablet');

/**
 * Takes tablet `tabletId` from its dock, carries it to `station`'s stand and opens it (E) looking
 * towards `toward` at eye height — 1.2 m along that way, where nothing is in reach — then connects
 * it to the station: its Graph tab and the results panel. Returns the tablet's id (the one its dock
 * handed out); `closeTablet` closes it and puts it back.
 */
export async function openTablet(
  page: Page,
  aim: Aim,
  station: HandStation,
  tabletId: string,
  toward: Vec3,
): Promise<string> {
  const id = await takeFromShelf(page, aim, tabletId);
  await approach(page, aim, station.stand.x, station.stand.z);
  const [x, , z] = await position(page);
  const d = Math.hypot(toward[0] - x, toward[2] - z);
  await aim.at([x + ((toward[0] - x) / d) * 1.2, EYE_HEIGHT, z + ((toward[2] - z) / d) * 1.2]);
  await expectDebug(page, 'Focus', '—');
  await expect(page.locator('.hud-prompt')).toContainText('Open the tablet');
  await page.keyboard.press('e');
  const panel = tabletPanel(page);
  await expect(panel).toBeVisible();
  await panel.locator(`.lab-tablet-station[data-station="${station.id}"]`).click();
  await expect(panel.getByRole('tab', { name: /^Graph$/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel.locator('.results-panel')).toBeVisible();
  return id;
}

/**
 * On the open tablet: the Runs tab lists the runs kept, the Guide tab the experiment's steps; then
 * Esc closes it, the tablet goes back on its dock and the player back to `station`'s stand.
 */
export async function closeTablet(page: Page, aim: Aim, id: string, station: HandStation) {
  const panel = tabletPanel(page);
  await panel.getByRole('tab', { name: /^Runs$/ }).click();
  await expect(panel.locator('.results-runs')).toBeVisible();
  await expect(panel.locator('li.results-run').first()).toBeVisible();
  await panel.getByRole('tab', { name: /^Guide$/ }).click();
  await expect(panel.locator('.lab-tablet-step').first()).toBeVisible();
  expect(await panel.locator('.lab-tablet-step').count()).toBeGreaterThan(3);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await putBack(page, aim, id);
  await approach(page, aim, station.stand.x, station.stand.z);
}
