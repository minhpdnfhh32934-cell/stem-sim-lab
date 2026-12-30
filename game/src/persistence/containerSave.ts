import { Disposables, type EventBus } from '../core/EventBus';
import type { Logger } from '../core/Logger';
import { containsXZ, type Quat, type Vec3 } from '../core/math';
import type { Registry } from '../core/Registry';
import type { GameSystem } from '../core/SystemRunner';
import type { GameEvents } from '../game/GameEvents';
import type { GameState } from '../game/GameState';
import type { ItemDefinition } from '../gameplay/item';
import { OUT_KEY, SHELF_PARAM } from '../gameplay/storage/stock';
import type { ExperimentDefinition } from '../simulation/experiment';
import { totalUl, UL_PER_ML } from '../simulation/liquid';
import type { Placement, RoomDefinition } from '../world/definitions';
import type { WorldEntity } from '../world/World';

/**
 * Whether where an item was left is kept: a carried container, a carried launcher (Phase N D2:
 * set down anywhere, fired from there) or a portable apparatus (Phase N7: carried out of its store
 * to a bench) — a dynamic body each.
 */
const kept = (item: ItemDefinition): boolean =>
  item.physical.body === 'dynamic' &&
  (item.container !== undefined || item.launcher !== undefined || item.portable !== undefined);

/**
 * Whether a placement is kept in a store (its `shelf`, Phase N2) and where it is set down once out
 * is kept (owner's feedback 2026-12-04: the pieces fetched one at a time and set down by the
 * apparatus stay there across a Continue). A dynamic body, not a circuit part: a part plugged into
 * a board leaves the world and is the board's state (CircuitSystem), so a pose of it is never kept.
 */
const stocked = (item: ItemDefinition, placement: Placement): boolean =>
  item.physical.body === 'dynamic' &&
  item.circuit === undefined &&
  typeof placement.params[SHELF_PARAM] === 'string';

/** Whether where a placement's item was left is kept (`kept`, `stocked`). */
const keptAt = (item: ItemDefinition, placement: Placement): boolean =>
  kept(item) || stocked(item, placement);

export interface ContainerSaveDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  /** Rooms as content has them (scene coordinates, the lab pack's placements once added). */
  rooms: Registry<RoomDefinition>;
  items: Registry<ItemDefinition>;
  experiments: Registry<ExperimentDefinition>;
  log: Logger;
  /** The entity the player holds: its pose in mid-air is never saved. */
  held: () => string | null;
  /**
   * The rooms as the world has them (session frame): a scene's offset is its room's there less
   * its room in content. Without it, the offset is read from where the entity spawned against its
   * placement — wrong for one spawned elsewhere (a piece taken out of its stock, Phase N7).
   */
  world?: { room(roomId: string): RoomDefinition | undefined };
  /**
   * Whether a piece is fitted on a station's mount (its `mount` state): its station puts it back
   * there, so a pose of it is never kept (one would leave it in mid-air were its holder back in its
   * store). Absent: none is.
   */
  fitted?: (entityId: string) => boolean;
  /**
   * The rooms of the scene a room is in (content): a piece kept in a store may be set down in any
   * of them (a pendulum bay's piece is kept in the hall's cabinets). Absent: its own room only.
   */
  sceneRooms?: (roomId: string) => readonly string[];
  /** Whether an entity is of a closed room (content/openSubjects.ts): its saved state is kept, unread. */
  closed?: (entityId: string) => boolean;
}

/** Where a container's placement puts it, in the session frame. */
export interface ContainerHomes {
  /** Writes the placement pose of a moved container into the outs; false if it is not one. */
  home(entityId: string, position: Vec3, rotation: Quat): boolean;
}

interface Tracked {
  readonly entity: WorldEntity;
  /**
   * Session frame − scene frame for its scene (a neighbour's campus offset), fixed at spawn; null
   * for a thing taken out of the bag where its own scene is not resident (looked up when kept).
   */
  readonly offset: Vec3 | null;
  /** Its placement pose, session frame. */
  readonly position: Vec3;
  readonly rotation: Quat;
  /** Kept in a store (`stocked`): out of it, its pose is kept while it lies loose, never otherwise. */
  readonly stock: boolean;
}

/**
 * The save side of physical-lab containers (save v4): where carried glassware stands. Only items
 * with a `container` and a dynamic body are tracked, carried launchers (Phase N D2), portable
 * apparatus (Phase N7) and what is kept in a store (owner's feedback 2026-12-04: a piece fetched and
 * set down by the apparatus) — every other object still spawns at its placement, as before. A
 * stored piece's pose is kept only while it lies loose: in the hands (a save) or fitted (a save, its
 * scene going) it has none, so it is back on its shelf (`StockSystem.away`) or its station refits
 * it. A pose is kept in its own scene's
 * coordinates: written into `world.objects` when a save is captured (`capture`) and when its scene
 * goes; applied whenever it spawns (a Continue, a scene attached again). It is the first system,
 * so it hears of a spawn
 * before physics makes the body, which is then made where the saved pose is. `sanitize` checks a continued save against the content.
 */
export class ContainerSave implements GameSystem, ContainerHomes {
  readonly id = 'container-saves';
  private readonly tracked = new Map<string, Tracked>();
  private readonly subscriptions = new Disposables();

  constructor(private readonly deps: ContainerSaveDeps) {}

  init(): void {
    const { events } = this.deps;
    this.subscriptions.add(events.subscribe('EntitySpawned', ({ entity }) => this.spawned(entity)));
    this.subscriptions.add(
      events.subscribe('EntityDespawned', ({ entityId }) => {
        const tracked = this.tracked.get(entityId);
        if (!tracked) return;
        if (tracked.stock && this.deps.fitted?.(entityId)) this.forget(entityId);
        else this.keep(tracked);
        this.tracked.delete(entityId);
      }),
    );
  }

  dispose(): void {
    this.subscriptions.dispose();
    this.tracked.clear();
  }

  /**
   * Brings every tracked container's pose (the held one's excepted) into `world.objects`. A piece
   * kept in a store that is in the hands or fitted has no pose kept (an older one is forgotten): it
   * comes back on its shelf, or on its mount.
   */
  capture(): void {
    const held = this.deps.held();
    for (const tracked of this.tracked.values()) {
      const id = tracked.entity.id;
      if (tracked.stock && (id === held || this.deps.fitted?.(id))) this.forget(id);
      else if (id !== held) this.keep(tracked);
    }
  }

  home(entityId: string, position: Vec3, rotation: Quat): boolean {
    const tracked = this.tracked.get(entityId);
    if (!tracked) return false;
    for (let i = 0; i < 3; i++) position[i] = tracked.position[i] ?? 0;
    for (let i = 0; i < 4; i++) rotation[i] = tracked.rotation[i] ?? 0;
    return true;
  }

  /**
   * Checks a continued save's containers against the content, before its scene spawns: a pose of
   * no carried container, outside its room (a piece kept in a store: outside every room of its
   * scene — knocked out of the world, fallen through a floor) or not a rotation, goes (it spawns at
   * its placement; a piece out of its store is back on its shelf, `StockSystem.away`);
   * contents of no container, of a material its experiment does not list, over its mark (else its
   * brim), or a measured pipette neither empty nor full go (its station fills it again from its
   * placement). One warning each. Returns the warnings' count.
   */
  sanitize(): number {
    const { state, log } = this.deps;
    let problems = 0;
    const drop = (map: Record<string, unknown>, id: string, why: string) => {
      Reflect.deleteProperty(map, id);
      log.warn(`Saved container "${id}" ${why}: it starts from its placement`);
      problems++;
    };
    for (const [id, pose] of Object.entries(state.world.objects)) {
      if (this.deps.closed?.(id)) continue;
      const found = this.placementOf(id);
      const item = found && this.deps.items.tryGet(found.placement.item);
      const [x, y, z] = pose.position;
      const length = Math.hypot(...pose.rotation);
      if (!found || !item || !keptAt(item, found.placement)) {
        drop(state.world.objects, id, 'is not a carried container');
      } else if (
        stocked(item, found.placement) &&
        state.world.entityStates[id]?.[OUT_KEY] !== true
      ) {
        drop(state.world.objects, id, 'is in its store');
      } else if (!this.inRooms(found.room, stocked(item, found.placement), x, y, z)) {
        drop(state.world.objects, id, 'stands outside its room');
      } else if (!(Math.abs(length - 1) < 1e-3)) {
        drop(state.world.objects, id, 'has no valid rotation');
      }
    }
    for (const [id, saved] of Object.entries(state.world.containers)) {
      if (this.deps.closed?.(id)) continue;
      const found = this.placementOf(id);
      const container = found && this.deps.items.tryGet(found.placement.item)?.container;
      const materials = found && this.materialsOf(found.room, found.placement);
      const unknown = Object.keys(saved.contents).find((m) => !materials?.includes(m));
      if (!found || !container || !materials) {
        drop(state.world.containers, id, 'is not a container of a station');
      } else if (unknown !== undefined) {
        drop(state.world.containers, id, `holds "${unknown}", not a material of its experiment`);
      } else if (
        totalUl(saved.contents) >
        (container.measured?.volumeMl ?? container.fillLimitMl ?? container.capacityMl) * UL_PER_ML
      ) {
        drop(state.world.containers, id, 'holds more than its mark or brim');
      } else if (
        container.measured &&
        totalUl(saved.contents) !== 0 &&
        totalUl(saved.contents) !== Math.round(container.measured.volumeMl * UL_PER_ML)
      ) {
        drop(state.world.containers, id, 'is a measured pipette neither empty nor full');
      }
    }
    return problems;
  }

  /** Whether a point is in a room (`scene`: in any room of its scene), floor to ceiling. */
  private inRooms(room: RoomDefinition, scene: boolean, x: number, y: number, z: number): boolean {
    const ids = scene ? (this.deps.sceneRooms?.(room.id) ?? [room.id]) : [room.id];
    for (const id of ids) {
      const bounds = (id === room.id ? room : this.deps.rooms.tryGet(id))?.bounds;
      if (bounds && containsXZ(bounds, x, z) && y >= bounds.min[1] && y <= bounds.max[1]) {
        return true;
      }
    }
    return false;
  }

  private spawned(entity: WorldEntity): void {
    const found = this.placementOf(entity.id);
    // Made at runtime, not from a placement: nothing to restore.
    if (!found || !keptAt(entity.item, found.placement)) return;
    const { position: at, rotation } = entity.pose;
    const [px, py, pz] = found.placement.position;
    const offset: Vec3 | null = this.deps.world
      ? this.offsetOf(found.room)
      : [at[0] - px, at[1] - (py + entity.item.visual.size[1] / 2), at[2] - pz];
    const stock = stocked(entity.item, found.placement);
    this.tracked.set(entity.id, {
      entity,
      offset,
      position: [...at],
      rotation: [...rotation],
      stock,
    });
    const saved = this.deps.state.world.objects[entity.id];
    if (!saved || !offset) return;
    for (let i = 0; i < 3; i++) at[i] = (saved.position[i] ?? 0) + (offset[i] ?? 0);
    for (let i = 0; i < 4; i++) rotation[i] = saved.rotation[i] ?? 0;
  }

  /** Session frame − scene frame of a room's scene now, or null: it is not resident. */
  private offsetOf(room: RoomDefinition): Vec3 | null {
    const session = this.deps.world?.room(room.id);
    if (!session) return null;
    const [a, b] = [session.bounds.min, room.bounds.min];
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  /**
   * Its pose now, in its scene's coordinates, into `world.objects`; none for a thing lying where
   * its own scene is not resident: it has no place there, so it goes home (its shelf, its placement).
   */
  private keep({ entity, offset: fixed }: Tracked): void {
    const home = this.deps.rooms.tryGet(entity.roomId);
    const offset = fixed ?? (home ? this.offsetOf(home) : null);
    if (!offset) {
      this.forget(entity.id);
      return;
    }
    const [x, y, z] = entity.pose.position;
    const [qx, qy, qz, qw] = entity.pose.rotation;
    this.deps.state.world.objects[entity.id] = {
      position: [x - offset[0], y - offset[1], z - offset[2]],
      rotation: [qx, qy, qz, qw],
    };
  }

  private forget(entityId: string): void {
    Reflect.deleteProperty(this.deps.state.world.objects, entityId);
  }

  private placementOf(entityId: string): { room: RoomDefinition; placement: Placement } | null {
    const cut = entityId.lastIndexOf('/');
    const room = this.deps.rooms.tryGet(entityId.slice(0, cut));
    // Cut once, not once per placement compared: this runs for every entity spawned (the Physics
    // wing: ~63 k comparisons a load, each one a new string before; perf audit 2026-12-15).
    const placementId = entityId.slice(cut + 1);
    const placement = room?.placements.find((p) => p.id === placementId);
    return room && placement ? { room, placement } : null;
  }

  /** The materials of the experiment a container's placement belongs to (its station's), or null. */
  private materialsOf(room: RoomDefinition, placement: Placement): string[] | null {
    const station = placement.params.station;
    const apparatus =
      typeof station === 'string' ? room.placements.find((p) => p.id === station) : placement;
    const experimentId = apparatus?.params.experimentId;
    const experiment =
      typeof experimentId === 'string' ? this.deps.experiments.tryGet(experimentId) : undefined;
    return experiment?.workspace?.materials.map((m) => m.id) ?? null;
  }
}
