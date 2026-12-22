// Test helpers for pieces kept in the Physics hall's cabinets (Phase N2; imported only by *.test.ts
// files): taken from their shelves and carried to their stations as a player does.
import type { Vec3 } from '../core/math';
import { OUT_KEY, type StockSlot } from '../gameplay/storage/stock';
import {
  PHASE_N7_BASES,
  PHASE_N7_STOCKED,
  PHASE_N7B_BASES,
  PHASE_N7B_STOCKED,
} from '../persistence/phaseN7';
import { slotTarget } from '../gameplay/storage/StockSystem';
import type { Game } from './Game';
import { lookAt, placePlayer } from './testing';

const H = 1 / 60;
/** Before a cabinet, clear of its doors' swing (m from its centre, along its front). */
const BEFORE_CABINET = 1.55;
/**
 * Before a station's own parts shelf (Phase N11: open, no doors to swing), at arm's length: the
 * shelf stands at its bench's end, where 1.55 m out may be the bench's or the apparatus' place.
 */
export const BEFORE_STATION_SHELF = 1.1;

/**
 * Walks the player along `points`, looking where they go, at a walk (0.1 m a frame): what is held
 * comes along.
 */
export function walk(game: Game, points: readonly Vec3[]): void {
  let from: Vec3 = [...game.state.player.position];
  for (const to of points) {
    const yaw = Math.atan2(from[0] - to[0], from[2] - to[2]); // facing the way (lookAt's yaw)
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      placePlayer(
        game,
        [from[0] + (to[0] - from[0]) * t, 0, from[2] + (to[2] - from[2]) * t],
        yaw,
        -0.3,
      );
      game.update(H);
    }
    from = [to[0], 0, to[2]];
  }
}

/** Where the player stands to take from the shelf holding stock piece `id` (before its cabinet). */
export function beforeShelf(game: Game, id: string, out = BEFORE_CABINET): Vec3 {
  const slot = game.stock.slotOf(id);
  if (!slot) throw new Error(`${id} is in no cabinet's stock`);
  const [x, , z] = slot.shelf.position;
  const c = Math.cos(slot.shelf.yaw);
  const s = Math.sin(slot.shelf.yaw);
  // In the cabinet's frame (its front +z): level with the slot, out in front of the doors.
  const lx = (slot.center[0] - x) * c - (slot.center[2] - z) * s;
  return [x + lx * c + out * s, 0, z - lx * s + out * c];
}

/**
 * Takes stock piece `id` from its shelf into the hands, standing before its cabinet (opened first,
 * E at what the shelf holds of its item: the first of them in stock comes), `out` m from it (a
 * station's parts shelf: BEFORE_STATION_SHELF): throws if it cannot.
 */
export function takeFromShelf(game: Game, id: string, out = BEFORE_CABINET): void {
  const slot = game.stock.slotOf(id);
  if (!slot) throw new Error(`${id} is in no cabinet's stock`);
  if (!game.stock.isStored(id)) throw new Error(`${id} is not on its shelf`);
  // Identical pieces share a slot (Phase N3: interchangeable, any serves the station it is fitted
  // on); the shelf hands out its first in stock. A test that names one takes that one: the pieces
  // before it in the slot are held aside (out of stock, never spawned) for the take, then back.
  const aside: string[] = [];
  for (const p of slot.pieces) {
    if (p.entityId === id) break;
    if (game.stock.isStored(p.entityId)) aside.push(p.entityId);
  }
  for (const other of aside) game.entityStates.set(other, OUT_KEY, true);
  try {
    take(game, slot, id, out);
  } finally {
    for (const other of aside) game.entityStates.set(other, OUT_KEY, false);
  }
}

/** Takes the first piece in stock of `slot` (it must be `id`) into the hands. */
function take(game: Game, slot: StockSlot, id: string, out: number): void {
  placePlayer(game, beforeShelf(game, id, out));
  // Aimed at it, as a player takes it: the take lifts it out of the cabinet first (`takenOut`).
  lookAt(game, slot.center);
  for (let i = 0; i < 6; i++) game.update(H);
  const cabinet = slot.shelf.cabinetId;
  // Open storage (Phase N7: the long rack, deep shelves) has no doors.
  if (slot.shelf.kind === 'cabinet' && game.entityStates.get(cabinet, 'open') !== true) {
    if (!game.interaction.perform(cabinet, 'open')) throw new Error(`${cabinet} did not open`);
  }
  // At once, as a quick player does: handed out when the doors are open (StockSystem.test).
  if (!game.interaction.perform(slotTarget(slot), 'take-piece')) {
    throw new Error(`${id} was not taken from shelf ${slot.shelf.id}`);
  }
  // The doors' swing, then the grab acted out: it is in the hand after them.
  for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
  if (game.interaction.heldId !== id) throw new Error(`${id} is not in the hand`);
}

/**
 * Every apparatus Phases N7a and N7b keep in a store standing where it stood before (on its bench,
 * out of its store, its pose saved) and the baseboards out of their stock: what the v16 and v17
 * migrations write into an older save (`phaseN7.ts`). Called after a new game, before its scene
 * loads, by a test that works such a station as it was set up before N7. `which: 'n7b'` leaves the
 * N7a bases in their stores (Ohm's law's mat, the lever, the first air track).
 */
export function basesAsBefore(game: Game, which: 'all' | 'n7b' = 'all'): void {
  const bases = which === 'all' ? { ...PHASE_N7_BASES, ...PHASE_N7B_BASES } : PHASE_N7B_BASES;
  const stocked = which === 'all' ? [...PHASE_N7_STOCKED, ...PHASE_N7B_STOCKED] : PHASE_N7B_STOCKED;
  for (const id of Object.keys(bases)) baseAsBefore(game, id);
  for (const id of stocked) game.entityStates.set(id, OUT_KEY, true);
}

/**
 * One apparatus of Phases N7a/N7b (its entity id) standing where it stood before, as
 * `basesAsBefore` sets each: for a test that needs it alone out of its store.
 */
export function baseAsBefore(game: Game, id: string): void {
  const pose = PHASE_N7B_BASES[id] ?? PHASE_N7_BASES[id];
  if (!pose) throw new Error(`${id} is no base of Phase N7`);
  game.state.world.objects[id] = { position: [...pose.position], rotation: [...pose.rotation] };
  game.entityStates.set(id, OUT_KEY, true);
}
