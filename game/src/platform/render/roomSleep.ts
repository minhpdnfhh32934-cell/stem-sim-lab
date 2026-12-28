import * as THREE from 'three';
import {
  type Closer,
  type Passage,
  awakeRooms,
  passagesBetween,
  visibleRooms,
  wallShown,
} from '../../world/dormancy';
import type { RoomDefinition } from '../../world/definitions';
import type { OutOfWalk } from './outOfWalk';

/** A room asleep or hidden is drawn by no camera and casts no shadow: its objects stand on this layer. */
export const ASLEEP_LAYER = 29;
/**
 * The layers an object may own: all but the renderer's warm-up layers (30 warm, 31 pending), which
 * an object only borrows while a scene attached is warmed. A room put to sleep in that time keeps
 * the layers it will have (0), not the borrowed one — else, woken, it was never drawn again.
 */
const OWN_LAYERS = 0x3fffffff;
/** How often the rooms are judged again (s): a walk at 2.2 m/s moves 0.55 m between. */
const JUDGE_S = 0.25;

/** What the room sleep reads of the game and asks of the renderer. */
export interface RoomSleepDeps {
  /** Whether rooms out of sight sleep (Settings). */
  readonly on: () => boolean;
  /** Every room of the resident scenes. */
  readonly rooms: () => readonly RoomDefinition[];
  /** The door leaves that close doorways: their ids, where they stand, and optional slider `near`. */
  readonly closers: () => readonly Closer[];
  /** How far a leaf is open (0 shut). */
  readonly opening: (closerId: string) => number;
  /** The room at a floor point, of any resident scene. */
  readonly roomAt: (x: number, z: number) => string | null;
  /** The roots of what is drawn of a room now (shells, decor, entity views; not what is held). */
  readonly objectsOf: (roomId: string) => THREE.Object3D[];
  /** Everything drawn, to tell which GPU resources a room shares with what stays awake. */
  readonly scene: THREE.Object3D;
  /**
   * Compiles and draws `objects` once, a few a frame, before they are shown (the renderer's warm
   * path, as for a scene attached); resolves when they may be shown. `wanted` false: the room fell
   * asleep, was freed or is being woken anew meanwhile; nothing more is done to its objects.
   */
  readonly warm: (objects: THREE.Object3D[], wanted: () => boolean) => Promise<void>;
  /** Finishes the warm-up under way at once (a door opens on a room still waking). */
  readonly hurry: () => void;
  /** The visible rooms changed: the room lights go to them. */
  readonly changed: () => void;
  /**
   * Where a room not drawn leaves three's per-frame walk (outOfWalk.ts, N11 round 4): its roots
   * (`objectsOf`, and what is adopted into it) while asleep or hidden; back as it starts waking or
   * is shown. None: walked as ever.
   */
  readonly walk?: OutOfWalk;
}

interface Asleep {
  /** Each drawn object with its layers before it slept. */
  readonly layers: Map<THREE.Object3D, number>;
  /** Waking: its warm-up under way (its objects are shown or hidden when it resolves). */
  waking: boolean;
  /** Which waking this is: an earlier one, still under way, changes nothing (the setting switched). */
  turn: number;
}

/**
 * Rooms out of sight left undrawn (Phú, 2026-11-06; door-gated visibility, 2026-12-13; the rules:
 * world/dormancy.ts). Three undrawn states:
 * - Asleep (beyond DORMANCY): meshes on ASLEEP_LAYER, lights released, exclusive GPU geometry
 *   buffers freed. Woken within `wakeM` while its door is shut, its objects warm off-screen a few
 *   a frame before they can be seen.
 * - Hidden (awake, behind a shut door beyond `near + 0.5` m): GPU buffers and compiled programs
 *   stay resident, meshes stand on ASLEEP_LAYER (no draw, no shadow) and its lights are released;
 *   when a door leaf starts to open (or the player comes within `near + 0.5` m) it appears on the
 *   very same frame with no warm-up hitch.
 * - Drawn (awake and visible): meshes on their own layers, lights assigned.
 * Judged four times a second, or immediately on the frame a door starts opening; nothing is
 * allocated between.
 */
export class RoomSleep {
  private readonly asleep = new Map<string, Asleep>();
  /** Awake, warm rooms whose meshes stand on ASLEEP_LAYER while behind a shut door. */
  private readonly hidden = new Map<string, Map<THREE.Object3D, number>>();
  /** Each room's roots out of three's walk now (`walk`). */
  private readonly out = new Map<string, Set<THREE.Object3D>>();
  private awake = new Set<string>();
  private visible = new Set<string>();
  private passages: Passage[] = [];
  private passagesFor = '';
  private clock = 0;
  /** Set on door-open events so the next update re-judges on that very frame. */
  private dirty = false;

  constructor(private readonly deps: RoomSleepDeps) {}

  /** The rooms asleep (waking ones among them), for the debug panel. */
  get rooms(): { asleep: string[]; waking: string[] } {
    const asleep: string[] = [];
    const waking: string[] = [];
    for (const [id, room] of this.asleep) (room.waking ? waking : asleep).push(id);
    return { asleep: asleep.sort(), waking: waking.sort() };
  }

  /** Awake rooms currently hidden behind a shut door (buffers warm, meshes on ASLEEP_LAYER). */
  get hiddenRooms(): string[] {
    return [...this.hidden.keys()].sort();
  }

  isAsleep(roomId: string): boolean {
    const room = this.asleep.get(roomId);
    return room !== undefined && !room.waking;
  }

  /** Whether `roomId` is awake and warm, yet hidden behind a shut door. */
  isHidden(roomId: string): boolean {
    return this.hidden.has(roomId);
  }

  /** Whether `roomId` is drawn now (visible: neither asleep nor hidden behind a shut door). */
  isVisible(roomId: string): boolean {
    if (this.hidden.has(roomId)) return false;
    const room = this.asleep.get(roomId);
    if (room) return room.waking && this.visible.has(roomId);
    return true;
  }

  /**
   * Whether door leaf `closerId` is drawn: while either room of a doorway it closes is, as the
   * frame round it (dormancy.ts `wallShown`). A leaf that closes none is always drawn.
   */
  leafShown(closerId: string): boolean {
    const closed = this.passages.filter((p) => p.closers.includes(closerId));
    return (
      closed.length === 0 || closed.some((p) => wallShown(p.rooms, (id) => this.isVisible(id)))
    );
  }

  /** Schedules an immediate re-judge on the next update (a door leaf started to open). */
  rejudge(): void {
    this.dirty = true;
  }

  /** Judges the rooms again every JUDGE_S, or at once when a door starts opening into a hidden room. */
  update(dt: number, x: number, z: number): void {
    this.clock += dt;
    if (!this.dirty && this.clock < JUDGE_S && !this.openingIntoHidden()) return;
    this.dirty = false;
    this.clock = 0;
    this.judge(x, z);
  }

  /**
   * Judges at once (a scene loaded or attached, the setting changed, or a door opened). `hide`
   * false: the rooms behind a shut door stay drawn until the next judging (a world entry readies
   * them with what is seen: they are shown without a warm-up of their own).
   */
  judge(x: number, z: number, hide = true): void {
    this.dirty = false;
    const { deps } = this;
    const rooms = deps.rooms();
    if (!deps.on()) {
      this.wakeAll();
      return;
    }
    const ids = rooms.map((r) => r.id);
    const key = ids.join(',');
    if (key !== this.passagesFor) {
      this.passages = passagesBetween(rooms, deps.closers());
      this.passagesFor = key;
      for (const id of [...this.asleep.keys()]) if (!ids.includes(id)) this.asleep.delete(id);
      for (const id of [...this.hidden.keys()]) if (!ids.includes(id)) this.hidden.delete(id);
    }
    const player = { x, z, room: deps.roomAt(x, z) };
    const awake = awakeRooms(ids, this.passages, player, deps.opening, this.awake);
    const visible = visibleRooms(awake, this.passages, player, deps.opening);
    let changed = false;
    for (const id of ids) {
      if (this.isVisible(id) !== visible.has(id)) changed = true;
    }
    this.awake = awake;
    this.visible = visible;
    for (const id of ids) {
      const room = this.asleep.get(id);
      if (!awake.has(id)) {
        if (!room || room.waking) this.sleep(id);
        continue;
      }
      if (room) {
        if (!room.waking) this.wake(id, room);
        continue;
      }
      if (visible.has(id)) {
        if (this.hidden.has(id)) this.show(id);
      } else if (hide && !this.hidden.has(id)) {
        this.hide(id);
      }
    }
    // A visible room still waking (a door opened or the player arrived before warm-up finished):
    // shown now, a slow frame rather than an empty room.
    for (const id of visible) {
      if (this.asleep.get(id)?.waking) {
        deps.hurry();
        break;
      }
    }
    if (changed) deps.changed();
  }

  /** Whether `object` belongs to a room not drawn now (the renderer's warm-up leaves it off layer 0). */
  holds(object: THREE.Object3D): boolean {
    for (const [id, room] of this.asleep) {
      if ((!room.waking || !this.visible.has(id)) && room.layers.has(object)) return true;
    }
    for (const layers of this.hidden.values()) {
      if (layers.has(object)) return true;
    }
    return false;
  }

  /** What is added to a room asleep or hidden (an entity spawned there) stays off layer 0 with it. */
  adopt(roomId: string, root: THREE.Object3D): void {
    const room = this.asleep.get(roomId);
    if (room && (!room.waking || !this.visible.has(roomId))) {
      this.lay(root, room.layers);
      // Out of the walk with it, but for a room waking: its warm-up draws what is in the walk.
      if (!room.waking) this.leave(roomId, root);
      return;
    }
    const hidden = this.hidden.get(roomId);
    if (hidden) {
      this.lay(root, hidden);
      this.leave(roomId, root);
    }
  }

  /** Every room drawn again (the setting off), sleeping ones warmed first, hidden ones at once. */
  wakeAll(): void {
    let changed = false;
    for (const id of [...this.hidden.keys()]) {
      this.show(id);
      changed = true;
    }
    for (const [id, room] of this.asleep) {
      if (!this.visible.has(id)) {
        this.visible.add(id);
        changed = true;
      }
      if (room.waking) continue;
      this.wake(id, room);
      changed = true;
    }
    this.awake.clear();
    if (changed) this.deps.changed();
  }

  /** Forgets every room (the scene unloaded: its objects are gone). */
  forgetAll(): void {
    for (const id of [...this.out.keys()]) this.putBack(id);
    this.asleep.clear();
    this.hidden.clear();
    this.awake.clear();
    this.visible.clear();
    this.passagesFor = '';
    this.dirty = false;
  }

  /** Forgets the rooms of a scene freed (its objects are gone). */
  forget(roomIds: readonly string[]): void {
    for (const id of roomIds) {
      this.putBack(id);
      this.asleep.delete(id);
      this.hidden.delete(id);
      this.awake.delete(id); // attached again, it is judged afresh, not by its last visit
      this.visible.delete(id);
    }
    this.passagesFor = '';
  }

  /** Zero-allocation check: a door leaf between a visible room and a hidden/asleep room opened > 0. */
  private openingIntoHidden(): boolean {
    if (this.asleep.size === 0 && this.hidden.size === 0) return false;
    for (let i = 0; i < this.passages.length; i++) {
      const p = this.passages[i];
      if (!p) continue;
      const [a, b] = p.rooms;
      if (this.isVisible(a) === this.isVisible(b)) continue;
      for (let j = 0; j < p.closers.length; j++) {
        const id = p.closers[j];
        if (id !== undefined && this.deps.opening(id) > 0) return true;
      }
    }
    return false;
  }

  /** Moves an awake room's meshes to ASLEEP_LAYER without freeing its GPU buffers. */
  private hide(roomId: string): void {
    const layers = this.hidden.get(roomId) ?? new Map<THREE.Object3D, number>();
    for (const root of this.deps.objectsOf(roomId)) {
      this.lay(root, layers);
      this.leave(roomId, root);
    }
    this.hidden.set(roomId, layers);
  }

  /** Restores a hidden-but-awake room's meshes to their own layers immediately (same frame). */
  private show(roomId: string): void {
    const layers = this.hidden.get(roomId);
    if (!layers) return;
    for (const [object, mask] of layers) object.layers.mask = mask;
    this.hidden.delete(roomId);
    this.putBack(roomId); // walked again on this very frame's draw
  }

  private sleep(roomId: string): void {
    // A room put back to sleep while waking or hidden keeps its remembered layers.
    const hiddenLayers = this.hidden.get(roomId);
    if (hiddenLayers) this.hidden.delete(roomId);
    const room = this.asleep.get(roomId) ?? {
      layers: hiddenLayers ?? new Map<THREE.Object3D, number>(),
      waking: false,
      turn: 0,
    };
    room.waking = false;
    for (const root of this.deps.objectsOf(roomId)) {
      this.lay(root, room.layers);
      this.leave(roomId, root);
    }
    this.asleep.set(roomId, room);
    this.release(room.layers);
  }

  /** Moves the drawn objects under `root` to ASLEEP_LAYER, remembering their layers. */
  private lay(root: THREE.Object3D, layers: Map<THREE.Object3D, number>): void {
    root.traverse((object) => {
      if (!(object as Partial<THREE.Mesh>).material || object.layers.mask === 1 << ASLEEP_LAYER) {
        return;
      }
      if (!layers.has(object)) layers.set(object, object.layers.mask & OWN_LAYERS || 1);
      object.layers.set(ASLEEP_LAYER);
    });
  }

  private wake(roomId: string, room: Asleep): void {
    room.waking = true;
    const turn = ++room.turn;
    this.putBack(roomId); // its warm-up draws it, in the walk
    const objects = [...room.layers.keys()];
    this.deps
      .warm(objects, () => this.asleep.get(roomId) === room && room.waking && room.turn === turn)
      .catch(() => undefined) // shown unwarmed: its first draw uploads it
      .finally(() => {
        // Its scene freed meanwhile, or woken anew.
        if (this.asleep.get(roomId) !== room || room.turn !== turn) return;
        if (!room.waking) {
          // Asleep again meanwhile: the warm-up left its objects pending.
          for (const object of room.layers.keys()) object.layers.set(ASLEEP_LAYER);
          this.leaveAll(roomId);
          return;
        }
        this.asleep.delete(roomId);
        if (!this.deps.on() || this.visible.has(roomId)) {
          for (const [object, mask] of room.layers) object.layers.mask = mask;
        } else {
          // Warmed behind a shut door: keep GPU buffers resident, stay on ASLEEP_LAYER until visible.
          for (const object of room.layers.keys()) object.layers.set(ASLEEP_LAYER);
          this.hidden.set(roomId, room.layers);
          this.leaveAll(roomId);
        }
      });
  }

  /** `root` of `roomId` out of three's walk (`walk`), remembered to be put back. */
  private leave(roomId: string, root: THREE.Object3D): void {
    const walk = this.deps.walk;
    if (!walk) return;
    let roots = this.out.get(roomId);
    if (!roots) {
      roots = new Set();
      this.out.set(roomId, roots);
    }
    roots.add(root);
    walk.leave(root);
  }

  /** Every root of `roomId` (`objectsOf`) out of the walk: warmed but not drawn. */
  private leaveAll(roomId: string): void {
    for (const root of this.deps.objectsOf(roomId)) this.leave(roomId, root);
  }

  /** `roomId`'s roots walked again (shown, waking, or forgotten). */
  private putBack(roomId: string): void {
    const roots = this.out.get(roomId);
    if (!roots) return;
    this.out.delete(roomId);
    for (const root of roots) this.deps.walk?.join(root);
  }

  /**
   * Frees the GPU buffers of the objects asleep that nothing awake (drawn, waking, or hidden) uses
   * (three uploads them again at their next draw, here the warm-up's; the arrays stay in memory).
   * Textures are kept: freed, SwiftShader prepared them again only when they were first sampled
   * over the screen — the frame the room appeared, ~300 ms in the lab (the warm-up samples one
   * pixel) — and a room's are few.
   */
  private release(layers: Map<THREE.Object3D, number>): void {
    const used = new Set<object>();
    this.deps.scene.traverse((object) => {
      if (layers.has(object)) return;
      if (object.layers.mask === 1 << ASLEEP_LAYER && !this.isHiddenObject(object)) return;
      collect(object, used);
    });
    const freed = new Set<object>();
    for (const object of layers.keys()) collect(object, freed);
    for (const resource of freed) {
      if (!used.has(resource) && resource instanceof THREE.BufferGeometry) resource.dispose();
    }
  }

  private isHiddenObject(object: THREE.Object3D): boolean {
    for (const layers of this.hidden.values()) if (layers.has(object)) return true;
    return false;
  }
}

/** The geometry an object draws with. */
function collect(object: THREE.Object3D, into: Set<object>): void {
  const mesh = object as Partial<THREE.Mesh>;
  if (mesh.material && mesh.geometry) into.add(mesh.geometry);
}
