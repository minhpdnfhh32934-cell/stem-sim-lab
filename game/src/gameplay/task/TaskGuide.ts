import { Disposables, type EventBus } from '../../core/EventBus';
import type { Quat, Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/SystemRunner';
import type { GameEvents } from '../../game/GameEvents';
import type { GameState } from '../../game/GameState';
import type { EntityStates } from '../../world/EntityStates';
import { buildNavGrid, findPath, type NavGrid, nearestFree, regionAt } from '../../world/navGrid';
import type { World } from '../../world/World';
import { STAGED_KEY } from '../experiment/stationLayout';
import { AT_WORK_KEY } from '../experiment/workPositions';
import type { ItemDefinition } from '../item';
import { OUT_KEY, type StockSlot, storedPosition } from '../storage/stock';
import type { StockSystem } from '../storage/StockSystem';
import type { ActiveTask } from './TaskSystem';

/** World pose and box of the fixed placement slot the current guide step leads to. */
export interface GuideSlotTarget {
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly size: Vec3;
}

export interface TaskGuideDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  world: World;
  itemOf: (id: string) => ItemDefinition | undefined;
  /** The followed task and its step (TaskSystem). */
  active: () => ActiveTask | null;
  /**
   * The cabinets' stock and entity states: while a step takes a piece from an open cabinet (or an
   * open store with no doors), the next needed piece on its shelf is outlined instead of the store;
   * closing the cabinet falls back to outlining the cabinet.
   */
  stock?: Pick<StockSystem, 'slotOf' | 'isStored'>;
  entityStates?: Pick<EntityStates, 'get'>;
  /**
   * The item the scene's procedure's next step is done with (the cleanroom entry: the coat, the
   * faucet, the basin…), or null: with no task followed here, its objects are outlined.
   */
  procedureItem?: () => string | null;
  /**
   * The exact fixed staging/work slot (world pose + box) for a `place.*` step, written into `out`;
   * false when the current step has no slot target.
   */
  slotTarget?: (task: ActiveTask, out: GuideSlotTarget) => boolean;
  /** Currently held entity id, so a piece held in hand is not redundantly outlined over its slot. */
  held?: () => string | null;
}

/** How often (s) the way is looked for again, at most. */
const INTERVAL_S = 0.25;
/** How far (m) from an object the player may stand to use it (the stand point is within this). */
const REACH = 1.2;
/**
 * Failing that, how far (m) the player may stand to reach over a bench's depth to its far side:
 * a slot on the O-desk's inner strip, from outside the ring (2026-12-12: its way in closed).
 */
const REACH_OVER = 1.6;
/** Closer than this (m) to the stand point the player has arrived: no path is drawn. */
const ARRIVED = 0.6;
/**
 * Phase N11: a piece to take from an open shelf this near (m) to the player (a station's own parts
 * shelf at the end of the bench they stand at) is outlined only: no path is drawn to it.
 */
const NEAR_SHELF_M = 3;

/**
 * Where the guided task leads now (Phase A contract A5): the current step's objects that are in
 * the player's scene (outlined), and a walkable path on the floor from the player to the free spot
 * beside the nearest of them. The grid is built once per scene (its rooms' static items); the path
 * is looked for again only when the player has moved a cell or the step changed, at most four
 * times a second. It reads the task and the world; it changes neither.
 */
export class TaskGuide implements GameSystem {
  readonly id = 'task-guide';
  private grid: NavGrid | null = null;
  private gridRooms = '';
  private since = Infinity;
  private lastCell = -1;
  private lastStep = '';
  private readonly scratch: number[] = [];
  private readonly stand: [number, number] = [0, 0];
  private readonly openedCabinets = new Set<string>();
  private readonly seenSlots = new Set<string>();
  private readonly nextObjects: string[] = [];
  private readonly nextSlot: GuideSlotTarget = {
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    size: [0, 0, 0],
  };
  private readonly shownSlot: GuideSlotTarget = {
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    size: [0, 0, 0],
  };
  private hasSlot = false;
  private readonly isStored = (id: string) => this.deps.stock?.isStored(id) ?? false;
  private readonly subscriptions = new Disposables();
  /** x, z pairs from the player to the stand point (empty: nothing to walk to). */
  path: number[] = [];
  /** The current step's objects in the player's scene (entity ids). */
  objects: string[] = [];
  /** The exact placement slot to outline in the world when the step places a piece, or null. */
  get slot(): Readonly<GuideSlotTarget> | null {
    return this.hasSlot ? this.shownSlot : null;
  }
  /** Grows when `path`, `objects` or `slot` change. */
  version = 0;

  constructor(private readonly deps: TaskGuideDeps) {}

  init(): void {
    const again = () => {
      this.since = Infinity;
      this.lastStep = '';
    };
    for (const event of [
      'TaskStarted',
      'TaskStepCompleted',
      'TaskCompleted',
      'TaskCancelled',
      'SceneEntered',
      'SceneLoaded',
      'StockChanged',
      'ObjectGrabbed',
      'ObjectReleased',
      'ObjectSettled',
    ] as const) {
      this.subscriptions.add(this.deps.events.subscribe(event, again));
    }
    this.subscriptions.add(
      this.deps.events.subscribe('EntityStateChanged', ({ key }) => {
        if (key === 'open' || key === OUT_KEY || key === STAGED_KEY || key === AT_WORK_KEY) again();
      }),
    );
  }

  update(dt: number): void {
    this.since += dt;
    if (this.since < INTERVAL_S) return;
    this.since = 0;
    const { world, state } = this.deps;
    const active = this.deps.active();
    const here = active && world.activeRooms.some((r) => r.id === active.task.room) ? active : null;
    if (!here) {
      this.procedureObjects();
      return;
    }
    const grid = this.gridOf();
    const [px, , pz] = state.player.position;
    const cell = grid
      ? Math.floor((px - grid.minX) / grid.cell) * 100003 + Math.floor((pz - grid.minZ) / grid.cell)
      : -1;
    const step = `${here.task.id}/${here.index}`;
    if (cell === this.lastCell && step === this.lastStep) return;
    this.lastCell = cell;
    this.lastStep = step;
    const slotFound = this.deps.slotTarget?.(here, this.nextSlot) ?? false;
    const objects = this.resolveObjects(here, slotFound);
    // When placing a piece at its fixed layout slot, route directly to that exact slot.
    let target: Readonly<Vec3> | null = slotFound ? this.nextSlot.position : null;
    let targetId: string | null = null;
    if (!target) {
      let best = Infinity;
      for (const id of objects) {
        const p = this.positionOf(id);
        if (!p) continue;
        const d = Math.hypot(p[0] - px, p[2] - pz);
        if (d < best) [best, target, targetId] = [d, p, id];
      }
    }
    if (target && targetId !== null && this.besideShelf(here, targetId, target, px, pz)) {
      target = null;
    }
    const path = this.scratch;
    path.length = 0;
    // A stand point the player can walk to: in the floor's part the player is in.
    const region = grid ? regionAt(grid, px, pz) : -1;
    if (
      grid &&
      target &&
      (nearestFree(grid, target[0], target[2], REACH, this.stand, region) ||
        nearestFree(grid, target[0], target[2], REACH_OVER, this.stand, region))
    ) {
      const away = Math.hypot(this.stand[0] - px, this.stand[1] - pz);
      if (away > ARRIVED) findPath(grid, px, pz, this.stand[0], this.stand[1], path);
    }
    this.show(path, objects, slotFound ? this.nextSlot : null);
  }

  dispose(): void {
    this.subscriptions.dispose();
  }

  private isStoreOpen(slot: StockSlot): boolean {
    return (
      slot.shelf.kind !== 'cabinet' ||
      this.deps.entityStates?.get(slot.shelf.cabinetId, 'open') === true
    );
  }

  /**
   * The entities to outline for `here`: while a step takes a piece from an open cabinet (or an
   * open store with no doors), the next needed piece on its shelf replaces the store; when the
   * cabinet is shut, the cabinet itself is outlined. Reuses scratch lists (no per-frame work).
   */
  private resolveObjects(here: ActiveTask, hasSlot: boolean): readonly string[] {
    const { world, stock } = this.deps;
    const objects = this.nextObjects;
    const openedCabinets = this.openedCabinets;
    const seenSlots = this.seenSlots;
    objects.length = 0;
    openedCabinets.clear();
    seenSlots.clear();
    const isStagedStep =
      here.step.done.kind === 'state' &&
      here.step.done.key === STAGED_KEY &&
      here.step.done.value === true;
    // While placing a piece at its fixed staging slot and holding it, the glowing slot outline is
    // the sole target (no redundant outline on the piece in hand).
    const heldId = this.deps.held?.() ?? null;
    if (isStagedStep && hasSlot && heldId !== null && here.objects.includes(heldId)) {
      return objects;
    }
    const isOutStep =
      here.step.done.kind === 'state' &&
      here.step.done.key === OUT_KEY &&
      here.step.done.value === true;
    if (stock) {
      const rooms = world.activeRooms;
      for (const id of here.objects) {
        if (world.entity(id) !== undefined) continue;
        const slot = stock.slotOf(id);
        if (!slot || !stock.isStored(id)) continue;
        if (!isOutStep && !here.objects.includes(slot.shelf.cabinetId)) continue;
        if (!rooms.some((r) => r.id === slot.shelf.roomId)) continue;
        if (!this.isStoreOpen(slot)) continue;
        if (seenSlots.has(slot.key)) continue;
        seenSlots.add(slot.key);
        openedCabinets.add(slot.shelf.cabinetId);
        // The first stored piece in slot order that satisfies the step (at the shelf's front).
        const first =
          slot.pieces.find(
            (p) => stock.isStored(p.entityId) && here.objects.includes(p.entityId),
          ) ?? slot.pieces.find((p) => stock.isStored(p.entityId));
        if (first) objects.push(first.entityId);
      }
    }
    for (const id of here.objects) {
      if (world.entity(id) === undefined) continue;
      if (openedCabinets.has(id)) continue;
      if (stock) {
        const slot = stock.slotOf(id);
        if (slot && seenSlots.has(slot.key)) continue;
      }
      objects.push(id);
    }
    return objects;
  }

  /** A take step's piece stored on an open shelf within NEAR_SHELF_M of the player. */
  private besideShelf(
    here: ActiveTask,
    id: string,
    at: Readonly<Vec3>,
    px: number,
    pz: number,
  ): boolean {
    const { done } = here.step;
    if (done.kind !== 'state' || done.key !== OUT_KEY || done.value !== true) return false;
    const slot = this.deps.stock?.slotOf(id);
    if (!slot || slot.shelf.kind === 'cabinet' || !this.isStored(id)) return false;
    return Math.hypot(at[0] - px, at[2] - pz) <= NEAR_SHELF_M;
  }

  private positionOf(id: string): Readonly<Vec3> | undefined {
    const entity = this.deps.world.entity(id);
    if (entity) return entity.pose.position;
    const slot = this.deps.stock?.slotOf(id);
    if (!slot) return undefined;
    return storedPosition(slot, id, this.isStored) ?? slot.center;
  }

  /**
   * No task followed here: the procedure's next step's objects outlined (every one of its item in
   * the player's scene), no path — the procedure's own panel says where to go.
   */
  private procedureObjects(): void {
    const item = this.deps.procedureItem?.() ?? null;
    const { world } = this.deps;
    const step = `procedure/${item ?? ''}/${world.entityCount}`;
    if (step === this.lastStep) return;
    this.lastStep = step;
    this.lastCell = -1;
    const objects: string[] = [];
    if (item !== null) {
      const rooms = world.activeRooms;
      for (const entity of world.allEntities()) {
        if (entity.item.id === item && rooms.some((r) => r.id === entity.roomId)) {
          objects.push(entity.id);
        }
      }
    }
    this.show([], objects, null);
  }

  /** The current scene's grid, built again only when its rooms changed. */
  private gridOf(): NavGrid | null {
    const rooms = this.deps.world.activeRooms;
    // The lab pack adds its placements to the rooms when it loads: their count is in the key.
    const key = rooms.map((r) => `${r.id}:${r.placements.length}`).join('|');
    if (key !== this.gridRooms) {
      this.gridRooms = key;
      this.grid = rooms.length > 0 ? buildNavGrid(rooms, this.deps.itemOf) : null;
    }
    return this.grid;
  }

  private show(
    path: readonly number[],
    objects: readonly string[],
    slot: Readonly<GuideSlotTarget> | null,
  ): void {
    const sameSlot =
      (slot === null) !== this.hasSlot
        ? false
        : slot === null ||
          (slot.position.every((v, i) => Math.abs(v - (this.shownSlot.position[i] ?? 0)) < 1e-4) &&
            slot.rotation.every((v, i) => Math.abs(v - (this.shownSlot.rotation[i] ?? 0)) < 1e-4) &&
            slot.size.every((v, i) => Math.abs(v - (this.shownSlot.size[i] ?? 0)) < 1e-4));
    const same =
      sameSlot &&
      path.length === this.path.length &&
      path.every((v, i) => v === this.path[i]) &&
      objects.length === this.objects.length &&
      objects.every((id, i) => id === this.objects[i]);
    if (same) return;
    this.path = [...path];
    this.objects = [...objects];
    this.hasSlot = slot !== null;
    if (slot) {
      for (let i = 0; i < 3; i++) {
        this.shownSlot.position[i] = slot.position[i] ?? 0;
        this.shownSlot.size[i] = slot.size[i] ?? 0;
      }
      for (let i = 0; i < 4; i++) this.shownSlot.rotation[i] = slot.rotation[i] ?? 0;
    }
    this.version++;
  }
}
