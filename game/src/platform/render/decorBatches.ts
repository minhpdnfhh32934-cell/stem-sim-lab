import * as THREE from 'three';
import type { ItemDefinition } from '../../gameplay/item';
import { DECOR } from '../../gameplay/props';
import type { WorldEntity } from '../../world/World';
import { GLASSWARE, SHEEN, STEAM } from './looks';
import type { Palette } from './palette';
import { castsShadow, partMaterial, type PropPart } from './props';
import { makeStill } from './stillMatrices';

/** A part drawn for each copy in place of the item's own (a control's trim: addPart). */
interface OwnPart {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly casts: boolean;
}

/**
 * How decor is drawn (N11 Tier 2, 2026-12-13; docs/phase-n11-perf.md):
 * - `instanced`: per room and item, one InstancedMesh per part (a draw per part, not per copy);
 * - `batched`: per room, one BatchedMesh per material (and shadow flag and vertex layout) holding
 *   every part in that look of an item with few copies (BATCHED_COPIES), whatever the item: a draw
 *   per material (static batching). An item with more copies keeps its InstancedMesh, one draw for
 *   all of them (in a batch each copy is a draw of its own within the one call, which costs the
 *   page more than an instanced draw: measured in the Biology hall); so does a part a batch cannot
 *   hold (see-through, a pass of its own).
 * - `small`: as `batched`, but only small items (SMALL_DECOR_M): the parts on a station's shelves,
 *   a bench's instruments, the masses; furniture, fittings and frames stay instanced (N11 wing
 *   entry, 2026-12-14). Medium: see decorMode in WorldRenderer.ts.
 * The renderer batches where High's model detail is off (detail.ts swaps each mesh's geometry),
 * so at Low and Medium.
 */
export type DecorMode = 'instanced' | 'batched' | 'small';

/**
 * The largest side (m) of an item batched in `small` mode. A shelf's parts (masses, vanes,
 * springs, sensors, 0.02–0.2 m) cover a few pixels each, so a batch drawing them in its own order,
 * not front to back, shades next to nothing twice — the overdraw that kept every batch off at
 * Medium came from the furniture (Radeon 610M, Tier 2). Dynamics from its door drew 217 of its
 * 425 draws on such parts, a draw per part of each item: 67 items of 1–6 copies (RTX 5070 laptop,
 * Medium, 2026-12-14).
 */
export const SMALL_DECOR_M = 0.5;

/** Whether `item` is small enough for `small` mode's batches (SMALL_DECOR_M). */
export function smallDecor(item: ItemDefinition): boolean {
  const [w, h, d] = item.visual.size;
  return Math.max(w, h, d) <= SMALL_DECOR_M;
}

/** One item's copies in one room of a scene (or one part's: `own`). */
interface Batch {
  readonly item: ItemDefinition;
  readonly own: OwnPart | null;
  /** A part batch's key (addPart), null for a decor item's. */
  readonly key: string | null;
  /** Its room (`roomOf` its meshes): for the room's light and sleep. */
  readonly roomId: string;
  /**
   * The two rooms whose shared wall its copies stand in (a doorway's frame: world/dormancy.ts
   * `sharedWall`), or null. Such a batch is drawn while either room is, not with its own room's
   * sleep (`sharedOf`; N11 Tier 2, 2026-12-13).
   */
  readonly shared: readonly [string, string] | null;
  /** In instance order. */
  readonly copies: WorldEntity[];
  /** Its parts as drawn (its prop's, or `own`): resolved by its first draw. */
  parts: readonly OwnPart[] | null;
  /** One per part drawn instanced, each with the copies in that order; none until drawn. */
  readonly meshes: THREE.InstancedMesh[];
  /** Its parts held by static batches (batched mode), each with its copies' instance ids. */
  readonly slots: Slot[];
}

/** One part of a batch in a static batch, with its copies' instances there in copy order. */
interface Slot {
  readonly batch: Batch;
  readonly part: OwnPart;
  readonly group: Group;
  readonly ids: number[];
}

/**
 * A static batch: the parts of one room (or one shared wall) in one material, shadow flag and
 * vertex layout, drawn by one BatchedMesh (null while it holds no copy).
 */
interface Group {
  readonly roomId: string;
  readonly shared: readonly [string, string] | null;
  readonly material: THREE.Material;
  readonly casts: boolean;
  readonly slots: Set<Slot>;
  mesh: THREE.BatchedMesh | null;
  /** Each geometry's id in `mesh`. */
  readonly geometries: Map<THREE.BufferGeometry, number>;
}

interface SceneDecor {
  /** Built whole (`build`): every room, and a copy added to any room later drawn at once. */
  built: boolean;
  /** Rooms built on their own (`buildRoom`) before the whole scene. */
  readonly rooms: Set<string>;
  readonly batches: Map<string, Batch>;
  readonly groups: Map<string, Group>;
}

/** A mesh drawn here. */
export type DecorMesh = THREE.InstancedMesh | THREE.BatchedMesh;

/** One part of a batch as drawn (`drawnParts`). */
export interface DrawnPart {
  readonly item: ItemDefinition;
  /** A viewed entity's part's key (addPart), null for a decor item's part. */
  readonly key: string | null;
  readonly roomId: string;
  /** The part's own geometry (not a static batch's copy of it). */
  readonly geometry: THREE.BufferGeometry;
  readonly mesh: DecorMesh;
  readonly casts: boolean;
  /** Its copies' matrices as drawn, in copy order. */
  readonly matrices: THREE.Matrix4[];
}

// Scratch for the copies' matrices: written on events (build, removal), never per frame.
const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const NONE = new THREE.Vector3(0, 0, 0);
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * The most copies of an item (in its room) a static batch takes; one with more is drawn instanced.
 * Most decor items stand once in a room (the Physics wing: 197 of 359 instanced meshes drew one
 * copy, 130 two to four).
 */
export const BATCHED_COPIES = 4;

/** Looks a static batch never holds: see-through, or drawn with a pass of their own (finishes.ts). */
const OWN_PASS = new Set([GLASSWARE, SHEEN, STEAM]);

/**
 * A geometry's vertex layout, which a BatchedMesh needs alike in everything it holds: its
 * attributes (name, size, kind) and whether it is indexed. Null for one it cannot hold (a draw
 * range or morphs of its own).
 */
export function layoutOf(geometry: THREE.BufferGeometry): string | null {
  const { drawRange, morphAttributes } = geometry;
  if (drawRange.start !== 0 || drawRange.count !== Infinity) return null;
  if (Object.keys(morphAttributes).length > 0 || !('position' in geometry.attributes)) return null;
  const attributes = Object.keys(geometry.attributes)
    .sort()
    .map((name) => {
      const a = geometry.getAttribute(name);
      const kind = (a as Partial<THREE.BufferAttribute>).array?.constructor.name ?? '?';
      return `${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${kind}`;
    });
  return `${attributes.join(',')}|${geometry.getIndex() ? 'i' : 'n'}`;
}

/** Whether a static batch can hold a part in `material`: one opaque look with no pass of its own. */
export function batchable(material: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(material)) return false;
  return !material.transparent && material.visible && !OWN_PASS.has(material.name);
}

/**
 * Decorative items drawn together (`DecorMode`): per room, so a room's decor can be lit,
 * darkened or left undrawn with it (world/dormancy.ts); built and freed per scene, so a
 * neighbouring scene's decor comes and goes on its own; buildable room by room (`buildRoom`), so a
 * load can spread the work over frames.
 *
 * Owns its meshes and their buffers (freed by `clear`, `dispose` and every rebuild); the
 * geometries (`partsOf`'s) and the materials (the palette's) are shared and freed by their owners
 * (a static batch copies its geometries into buffers of its own). Decor never moves, glows or
 * opens, so nothing here runs per frame: a copy hidden or taken out (an event) is drawn at no size,
 * and every mesh keeps its matrices as made (stillMatrices.ts).
 */
export class DecorBatches {
  private readonly scenes = new Map<string, SceneDecor>();
  /** Each copy's batches: a decor item's one, or a viewed entity's parts (addPart). */
  private readonly batchOf = new Map<string, Batch[]>();
  /** Each mesh's room (not in its userData: a glass part's sheen copies that). */
  private readonly rooms = new Map<DecorMesh, string>();
  /** Each mesh of a shared-wall batch: the two rooms it is drawn for. */
  private readonly walls = new Map<DecorMesh, readonly [string, string]>();
  /** Copies hidden where they stand (a ceiling fitting blown away), kept hidden through rebuilds. */
  private readonly hidden = new Set<string>();
  /** Parts drawn by their entity's view for now (`hidePart`): `entityId|key`. */
  private readonly partsHidden = new Set<string>();
  private drawing: DecorMode;

  constructor(
    /** Where the meshes are added (the renderer's scene). */
    private readonly parent: THREE.Object3D,
    private readonly palette: Palette,
    /** An item's parts: its prop's, or its primitive as the body. Shared: never freed here. */
    private readonly partsOf: (item: ItemDefinition) => readonly PropPart[],
    /** Each mesh as it is made (a scene's build, a later copy): the preset's finishes laid on. */
    private readonly adopt: (mesh: DecorMesh) => void = () => undefined,
    /** Each mesh as it is freed (a scene cleared, a batch rebuilt): finishes released. */
    private readonly release: (mesh: DecorMesh) => void = () => undefined,
    mode: DecorMode = 'instanced',
  ) {
    this.drawing = mode;
  }

  /**
   * Whether an item is drawn here: tagged decor, nothing to interact with, never moved by
   * physics, and nothing of its own to show — a label, screen, stream, open box, control model
   * or apparatus (those keep their own entity view).
   */
  static accepts(item: ItemDefinition): boolean {
    const { visual } = item;
    return (
      item.tags.includes(DECOR) &&
      item.interactions.length === 0 &&
      item.physical.body !== 'dynamic' &&
      !visual.label &&
      !visual.screen &&
      !visual.stream &&
      !visual.openBox &&
      !item.hinged &&
      !visual.model &&
      !item.launcher &&
      !item.pendulum &&
      !item.dropTower &&
      !item.springStand &&
      !item.bench
    );
  }

  /** How decor is drawn now. */
  get mode(): DecorMode {
    return this.drawing;
  }

  /** Decor drawn the other way (a preset changed): every room built so far drawn again. An event. */
  set mode(mode: DecorMode) {
    if (mode === this.drawing) return;
    this.drawing = mode;
    for (const [scene, decor] of this.scenes) {
      if (decor.built) this.build(scene);
      else for (const room of decor.rooms) this.drawRoom(decor, room);
    }
  }

  /**
   * Adds a copy to `scene` (the caller's key: its scene id). Drawn at once if its room is built
   * (in its batches: an instance more, or the batch drawn again), else by the room's build. A copy
   * already here is ignored. A copy standing in the wall between two rooms (`shared`: a doorway's
   * frame) is batched apart, to be drawn while either room is (`sharedOf`).
   */
  add(scene: string, entity: WorldEntity, shared: readonly [string, string] | null = null): void {
    if (this.batchOf.has(entity.id)) return;
    const decor = this.sceneDecor(scene);
    const key = `${shared ? shared.join('+') : entity.roomId}|${entity.item.id}`;
    let batch = decor.batches.get(key);
    if (!batch) {
      batch = newBatch(entity, null, null, shared);
      decor.batches.set(key, batch);
    }
    batch.copies.push(entity);
    this.batchOf.set(entity.id, [batch]);
    if (this.isBuilt(decor, batch)) this.drawLate(decor, batch);
  }

  /**
   * Draws one part of an entity that keeps its own view here, with every other copy of that part
   * in its room (`key` names the part: its geometry and material): a control's trim, the same on
   * every desk, button and display; a body in its shared look (the view draws it itself while it
   * looks otherwise: `hidePart`). The part follows the entity's pose; its owner hides and shows it
   * with the view (`hide`) and takes it out with it (`remove`). Never a moving entity.
   */
  addPart(scene: string, entity: WorldEntity, key: string, part: OwnPart): void {
    const mine = this.batchOf.get(entity.id) ?? [];
    if (mine.some((batch) => batch.key === key)) return;
    const decor = this.sceneDecor(scene);
    const id = `${entity.roomId}|part:${key}`;
    let batch = decor.batches.get(id);
    if (!batch) {
      batch = newBatch(entity, part, key, null);
      decor.batches.set(id, batch);
    }
    batch.copies.push(entity);
    this.batchOf.set(entity.id, [...mine, batch]);
    if (this.isBuilt(decor, batch)) this.drawLate(decor, batch);
  }

  /** Takes a copy out at once, the last copy moving into its place; false if it is not here. */
  remove(entityId: string): boolean {
    const batches = this.batchOf.get(entityId);
    if (!batches) return false;
    this.batchOf.delete(entityId);
    for (const { copies, meshes, key, slots } of batches) {
      if (key !== null) this.partsHidden.delete(`${entityId}|${key}`);
      const i = copies.findIndex((copy) => copy.id === entityId);
      if (i < 0) continue;
      const last = copies.length - 1;
      const moved = copies.pop();
      if (moved && i < last) copies[i] = moved;
      for (const mesh of meshes) {
        if (i < last) mesh.setMatrixAt(i, mesh.getMatrixAt(last, matrix));
        mesh.count = last;
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const { group, ids } of slots) {
        const id = ids[i];
        if (id === undefined) continue;
        if (group.mesh) {
          // At no size first (its matrices change: a shadow drawn with it is drawn again), then
          // freed for the next copy added; the last copy's instance takes its place in the list.
          group.mesh.setMatrixAt(id, GONE);
          group.mesh.deleteInstance(id);
        }
        const lastId = ids.pop();
        if (lastId !== undefined && i < last) ids[i] = lastId;
      }
    }
    return true;
  }

  /**
   * Hides a copy where it stands (drawn at no size) or shows it again, every part of it; false if
   * it is not here. An event (an emergency's breach and its mending, a view hidden), never per frame.
   */
  hide(entityId: string, hidden: boolean): boolean {
    if (hidden) this.hidden.add(entityId);
    else this.hidden.delete(entityId);
    const batches = this.batchOf.get(entityId);
    if (!batches) return false;
    for (const batch of batches) this.place(batch, entityId);
    return true;
  }

  /**
   * One part of a copy left out of its batch (its view draws it: a body focused, lit or outlined)
   * or drawn in it again. An event, never per frame.
   */
  hidePart(entityId: string, key: string, hidden: boolean): void {
    const id = `${entityId}|${key}`;
    if (hidden === this.partsHidden.has(id)) return;
    if (hidden) this.partsHidden.add(id);
    else this.partsHidden.delete(id);
    const batch = this.batchOf.get(entityId)?.find((b) => b.key === key);
    if (batch) this.place(batch, entityId);
  }

  /** Whether a copy is drawn in `batch`: not hidden, nor that part of it. */
  private shown(batch: Batch, entityId: string): boolean {
    if (this.hidden.has(entityId)) return false;
    return batch.key === null || !this.partsHidden.has(`${entityId}|${batch.key}`);
  }

  /** A copy's matrix in `batch` as it is to be drawn: its pose, or no size (the scratch matrix). */
  private matrixOf(batch: Batch, copy: WorldEntity): THREE.Matrix4 {
    position.fromArray(copy.pose.position);
    rotation.fromArray(copy.pose.rotation);
    return matrix.compose(position, rotation, this.shown(batch, copy.id) ? ONE : NONE);
  }

  /**
   * A plain copy of a decor entity — its batch's geometries and materials (shared: never freed by
   * the copy), at its pose — to be moved on its own (an emergency's fall); its batched copy is
   * hidden meanwhile (`hide`). Null where it is not drawn here.
   */
  copyOf(entityId: string): THREE.Group | null {
    const batch = this.batchOf.get(entityId)?.find((b) => b.key === null);
    const copy = batch?.copies.find((c) => c.id === entityId);
    if (!batch?.parts || !copy || (batch.meshes.length === 0 && batch.slots.length === 0)) {
      return null;
    }
    const group = new THREE.Group();
    group.position.fromArray(copy.pose.position);
    group.quaternion.fromArray(copy.pose.rotation);
    for (const part of batch.parts) {
      // In the look its instanced mesh draws (a preset's twin laid on it), else its own.
      const drawn = batch.meshes.find((m) => m.geometry === part.geometry);
      const mesh = new THREE.Mesh(part.geometry, drawn?.material ?? part.material);
      mesh.castShadow = part.casts;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  private place(batch: Batch, entityId: string): void {
    const i = batch.copies.findIndex((copy) => copy.id === entityId);
    const copy = batch.copies[i];
    if (!copy) return;
    this.matrixOf(batch, copy);
    for (const mesh of batch.meshes) {
      mesh.setMatrixAt(i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { group, ids } of batch.slots) {
      const id = ids[i];
      if (group.mesh && id !== undefined) group.mesh.setMatrixAt(id, matrix);
    }
  }

  /**
   * Builds `scene`'s batches, or rebuilds them (each sized to its copies): every room not built on
   * its own yet (`buildRoom`), or all of them again once the scene is built. A scene without decor
   * is built too, so a copy added to it later is drawn at once.
   */
  build(scene: string): void {
    const decor = this.sceneDecor(scene);
    for (const room of this.roomsOf(scene)) {
      if (!decor.rooms.has(room)) this.drawRoom(decor, room);
    }
    decor.built = true;
    decor.rooms.clear();
  }

  /**
   * Builds (or rebuilds) one room's batches in `scene` (its decor, and its shared walls' placed in
   * it), drawn now; a copy added to the room later is drawn at once. Work on that room alone: a
   * load may build a scene a room a frame (`roomsOf`), then `build` it to finish.
   */
  buildRoom(scene: string, roomId: string): void {
    const decor = this.sceneDecor(scene);
    if (!decor.built) decor.rooms.add(roomId);
    this.drawRoom(decor, roomId);
  }

  /** The rooms of `scene` with decor here, built or not. */
  roomsOf(scene: string): string[] {
    const rooms = new Set<string>();
    for (const batch of this.scenes.get(scene)?.batches.values() ?? []) rooms.add(batch.roomId);
    return [...rooms];
  }

  /** The room a mesh drawn here stands in. */
  roomOf(mesh: THREE.Object3D): string | undefined {
    return this.rooms.get(mesh as DecorMesh);
  }

  /**
   * The two rooms a shared-wall mesh is drawn for (while either is: dormancy.ts `wallShown`), or
   * undefined for a mesh drawn with its own room.
   */
  sharedOf(mesh: THREE.Object3D): readonly [string, string] | undefined {
    return this.walls.get(mesh as DecorMesh);
  }

  /** `scene`'s meshes as they are drawn now (allocates). */
  meshesOf(scene: string): DecorMesh[] {
    const decor = this.scenes.get(scene);
    if (!decor) return [];
    const out: DecorMesh[] = [];
    for (const batch of decor.batches.values()) out.push(...batch.meshes);
    for (const group of decor.groups.values()) if (group.mesh) out.push(group.mesh);
    return out;
  }

  /**
   * What is drawn of `scene`, part by part, whatever the mode (tests, frame breakdowns): each
   * batch's parts in order, with the part's own geometry (a static batch holds a copy of it), the
   * mesh drawing it, its shadow and its copies' matrices as drawn, in copy order. Allocates.
   */
  drawnParts(scene: string): DrawnPart[] {
    const out: DrawnPart[] = [];
    for (const batch of this.scenes.get(scene)?.batches.values() ?? []) {
      let instanced = 0;
      for (const part of batch.parts ?? []) {
        const slot = batch.slots.find((s) => s.part === part);
        const mesh = slot ? slot.group.mesh : batch.meshes[instanced++];
        if (!mesh) continue;
        const matrices = slot
          ? slot.ids.map((id) => mesh.getMatrixAt(id, new THREE.Matrix4()))
          : Array.from({ length: (mesh as THREE.InstancedMesh).count }, (_, i) =>
              mesh.getMatrixAt(i, new THREE.Matrix4()),
            );
        const { item, key, roomId } = batch;
        out.push({ item, key, roomId, geometry: part.geometry, mesh, casts: part.casts, matrices });
      }
    }
    return out;
  }

  /** Frees `scene`'s batches (meshes and buffers) and forgets its copies. */
  clear(scene: string): void {
    const decor = this.scenes.get(scene);
    if (!decor) return;
    for (const batch of decor.batches.values()) {
      this.free(batch);
      for (const copy of batch.copies) {
        this.batchOf.delete(copy.id);
        if (batch.key !== null) this.partsHidden.delete(`${copy.id}|${batch.key}`);
      }
    }
    for (const group of decor.groups.values()) this.freeGroup(group);
    this.scenes.delete(scene);
  }

  /** Frees every scene's batches. */
  dispose(): void {
    for (const scene of [...this.scenes.keys()]) this.clear(scene);
  }

  private sceneDecor(scene: string): SceneDecor {
    let decor = this.scenes.get(scene);
    if (!decor) {
      decor = { built: false, rooms: new Set(), batches: new Map(), groups: new Map() };
      this.scenes.set(scene, decor);
    }
    return decor;
  }

  private isBuilt(decor: SceneDecor, batch: Batch): boolean {
    return decor.built || decor.rooms.has(batch.roomId);
  }

  /** Draws every batch of `roomId` afresh: its instanced meshes, then its static batches. */
  private drawRoom(decor: SceneDecor, roomId: string): void {
    const groups = new Set<Group>();
    for (const batch of decor.batches.values()) {
      if (batch.roomId !== roomId) continue;
      this.free(batch);
      for (const group of this.drawBatch(decor, batch)) groups.add(group);
    }
    for (const group of groups) this.drawGroup(group);
  }

  /**
   * Its last copy (just added) drawn: an instance more in each static batch holding its parts
   * (one drawn again where it has no room left; a batch grown past BATCHED_COPIES stays there
   * until its room is built again), its instanced meshes drawn again; a batch not drawn yet, drawn.
   */
  private drawLate(decor: SceneDecor, batch: Batch): void {
    const index = batch.copies.length - 1;
    const copy = batch.copies[index];
    if (!copy || !batch.parts || batch.slots.length === 0) {
      this.free(batch);
      for (const group of this.drawBatch(decor, batch)) this.drawGroup(group);
      return;
    }
    for (const slot of batch.slots) {
      if (slot.ids.length > index) continue; // drawn with it by a group drawn again just now
      const mesh = slot.group.mesh;
      const geometryId = slot.group.geometries.get(slot.part.geometry);
      if (!mesh || geometryId === undefined || !hasRoom(mesh)) {
        this.drawGroup(slot.group);
        continue;
      }
      const id = mesh.addInstance(geometryId);
      mesh.setMatrixAt(id, this.matrixOf(batch, copy));
      slot.ids.push(id);
      mesh.computeBoundingSphere();
    }
    this.drawInstanced(batch);
  }

  /**
   * Resolves `batch`'s parts and draws them: each part a static batch can hold joins its room's
   * group (returned, for the caller to draw), the others are drawn instanced now.
   */
  private drawBatch(decor: SceneDecor, batch: Batch): Group[] {
    const { item, own } = batch;
    batch.parts ??= own
      ? [own]
      : this.partsOf(item).map((part) => ({
          geometry: part.geometry,
          material: partMaterial(part, item, this.palette),
          casts: castsShadow(part, item),
        }));
    if (batch.copies.length === 0) return [];
    const groups: Group[] = [];
    const batched = this.drawing === 'batched' || (this.drawing === 'small' && smallDecor(item));
    if (batched && batch.copies.length <= BATCHED_COPIES) {
      for (const part of batch.parts) {
        const layout = batchable(part.material) ? layoutOf(part.geometry) : null;
        if (layout === null) continue;
        const group = this.groupOf(decor, batch, part, layout);
        const slot: Slot = { batch, part, group, ids: [] };
        group.slots.add(slot);
        batch.slots.push(slot);
        groups.push(group);
      }
    }
    this.drawInstanced(batch);
    return groups;
  }

  private groupOf(decor: SceneDecor, batch: Batch, part: OwnPart, layout: string): Group {
    const room = batch.shared ? batch.shared.join('+') : batch.roomId;
    const key = `${room}|${part.material.uuid}|${part.casts ? 1 : 0}|${layout}`;
    let group = decor.groups.get(key);
    if (!group) {
      group = {
        roomId: batch.roomId,
        shared: batch.shared,
        material: part.material,
        casts: part.casts,
        slots: new Set(),
        mesh: null,
        geometries: new Map(),
      };
      decor.groups.set(key, group);
    }
    return group;
  }

  /** `batch`'s parts no static batch holds: one InstancedMesh each, a matrix per copy. */
  private drawInstanced(batch: Batch): void {
    for (const mesh of batch.meshes) this.freeMesh(mesh);
    batch.meshes.length = 0;
    const { item, copies, parts } = batch;
    if (!parts || copies.length === 0) return;
    for (const part of parts) {
      if (batch.slots.some((slot) => slot.part === part)) continue;
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, copies.length);
      // (Named for three's tools and frame breakdowns: an item's decor, or a viewed entity's part.)
      mesh.name = `${batch.key === null ? `decor:${item.id}` : `part:${batch.key}`}@${batch.roomId}`;
      copies.forEach((copy, i) => mesh.setMatrixAt(i, this.matrixOf(batch, copy)));
      mesh.computeBoundingSphere();
      mesh.castShadow = part.casts;
      mesh.receiveShadow = true;
      batch.meshes.push(mesh);
      this.show(mesh, batch.roomId, batch.shared);
    }
  }

  /**
   * A static batch drawn afresh from its parts: one BatchedMesh sized to them (each geometry
   * once, an instance per copy of each part), never culled or sorted per instance, so three does
   * no work for it a frame (its pass over the instances runs only when one is added or freed).
   */
  private drawGroup(group: Group): void {
    this.freeGroup(group);
    let instances = 0;
    let vertices = 0;
    let indices = 0;
    const geometries: THREE.BufferGeometry[] = [];
    for (const { batch, part } of group.slots) {
      instances += batch.copies.length;
      const geometry = part.geometry;
      if (geometries.includes(geometry)) continue;
      geometries.push(geometry);
      vertices += geometry.getAttribute('position').count;
      indices += geometry.getIndex()?.count ?? 0;
    }
    if (instances === 0) return;
    const mesh = new THREE.BatchedMesh(instances, vertices, indices, group.material);
    mesh.perObjectFrustumCulled = false;
    mesh.sortObjects = false;
    for (const geometry of geometries) group.geometries.set(geometry, mesh.addGeometry(geometry));
    for (const slot of group.slots) {
      const geometryId = group.geometries.get(slot.part.geometry) ?? 0;
      slot.ids.length = 0;
      for (const copy of slot.batch.copies) {
        const id = mesh.addInstance(geometryId);
        mesh.setMatrixAt(id, this.matrixOf(slot.batch, copy));
        slot.ids.push(id);
      }
    }
    mesh.computeBoundingSphere();
    mesh.castShadow = group.casts;
    mesh.receiveShadow = true;
    // (Named for three's tools and frame breakdowns.)
    mesh.name = `batch:${group.material.name || group.material.type}@${group.roomId}`;
    group.mesh = mesh;
    this.show(mesh, group.roomId, group.shared);
  }

  /** A mesh made: its matrices kept as made, its room noted, in the scene, adopted. */
  private show(mesh: DecorMesh, roomId: string, shared: readonly [string, string] | null): void {
    makeStill(mesh); // it never moves: its matrices are not recomputed each frame
    this.rooms.set(mesh, roomId);
    if (shared) this.walls.set(mesh, shared);
    this.parent.add(mesh);
    this.adopt(mesh);
  }

  /** `batch`'s instanced meshes freed and its parts taken out of their static batches. */
  private free(batch: Batch): void {
    for (const mesh of batch.meshes) this.freeMesh(mesh);
    batch.meshes.length = 0;
    for (const slot of batch.slots) {
      slot.group.slots.delete(slot);
      // A group left holding nothing frees its mesh; one still holding others is drawn again by
      // the caller (a room's build, a batch drawn again).
      if (slot.group.slots.size === 0) this.freeGroup(slot.group);
    }
    batch.slots.length = 0;
  }

  private freeGroup(group: Group): void {
    if (group.mesh) this.freeMesh(group.mesh);
    group.mesh = null;
    group.geometries.clear();
  }

  private freeMesh(mesh: DecorMesh): void {
    this.parent.remove(mesh);
    this.rooms.delete(mesh);
    this.walls.delete(mesh);
    this.release(mesh);
    mesh.dispose(); // its instance buffers, a static batch's geometry too (the renderer listens)
  }
}

/** A new batch of `entity`'s item (or of one part: `own`). */
function newBatch(
  entity: WorldEntity,
  own: OwnPart | null,
  key: string | null,
  shared: readonly [string, string] | null,
): Batch {
  return {
    item: entity.item,
    own,
    key,
    roomId: entity.roomId,
    shared,
    copies: [],
    parts: null,
    meshes: [],
    slots: [],
  };
}

/** Whether a static batch can take one instance more as it is. */
function hasRoom(mesh: THREE.BatchedMesh): boolean {
  const freed = (mesh as unknown as { _availableInstanceIds?: readonly number[] })
    ._availableInstanceIds;
  return mesh.instanceCount < mesh.maxInstanceCount || (freed?.length ?? 0) > 0;
}
