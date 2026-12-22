import * as THREE from 'three';
import { nodeLookOf, setNodeLook } from './nodeLooks';

/**
 * A shared material's twin for instanced meshes (N11, 2026-12-13; docs/phase-n11-perf.md).
 *
 * three.js keeps one program per material and checks it on every draw: drawn on an InstancedMesh
 * after a plain Mesh (or the reverse) it derives the program's parameters and cache key again
 * (`getParameters`, a string join) — no compile, but CPU and garbage on each such draw. The palette's
 * finishes, the entities' paints and the assemblies' shared looks are drawn both ways (props on
 * entity views, decor batches, an apparatus's repeated parts): 16 materials on 841 meshes of the
 * Physics Lab did so every frame, 12–30 MB/s of garbage. Instanced meshes draw a twin instead:
 * one material per source, the same look, its own program state (the same compiled program: three
 * shares programs by their key across materials).
 *
 * A twin is the source's copy as its builder made it (made before any preset touched it, or given
 * the notes of what the preset changed: finishes.ts), sharing its `userData` (what views note on a
 * material: its finish, its look, a charred flag), its defines and its node look. Whoever changes
 * materials by the meshes that draw them (finishes.ts, surfaces.ts, the dark rooms) changes the
 * twin as its own material. What views change on a source they hold — its colour and glow (a
 * focus, a fire's char, the sky by the hour, the darkroom's flowing spectrum) — reaches the twin
 * each frame (`sync`). A twin is freed with its source.
 */
export class InstancedTwins {
  private readonly twins = new Map<THREE.Material, Twin>();
  private readonly sources = new WeakMap<THREE.Material, THREE.Material>();

  /** The twin of `source`, made on first ask (`made` then sees it first). */
  of<T extends THREE.Material>(source: T, made?: (twin: T) => void): T {
    const known = this.twins.get(source);
    if (known) return known.material as T;
    // Its userData shared, not copied (three's copy goes through JSON): the same notes on both.
    const userData = source.userData;
    source.userData = {};
    let material: T;
    try {
      material = source.clone();
    } finally {
      source.userData = userData;
    }
    material.userData = userData;
    // three's copy gives a standard material its own defines only, and no hooks: hooks are laid
    // on by whoever adopts the twin (finishes.ts, surfaces.ts), as on the source.
    const defines = (source as { defines?: Record<string, unknown> | undefined }).defines;
    if (defines) (material as { defines?: Record<string, unknown> }).defines = { ...defines };
    setNodeLook(material, nodeLookOf(source));
    const twin: Twin = {
      material,
      free: () => {
        this.twins.delete(source);
        material.dispose();
      },
    };
    source.addEventListener('dispose', twin.free);
    this.twins.set(source, twin);
    this.sources.set(material, source);
    made?.(material);
    return material;
  }

  /** The source a twin was made of; undefined for any other material. */
  sourceOf(material: THREE.Material): THREE.Material | undefined {
    return this.sources.get(material);
  }

  /** The twin made of `source`, if one was. */
  twinOf<T extends THREE.Material>(source: T): T | undefined {
    return this.twins.get(source)?.material as T | undefined;
  }

  /** How many twins there are (tests). */
  get size(): number {
    return this.twins.size;
  }

  /** The colours and glows views changed on the sources, on their twins. Allocation-free. */
  sync(): void {
    this.twins.forEach(follow);
  }

  /** Frees every twin (the renderer's end). */
  dispose(): void {
    for (const [source, twin] of [...this.twins]) {
      source.removeEventListener('dispose', twin.free);
      twin.free();
    }
  }
}

interface Twin {
  readonly material: THREE.Material;
  readonly free: () => void;
}

/**
 * A standard material's colour and glow on its twin. Other kinds are the assemblies' shared looks,
 * which nothing changes once made (assembly.ts `own`).
 */
const follow = ({ material }: Twin, source: THREE.Material): void => {
  if (!(source instanceof THREE.MeshStandardMaterial)) return;
  const twin = material as THREE.MeshStandardMaterial;
  twin.color.copy(source.color);
  twin.emissive.copy(source.emissive);
  twin.emissiveIntensity = source.emissiveIntensity;
};
