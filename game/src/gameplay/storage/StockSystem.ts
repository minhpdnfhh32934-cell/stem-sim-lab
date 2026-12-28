import { Disposables, type EventBus } from '../../core/EventBus';
import type { Texts } from '../../core/i18n';
import type { Logger } from '../../core/Logger';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { Vec3 } from '../../core/math';
import type { GameState } from '../../game/GameState';
import type { RoomDefinition } from '../../world/definitions';
import type { EntityStates } from '../../world/EntityStates';
import type { World, WorldEntity } from '../../world/World';
import type { HingeState } from '../door/HingeSystem';
import { BURNING_KEY } from '../fire/FireSystem';
import type { Interactable, InteractionAction } from '../interaction/InteractionSystem';
import type { ItemDefinition } from '../item';
import {
  buildStock,
  OUT_KEY,
  type StockIndex,
  type StockPiece,
  type StockSlot,
  takenOut,
} from './stock';

/** What the stock needs from the player's hands (the interaction system). */
export interface StockHands {
  readonly heldEntity: WorldEntity | null;
  grab(entity: WorldEntity): boolean;
  place(): WorldEntity | null;
}

export interface StockSystemDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  entityStates: EntityStates;
  hands: StockHands;
  interaction: { register(target: Interactable): () => void };
  itemOf: (id: string) => ItemDefinition | undefined;
  /** The world scene a room belongs to (content: a room is in one scene). */
  sceneOf: (roomId: string) => string | undefined;
  /**
   * Whether something else keeps a piece's place while it is out (a station's mount it is fitted
   * on): it spawns when its scene loads, and the station puts it back there. Absent: nothing does.
   */
  placed?: (entityId: string) => boolean;
  /**
   * Whether a piece out of the world is somewhere else than on its shelf (in the bag, plugged into
   * a board): `restore` leaves it there. Absent: nowhere.
   */
  elsewhere?: (entityId: string) => boolean;
  /**
   * How far a cabinet's doors have swung open (the hinge system): a piece is handed out only once
   * they are all the way open (`take`). Absent: the `open` state alone.
   */
  doors?: Pick<HingeState, 'fraction'>;
  /** How far (m) the player may go from a shelf before a take waiting for its doors is dropped. */
  reach?: number;
  /**
   * Why the held piece may not go back into its stock now, or null (Phase N7, the stations: an
   * apparatus with pieces still fitted on it). Absent: always.
   */
  keeps?: (entityId: string) => string | null;
  texts: Texts;
  log: Logger;
}

/** The interactable id of a slot: what a shelf holds of one item, aimed at together. */
export const slotTarget = (slot: StockSlot) => `stock:${slot.key}`;

/** A scene's stock as built from its rooms, and what it was built from. */
interface Built {
  readonly rooms: readonly RoomDefinition[];
  readonly counts: readonly number[];
  readonly index: StockIndex;
}

/**
 * The cabinets' stock (Phase N2, docs/phase-n2-design.md §2.2): which pieces are on their shelves
 * and which are out. A piece in stock is no entity — it costs no body and no view; the renderer
 * draws a shelf's stock together (`slotsIn`, `stored`). Taking one (E at what a shelf holds, the
 * cabinet open, empty hands) spawns its placement's entity there and puts it in the hands; putting
 * one back (holding a piece aimed at its shelf) despawns it into the stock. The interaction system
 * decides what is held and physics moves it: this only spawns, despawns and asks to grab.
 *
 * What is out is world state: the piece's entity state `stock.out` (saved as every entity state
 * is). A piece left out spawns at its placement when its scene loads (a container where it was
 * saved, a fitted piece then put back on its mount by its station); one with no saved place is
 * back on its shelf. Counted, never required (D8).
 */
export class StockSystem implements GameSystem {
  readonly id = 'stock';
  private readonly subscriptions = new Disposables();
  private readonly built = new Map<string, Built>();
  /** The slots' interactables registered, by scene: their removals. */
  private readonly registered = new Map<string, (() => void)[]>();
  private warned = new Set<string>();
  /** A take asked for while its cabinet's doors still swung open: handed out once they are open. */
  private waiting: StockSlot | null = null;

  constructor(private readonly deps: StockSystemDeps) {}

  init(): void {
    const { events } = this.deps;
    const s = this.subscriptions;
    s.add(
      events.subscribe('SceneLoaded', ({ sceneId, kind }) => {
        if (kind === 'world') this.register(sceneId);
      }),
    );
    s.add(events.subscribe('SceneAttached', ({ sceneId }) => this.register(sceneId)));
    s.add(events.subscribe('SceneDetached', ({ sceneId }) => this.unregister(sceneId)));
    s.add(events.subscribe('SceneUnloaded', ({ sceneId }) => this.unregister(sceneId)));
  }

  /** Hands out a take that waited for its cabinet's doors, once they are open (or drops it). */
  update(): void {
    const slot = this.waiting;
    if (!slot) return;
    const { hands, entityStates, state, reach } = this.deps;
    const [px, , pz] = state.player.position;
    const [sx, , sz] = slot.center;
    if (
      (slot.shelf.kind === 'cabinet' && entityStates.get(slot.shelf.cabinetId, 'open') !== true) ||
      hands.heldEntity !== null ||
      this.stored(slot) === 0 ||
      (reach !== undefined && (px - sx) ** 2 + (pz - sz) ** 2 > reach * reach)
    ) {
      this.waiting = null; // shut again, hands full, none left, or walked off
      return;
    }
    if (this.opening(slot.shelf.cabinetId)) return;
    this.waiting = null;
    this.take(slot);
  }

  dispose(): void {
    this.waiting = null;
    this.subscriptions.dispose();
    for (const id of [...this.registered.keys()]) this.unregister(id);
    this.built.clear();
  }

  /** A scene's stock, built from its rooms in the world (again when they changed). */
  index(sceneId: string): StockIndex {
    const rooms = this.deps.world.roomsOf(sceneId);
    const cached = this.built.get(sceneId);
    if (
      cached?.rooms === rooms &&
      cached.counts.every((n, i) => rooms[i]?.placements.length === n)
    ) {
      return cached.index;
    }
    const index = buildStock(rooms, this.deps.itemOf);
    for (const problem of index.problems) {
      if (this.warned.has(problem)) continue;
      this.warned.add(problem);
      this.deps.log.warn(`Stock: ${problem}`);
    }
    this.built.set(sceneId, { rooms, counts: rooms.map((r) => r.placements.length), index });
    return index;
  }

  /** The slots of a scene's stock (each item of each shelf). */
  slotsIn(sceneId: string): readonly StockSlot[] {
    return this.index(sceneId).slots;
  }

  /** A piece's slot, if the entity is one of a resident scene's stock pieces. */
  slotOf(entityId: string): StockSlot | undefined {
    const scene = this.sceneOfEntity(entityId);
    return scene === undefined ? undefined : this.index(scene).slotOf.get(entityId);
  }

  /** Whether a piece is in its shelf's stock now (false for anything that is not a piece). */
  isStored(entityId: string): boolean {
    return this.slotOf(entityId) !== undefined && !this.isOut(entityId);
  }

  /** How many of a slot's pieces are in stock. */
  stored(slot: StockSlot): number {
    let n = 0;
    for (const piece of slot.pieces) if (!this.isOut(piece.entityId)) n++;
    return n;
  }

  /**
   * Another player's circuit took pieces or gave them back, with no take here: what shows these
   * shelves (drawn copies, wall screen, task guide) counts them again.
   */
  recount(): void {
    for (const { index } of this.built.values()) {
      for (const slot of index.slots) {
        const pieceId = slot.pieces[0]?.entityId;
        if (!slot.item.circuit || pieceId === undefined) continue;
        const stored = this.isStored(pieceId);
        this.deps.events.publish('StockChanged', { slot: slot.key, pieceId, stored });
      }
    }
  }

  /**
   * The stock slot behind a `stock:<key>` interactable target while it has a piece in stock and is
   * reachable (open shelf, or its cabinet is open), or undefined.
   */
  inspectableSlot(targetId: string): StockSlot | undefined {
    if (!targetId.startsWith('stock:')) return undefined;
    const key = targetId.slice(6);
    for (const built of this.built.values()) {
      for (const slot of built.index.slots) {
        if (slot.key !== key) continue;
        if (this.stored(slot) === 0) return undefined;
        if (
          slot.shelf.kind === 'cabinet' &&
          this.deps.entityStates.get(slot.shelf.cabinetId, 'open') !== true
        ) {
          return undefined;
        }
        return slot;
      }
    }
    return undefined;
  }

  /**
   * Whether a placement's entity is kept out of the world as its scene spawns (SceneManager's
   * `away`): a piece in stock is. A piece left out spawns, unless it has no saved place to spawn
   * at (containers keep theirs; a fitted piece its mount, `placed`): then it is back on its shelf.
   */
  away(entityId: string): boolean {
    if (this.slotOf(entityId) === undefined) return false;
    if (!this.isOut(entityId)) return true;
    if (this.deps.world.entity(entityId) || this.deps.state.world.objects[entityId]) return false;
    if (this.deps.placed?.(entityId)) return false;
    this.shelve(entityId);
    return true;
  }

  /**
   * Where `slot`'s next piece in stock is taken from (the front-most of the stock, lifted clear of
   * its shelf: `takenOut`), or null when none is in stock.
   */
  takeAt(slot: StockSlot): Vec3 | null {
    const at = slot.positions[slot.positions.length - this.stored(slot)];
    return at && this.stored(slot) > 0 ? takenOut(slot, at) : null;
  }

  /**
   * Takes a slot's first piece in stock out of it for another hand than the player's (the
   * teacher's demonstration): spawned where `takeAt` says, in no hands. Null if none is in stock.
   */
  release(slot: StockSlot): WorldEntity | null {
    const piece = slot.pieces.find((p) => !this.isOut(p.entityId));
    const at = this.takeAt(slot);
    if (!piece || !at || this.deps.world.entity(piece.entityId)) return null;
    const entity = this.spawnOut(slot, piece, at);
    this.deps.events.publish('StockChanged', { slot: slot.key, pieceId: entity.id, stored: false });
    return entity;
  }

  /**
   * A piece goes back into its stock, wherever it is in the world now; false if it is no piece of a
   * stock, or is `elsewhere` (never in two places at once).
   */
  restore(entityId: string): boolean {
    const { world, events, state } = this.deps;
    const slot = this.slotOf(entityId);
    if (!slot || this.deps.elsewhere?.(entityId)) return false;
    // A scene unloaded meanwhile took the entity with it: the piece is back in its stock all the same.
    if (world.entity(entityId)) world.despawn(entityId);
    this.shelve(entityId);
    Reflect.deleteProperty(state.world.objects, entityId);
    events.publish('StockChanged', { slot: slot.key, pieceId: entityId, stored: true });
    return true;
  }

  /** Marks a piece as on its shelf; a fire on it is out, or it would burn again when next taken. */
  private shelve(entityId: string): void {
    const { entityStates } = this.deps;
    entityStates.set(entityId, OUT_KEY, false);
    if (entityStates.get(entityId, BURNING_KEY)) entityStates.set(entityId, BURNING_KEY, 0);
  }

  private spawnOut(slot: StockSlot, piece: StockPiece, at: Readonly<Vec3>): WorldEntity {
    const { world, entityStates } = this.deps;
    const entity: WorldEntity = {
      id: piece.entityId,
      roomId: piece.roomId,
      item: piece.item,
      // Lifted out of the cabinet from where it stood (the front-most of the stock), square to the
      // cabinet: the hold sweeps it from there, clear of its shelf (`takenOut`).
      pose: { position: [...at], rotation: [...slot.rotation] },
      params: piece.placement.params,
      vi: piece.placement.vi,
    };
    entityStates.set(entity.id, OUT_KEY, true);
    // In stock it stood nowhere: never at a place kept from an earlier time out (ContainerSave).
    Reflect.deleteProperty(this.deps.state.world.objects, entity.id);
    world.spawn(entity);
    return entity;
  }

  /** Takes a slot's first piece in stock into the hands; false if it could not. */
  take(slot: StockSlot): boolean {
    const { world, hands, entityStates, events, texts } = this.deps;
    const piece = slot.pieces.find((p) => !this.isOut(p.entityId));
    const at = this.takeAt(slot);
    if (hands.heldEntity || !piece || !at || world.entity(piece.entityId)) return false;
    const entity = this.spawnOut(slot, piece, at);
    if (!hands.grab(entity)) {
      world.despawn(entity.id);
      entityStates.set(entity.id, OUT_KEY, false);
      events.publish('ActionBlocked', {
        entityId: slotTarget(slot),
        actionId: 'take-piece',
        reason: texts.ui('stock.cannotCarry', 'It cannot be carried.'),
      });
      return false;
    }
    events.publish('StockChanged', { slot: slot.key, pieceId: entity.id, stored: false });
    return true;
  }

  /** Puts the held piece back into its shelf's stock; false if it is not one of that shelf's. */
  putBack(shelfId: string): boolean {
    const { world, hands, events, state } = this.deps;
    const held = hands.heldEntity;
    const slot = held ? this.slotOf(held.id) : undefined;
    if (!held || slot?.shelf.id !== shelfId) return false;
    hands.place();
    world.despawn(held.id);
    this.shelve(held.id);
    // In stock it stands nowhere: no saved place to come back to.
    Reflect.deleteProperty(state.world.objects, held.id);
    events.publish('StockChanged', { slot: slot.key, pieceId: held.id, stored: true });
    return true;
  }

  /**
   * Whether a cabinet's doors are still swinging open (or held part-way by the player in their
   * way). A piece handed out then is in the hands while a door still sweeps through where they hold
   * it: swept out of them (a low hold point, looking down at a shelf, lies in the doors' sweep) and
   * left behind the door when the player walks on. So a take waits for them (`update`).
   */
  private opening(cabinetId: string): boolean {
    const { doors, world } = this.deps;
    return doors !== undefined && world.entity(cabinetId)?.item.hinged !== undefined
      ? doors.fraction(cabinetId) < 1
      : false;
  }

  /**
   * Out of its stock: marked so, or seen somewhere else all the same (in the room after another
   * player took it off a board; in the bag of a save an old station reset had counted wrong). A
   * piece handed out twice would be in two places.
   */
  private isOut(entityId: string): boolean {
    const { entityStates, world, elsewhere } = this.deps;
    return (
      entityStates.get(entityId, OUT_KEY) === true ||
      world.entity(entityId) !== undefined ||
      elsewhere?.(entityId) === true
    );
  }

  private sceneOfEntity(entityId: string): string | undefined {
    const slash = entityId.indexOf('/');
    return slash > 0 ? this.deps.sceneOf(entityId.slice(0, slash)) : undefined;
  }

  /** Registers the scene's slots as interactables (aimed at to take one, or to put one back). */
  private register(sceneId: string): void {
    this.unregister(sceneId);
    const removals = this.index(sceneId).slots.map((slot) =>
      this.deps.interaction.register(this.interactable(slot)),
    );
    this.registered.set(sceneId, removals);
  }

  private unregister(sceneId: string): void {
    for (const remove of this.registered.get(sceneId) ?? []) remove();
    this.registered.delete(sceneId);
  }

  private interactable(slot: StockSlot): Interactable {
    const { texts, hands, entityStates } = this.deps;
    const shelf = slot.shelf;
    // Open storage (Phase N7: a rack, deep shelves) has no doors to open.
    const closed = () =>
      shelf.kind !== 'cabinet' || entityStates.get(shelf.cabinetId, 'open') === true
        ? null
        : texts.ui('stock.openFirst', 'Open the cabinet first.');
    const take: InteractionAction = {
      id: 'take-piece',
      get label() {
        return texts.ui('stock.take', 'Take one');
      },
      isAvailable: () => hands.heldEntity === null && this.stored(slot) > 0,
      blocked: closed,
      perform: () => {
        // Pressed while the doors still swing open: handed out as soon as they are (`update`).
        if (this.opening(shelf.cabinetId)) this.waiting = slot;
        else this.take(slot);
      },
    };
    const back: InteractionAction = {
      id: 'return-piece',
      withHeld: true,
      get label() {
        return texts.ui('stock.putBack', 'Put it back on shelf {shelf}', { shelf: shelf.id });
      },
      isAvailable: () => {
        const held = hands.heldEntity;
        return held !== null && this.slotOf(held.id)?.shelf.id === shelf.id;
      },
      blocked: () => {
        const held = hands.heldEntity;
        return closed() ?? (held ? (this.deps.keeps?.(held.id) ?? null) : null);
      },
      perform: () => {
        this.putBack(shelf.id);
      },
    };
    const stored = () => this.stored(slot);
    return {
      id: slotTarget(slot),
      get displayName() {
        return texts.ui('stock.slot', '{shelf} · {item} ×{count}', {
          shelf: shelf.id,
          item: texts.of(slot.item, 'displayName'),
          count: stored(),
        });
      },
      center: slot.center,
      halfExtents: slot.halfExtents,
      rotation: slot.rotation,
      actions: [take, back],
    };
  }
}
