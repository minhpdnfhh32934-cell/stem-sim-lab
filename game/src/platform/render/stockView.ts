import * as THREE from 'three';
import type { Game } from '../../game/Game';
import type { ItemDefinition } from '../../gameplay/item';
import { type StockSlot, storedPosition } from '../../gameplay/storage/stock';
import type { WorldEntity } from '../../world/World';
import type { DecorBatches } from './decorBatches';
import type { PropPart } from './props';

/** What is drawn of a slot: its scene, and how many of its places (the last ones). */
interface Drawn {
  readonly scene: string;
  count: number;
}

/** An invisible anchor mesh standing at an outlined stock piece's shelf place. */
interface OutlineAnchor {
  readonly scene: string;
  readonly slot: StockSlot;
  readonly mesh: THREE.Mesh;
}

/**
 * The cabinets' stock drawn (Phase N2, docs/phase-n2-design.md §2.2): each shelf's pieces in stock
 * as copies in the decor batches — per room and item, one instanced mesh per part of the item, so a
 * hundred stored pieces cost a few draws, lit and left asleep with their room like decor. Only the
 * stock is read (`game.stock`): a scene's copies are added when its decor is built, a slot's
 * changed on `StockChanged` (the front place empties first), and forgotten with the scene's decor.
 * When the task guide outlines a stored piece inside an open store, an invisible anchor mesh sharing
 * its visible body geometry is placed at its shelf pose so `Outlines` draws on it with the same
 * style as any world entity. Nothing per frame.
 */
export class StockView {
  private readonly drawn = new Map<string, Drawn>();
  /** Items drawn stowed (Phase N7: a mat rolled), as the box they take there; made once each. */
  private readonly stowed = new Map<ItemDefinition, ItemDefinition>();
  /** Parent for invisible outline anchor meshes (WorldRenderer adds this to the scene). */
  readonly anchors = new THREE.Group();
  private readonly anchorMaterial = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  private readonly outlineAnchors = new Map<string, OutlineAnchor>();
  private readonly isStored = (id: string) => this.game.stock.isStored(id);

  constructor(
    private readonly decor: DecorBatches,
    private readonly game: Game,
    /** A room's world scene. */
    private readonly sceneOf: (roomId: string) => string | undefined,
    /** An item's parts (same as DecorBatches): used to outline a stored piece on its shelf. */
    private readonly partsOf?: (item: ItemDefinition) => readonly PropPart[],
  ) {
    this.anchors.name = 'stock-outlines';
  }

  /** Adds a scene's stock to its decor (before the scene's batches are built). */
  fill(sceneId: string): void {
    for (const slot of this.game.stock.slotsIn(sceneId)) this.sync(sceneId, slot);
  }

  /** A slot's count changed: its copies and any active outline anchors follow. */
  changed(slotKey: string): void {
    const roomId = slotKey.slice(0, slotKey.indexOf('/'));
    const scene = this.sceneOf(roomId);
    if (scene === undefined || !this.game.scenes.residentIds.includes(scene)) return;
    const slot = this.game.stock.slotsIn(scene).find((s) => s.key === slotKey);
    if (!slot) return;
    this.sync(scene, slot);
    for (const [id, entry] of this.outlineAnchors) {
      if (entry.slot.key !== slotKey) continue;
      const at = storedPosition(slot, id, this.isStored);
      if (!at) {
        entry.mesh.removeFromParent();
        this.outlineAnchors.delete(id);
      } else {
        entry.mesh.position.fromArray(at);
        entry.mesh.quaternion.fromArray(slot.rotation);
        entry.mesh.updateMatrixWorld();
      }
    }
  }

  /**
   * An invisible anchor mesh at the shelf pose of stored piece `entityId`, sharing its visible
   * body geometry so `Outlines` can attach its mask, shells and marker directly to it. Null if
   * `entityId` is not stored in stock or `partsOf` was not supplied.
   */
  outlineMesh(entityId: string): THREE.Mesh | null {
    if (!this.partsOf) return null;
    const slot = this.game.stock.slotOf(entityId);
    if (!slot) return null;
    const at = storedPosition(slot, entityId, this.isStored);
    if (!at) return null;
    const kept = this.outlineAnchors.get(entityId);
    if (kept) {
      kept.mesh.position.fromArray(at);
      kept.mesh.quaternion.fromArray(slot.rotation);
      kept.mesh.updateMatrixWorld();
      return kept.mesh;
    }
    const geometry = this.outlineGeometry(slot.item);
    if (!geometry) return null;
    const scene = this.sceneOf(slot.shelf.roomId) ?? '';
    const mesh = new THREE.Mesh(geometry, this.anchorMaterial);
    mesh.name = `stock-outline:${entityId}`;
    mesh.position.fromArray(at);
    mesh.quaternion.fromArray(slot.rotation);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    this.anchors.add(mesh);
    mesh.updateMatrixWorld();
    this.outlineAnchors.set(entityId, { scene, slot, mesh });
    return mesh;
  }

  /** Drops anchor meshes for stock pieces no longer in `activeIds` (after Outlines.sync). */
  pruneOutlines(activeIds: readonly string[]): void {
    for (const [id, entry] of this.outlineAnchors) {
      if (activeIds.includes(id)) continue;
      entry.mesh.removeFromParent();
      this.outlineAnchors.delete(id);
    }
  }

  /**
   * The scene's decor was cleared: its copies and outline anchors with it. Returns the ids of any
   * dropped outline anchors so the caller can release them from `Outlines`.
   */
  forget(sceneId: string): string[] {
    for (const [key, drawn] of this.drawn) if (drawn.scene === sceneId) this.drawn.delete(key);
    const dropped: string[] = [];
    for (const [id, entry] of this.outlineAnchors) {
      if (entry.scene !== sceneId) continue;
      entry.mesh.removeFromParent();
      this.outlineAnchors.delete(id);
      dropped.push(id);
    }
    return dropped;
  }

  dispose(): void {
    for (const entry of this.outlineAnchors.values()) entry.mesh.removeFromParent();
    this.outlineAnchors.clear();
    this.anchors.removeFromParent();
    this.anchorMaterial.dispose();
  }

  private outlineGeometry(item: ItemDefinition): THREE.BufferGeometry | null {
    if (!this.partsOf) return null;
    const parts = this.partsOf(this.asStowed(item));
    const body = parts.find((part) => part.finish === 'body' && !part.hinge);
    if (body) return body.geometry;
    let best: THREE.BufferGeometry | null = null;
    let size = 0;
    for (const part of parts) {
      const geometry = part.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const radius = geometry.boundingSphere?.radius ?? 0;
      if (!best || radius > size) {
        best = geometry;
        size = radius;
      }
    }
    return best;
  }

  private sync(scene: string, slot: StockSlot): void {
    const n = slot.positions.length;
    const target = this.game.stock.stored(slot);
    let drawn = this.drawn.get(slot.key);
    if (!drawn) this.drawn.set(slot.key, (drawn = { scene, count: 0 }));
    // Stored pieces stand in the last places: place i is drawn while i ≥ n − count.
    for (let i = n - drawn.count - 1; i >= n - target; i--)
      this.decor.add(scene, this.copy(slot, i));
    for (let i = n - drawn.count; i < n - target; i++) this.decor.remove(copyId(slot, i));
    drawn.count = target;
  }

  private copy(slot: StockSlot, i: number): WorldEntity {
    const at = slot.positions[i] ?? [0, 0, 0];
    return {
      id: copyId(slot, i),
      roomId: slot.shelf.roomId,
      item: this.asStowed(slot.item),
      pose: { position: [at[0], at[1], at[2]], rotation: [...slot.rotation] },
      params: {},
    };
  }

  /** The item as it lies in a store: its `stowed` box (and no prop or rig), else itself. */
  private asStowed(item: ItemDefinition): ItemDefinition {
    const size = item.stowed;
    if (!size) return item;
    let stowed = this.stowed.get(item);
    if (!stowed) {
      const visual = { ...item.visual, size };
      Reflect.deleteProperty(visual, 'prop');
      stowed = { ...item, visual };
      // Stowed it is a plain box: no bench frame drawn over it either.
      Reflect.deleteProperty(stowed, 'bench');
      this.stowed.set(item, stowed);
    }
    return stowed;
  }
}

const copyId = (slot: StockSlot, i: number) => `stock|${slot.key}|${i}`;
