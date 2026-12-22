import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { type CityDetail, CityView, quietAbort, shareTextures } from './CityView';
import type { Placed } from './layout';

// The loader is replaced: a full GLTF load needs browser image decoding, which node lacks.
const loaded = vi.hoisted(() => ({
  load: (): Promise<unknown> => Promise.reject(new Error('unset')),
}));
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    register(): void {}
    loadAsync = () => loaded.load();
  },
}));

// The city's models share pictures; each model's loader made its own texture of each (2026-11-14):
// one texture per picture for the whole city, uploaded once.

/** A loaded model of one mesh whose material has `maps`, each from the picture named for it. */
function model(maps: Partial<Record<'map' | 'normalMap', [THREE.Texture, string]>>) {
  const material = new THREE.MeshStandardMaterial();
  const images: { uri: string }[] = [];
  const textures: { source: number }[] = [];
  const associations = new Map<unknown, { textures?: number }>();
  for (const [slot, [texture, uri]] of Object.entries(maps)) {
    material[slot as 'map'] = texture;
    images.push({ uri });
    textures.push({ source: images.length - 1 });
    associations.set(texture, { textures: textures.length - 1 });
  }
  const scene = new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  return { scene, parser: { json: { images, textures }, associations }, material };
}

describe('the city under the glass', () => {
  it('uses one texture for a picture every model has, and keeps those that differ', () => {
    const brick = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()];
    const normal = [new THREE.Texture(), new THREE.Texture()];
    normal[1]!.colorSpace = THREE.SRGBColorSpace; // the same picture used another way
    const a = model({
      map: [brick[0]!, 'T_RedBrick_BaseColor.jpg'],
      normalMap: [normal[0]!, 'N.jpg'],
    });
    const b = model({
      map: [brick[1]!, 'T_RedBrick_BaseColor.jpg'],
      normalMap: [normal[1]!, 'N.jpg'],
    });
    const c = model({ map: [brick[2]!, 'T_Trim_BaseColor.jpg'] });
    const loose = new THREE.Texture(); // not from a picture of the model (no association)
    c.material.normalMap = loose;
    shareTextures([a, b, c]);
    expect(b.material.map).toBe(brick[0]);
    expect(a.material.map).toBe(brick[0]);
    expect(b.material.normalMap).toBe(normal[1]); // not the same setting: its own
    expect(c.material.map).toBe(brick[2]); // another picture
    expect(c.material.normalMap).toBe(loose);
  });

  it('disposes every InstancedMesh it builds for buildings, street lamps and traffic', () => {
    const view = new (CityView as unknown as new (detail: CityDetail) => CityView)('full');
    const internals = view as unknown as {
      lay(model: THREE.Object3D | undefined, copies: readonly Placed[]): void;
      street(rings: number, detail: CityDetail): void;
    };
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ name: 'MI_Brick' }),
    );
    const windowInterior = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ name: 'MI_FakeInterior_1' }),
    );
    const building = new THREE.Group().add(wall, windowInterior);
    internals.lay(building, [{ kind: 'Building_Small_1', x: 0, z: 0, turn: 0, full: true }]);
    internals.street(1, 'full');

    const instanced: THREE.InstancedMesh[] = [];
    view.scene.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) instanced.push(object as THREE.InstancedMesh);
    });
    // 2 building parts + 3 street-lamp parts + 2 traffic parts
    expect(instanced).toHaveLength(7);

    const disposed = new Set<THREE.InstancedMesh>();
    for (const mesh of instanced) mesh.addEventListener('dispose', () => disposed.add(mesh));

    view.dispose();
    expect(disposed.size).toBe(instanced.length);
    expect(view.scene.children).toHaveLength(0);
  });
});

// The live menu's city is loaded with a signal; Continue aborts it while its pictures are coming
// (N11, 2026-12-14). GLTFLoader logs every failed picture, so the abort must be answered quietly.
describe('quietAbort', () => {
  /** A parser whose texture loader always fails with `failure`. */
  function parser(failure: Error) {
    const textureLoader = {
      load: (_url: string, _ok: unknown, _progress: unknown, onError?: (e: unknown) => void) =>
        onError?.(failure),
    };
    return { textureLoader } as unknown as Parameters<typeof quietAbort>[0];
  }
  /** Calls the (wrapped) loader the way GLTFLoader does. */
  function fetchPicture(p: Parameters<typeof quietAbort>[0], onLoad: unknown, onError: unknown) {
    (p.textureLoader as unknown as { load(...a: unknown[]): void }).load(
      'a.png',
      onLoad,
      undefined,
      onError,
    );
  }

  it('with the signal aborted, a failed picture becomes an empty texture, silently', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const stop = new AbortController();
    const p = parser(new Error('net'));
    quietAbort(p, stop.signal);
    stop.abort();
    const onLoad = vi.fn();
    const onError = vi.fn();
    fetchPicture(p, onLoad, onError);
    expect(onLoad).toHaveBeenCalledWith(expect.any(THREE.Texture));
    expect(onError).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    error.mockRestore();
    warn.mockRestore();
  });

  it('with the signal live, the failure goes on to the original error path', () => {
    const failure = new Error('404');
    const p = parser(failure);
    quietAbort(p, new AbortController().signal);
    const onLoad = vi.fn();
    const onError = vi.fn();
    fetchPicture(p, onLoad, onError);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onLoad).not.toHaveBeenCalled();
  });
});

describe('CityView.load aborted after its models came', () => {
  it('rejects with AbortError, frees what it loaded and adds nothing', async () => {
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshStandardMaterial();
    const texture = new THREE.Texture();
    material.map = texture;
    const freed = [geometry, material, texture].map((d) => vi.spyOn(d, 'dispose'));
    const stop = new AbortController();
    loaded.load = () => {
      stop.abort();
      return Promise.resolve({
        scene: new THREE.Group().add(new THREE.Mesh(geometry, material)),
        parser: { json: {}, associations: new Map() },
      });
    };
    const added: unknown[] = [];
    const add = vi.spyOn(THREE.Scene.prototype, 'add').mockImplementation(function (
      this: THREE.Scene,
      ...objects: THREE.Object3D[]
    ) {
      added.push(...objects);
      return this;
    });
    try {
      await expect(
        CityView.load('/', 'simple', undefined, undefined, stop.signal),
      ).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      add.mockRestore();
    }
    for (const dispose of freed) expect(dispose).toHaveBeenCalled();
    // only the constructor's lights: no mesh of the city
    expect(added.some((o) => o instanceof THREE.Mesh)).toBe(false);
  });
});
