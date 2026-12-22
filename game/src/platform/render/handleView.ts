import * as THREE from 'three';
import type { Game } from '../../game/Game';
import { HANDLE_HIT_HARD } from '../../gameplay/experiment/HandleSystem';
import type { BenchHandle } from '../../gameplay/experiment/HandleSystem';
import { MAX_OUTLINES, Outlines } from './outlines';
import { Particles } from './particles';

/** Sparks from a hard hit at HANDLE_HIT_HARD, more with speed, at most this many. */
const SPARKS = 14;
const MOST_SPARKS = 36;

/**
 * A part slid by hand (HandleSystem, Phú 2026-11-30), as the player sees it: outlined while the aim
 * is on it — the game's amber outline (outlines.ts), its own set, so it has no marker and its glow
 * is its own: pulsing while aimed at, steady and brighter while dragged — and a short burst of
 * sparks where it strikes an end of its track hard (HandleHitLimit). Reads only; the outline is
 * re-made only when the part aimed at changes, and nothing is allocated per frame.
 */
export class HandleView {
  readonly outlines = new Outlines();
  // Not added light: an added spark is lost on the white bench under it.
  private readonly sparks = new Particles(96, '#ff8c1a', false, {
    opacity: 1,
    grow: -0.6,
    lift: -9.81,
    drag: 0.5,
  });
  /** What is outlined now: the part, and its meshes under their outline ids. */
  private entityId: string | null = null;
  private handle: BenchHandle | null = null;
  private readonly ids: string[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private readonly unsubscribe: () => void;

  constructor(
    parent: THREE.Object3D,
    private readonly game: Game,
    /** An entity's drawn group (its rig in it), or null. */
    private readonly groupOf: (entityId: string) => THREE.Object3D | null,
  ) {
    parent.add(this.outlines.warm, this.sparks.points);
    this.unsubscribe = game.events.subscribe('HandleHitLimit', ({ speed, position }) =>
      this.burst(speed, position),
    );
  }

  update(dt: number, eye: THREE.Vector3, heightPx: number, fovDeg: number): void {
    const { handles } = this.game;
    const part = handles.part;
    if ((part?.entity.id ?? null) !== this.entityId || (part?.handle ?? null) !== this.handle) {
      this.outline(part?.entity.id ?? null, part?.handle ?? null);
    }
    this.outlines.bright = handles.dragging;
    this.outlines.update(dt, eye);
    this.sparks.setView(heightPx, fovDeg);
    this.sparks.update(dt);
  }

  /** Outlines every mesh shown of the part (its rig's group named as the handle), or none. */
  private outline(entityId: string | null, handle: BenchHandle | null): void {
    this.entityId = entityId;
    this.handle = handle;
    this.ids.length = 0;
    this.meshes.length = 0;
    const group =
      entityId && handle ? this.groupOf(entityId)?.getObjectByName(handle.id) : undefined;
    group?.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
      if (this.meshes.length >= MAX_OUTLINES) return;
      this.ids.push(`${entityId}#${handle?.id}#${this.meshes.length}`);
      this.meshes.push(object as THREE.Mesh);
    });
    this.outlines.sync(this.ids, (id) => this.meshes[this.ids.indexOf(id)] ?? null);
  }

  /** A hard hit: sparks thrown up and out from where the part struck, more and faster with speed. */
  private burst(speed: number, [x, y, z]: readonly number[]): void {
    if (speed < HANDLE_HIT_HARD || x === undefined || y === undefined || z === undefined) return;
    const k = speed / HANDLE_HIT_HARD;
    const n = Math.min(MOST_SPARKS, Math.round(SPARKS * k));
    const out = Math.min(1.6, 0.6 * Math.sqrt(k));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = out * (0.4 + 0.6 * Math.random());
      this.sparks.emit(
        x,
        y,
        z,
        Math.cos(a) * v,
        out * (0.5 + Math.random()),
        Math.sin(a) * v,
        0.04,
        0.3 + 0.3 * Math.random(),
      );
    }
  }

  /** The WebGPU device (removed) had no stencil with its depth (outlines.ts `useStencil`). */
  useStencil(on: boolean): void {
    this.outlines.useStencil(on);
  }

  dispose(): void {
    this.unsubscribe();
    this.outlines.dispose();
    this.sparks.points.removeFromParent();
    this.sparks.dispose();
  }
}
