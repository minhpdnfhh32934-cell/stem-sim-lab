import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { testPlace } from '../view3d/placeTesting';
import { disposeGroup, loadRulerPeople, rulerPeopleLoaded } from './people';
import { buildRulerScene } from './scene3d';

const { loadAsync } = vi.hoisted(() => ({ loadAsync: vi.fn() }));

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    loadAsync(url: string) {
      const result: unknown = loadAsync(url);
      return result;
    }
  },
}));

function decodedTexture(): THREE.Texture {
  const image = document.createElement('img');
  Object.defineProperties(image, {
    complete: { configurable: true, value: true },
    naturalWidth: { configurable: true, value: 8 },
    naturalHeight: { configurable: true, value: 8 },
  });
  return new THREE.Texture(image);
}

function model(material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), material));
  return group;
}

function stubMetadata(): void {
  const answer = (input: URL) => ({
    ok: true,
    status: 200,
    json: () =>
      Promise.resolve({
        contact: input.pathname.includes('male-adult-04') ? 'pinch' : 'catch',
        contactPoint: [0, 0, 0],
      }),
  });
  vi.stubGlobal('fetch', vi.fn(answer));
}

describe('ruler people assets', () => {
  beforeEach(() => {
    loadAsync.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects a person when a declared map failed to load (GLTFLoader leaves it null)', async () => {
    const missing = new THREE.MeshStandardMaterial({ map: decodedTexture() });
    missing.normalMap = null;
    const complete = new THREE.MeshStandardMaterial({ map: decodedTexture() });
    const scenes = [model(missing), model(complete)];
    const parser = (material: THREE.Material) => ({
      json: {
        materials: [
          { pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, normalTexture: { index: 1 } },
        ],
      },
      associations: new Map([[material, { materials: 0 }]]),
    });
    loadAsync
      .mockResolvedValueOnce({ scene: scenes[0], parser: parser(missing) })
      .mockResolvedValueOnce({ scene: scenes[1] });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: URL) => ({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            contact: input.pathname.includes('male-adult-04') ? 'pinch' : 'catch',
            contactPoint: [0, 0, 0],
          }),
      })),
    );
    await expect(loadRulerPeople()).rejects.toThrow(/did not load/);
  });

  it('rejects a person when a material map did not decode', async () => {
    const incomplete = new THREE.MeshStandardMaterial({ map: decodedTexture() });
    incomplete.alphaMap = new THREE.Texture();
    const complete = new THREE.MeshStandardMaterial({ map: decodedTexture() });
    const scenes = [model(incomplete), model(complete)];
    loadAsync
      .mockResolvedValueOnce({ scene: scenes[0] })
      .mockResolvedValueOnce({ scene: scenes[1] });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: URL) => ({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            contact: input.pathname.includes('male-adult-04') ? 'pinch' : 'catch',
            contactPoint: [0, 0, 0],
          }),
      })),
    );
    const { kit, track, start } = testKit('medium');
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g: 9.8,
      d: 0.2,
      times: [],
      read: () => null,
      peopleLoader: loadRulerPeople,
    });

    await expect(scene.peopleReady).resolves.toBe(false);
    expect(kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expect(loadAsync).toHaveBeenCalledTimes(2);
    expectAllFreed(kit, track, start);
  });

  it('closes each model-owned ImageBitmap once, even when maps share it', () => {
    class TestBitmap {
      width = 8;
      height = 8;
      close = vi.fn();
    }
    vi.stubGlobal('ImageBitmap', TestBitmap);

    const shared = new TestBitmap();
    const other = new TestBitmap();
    const material = new THREE.MeshStandardMaterial();
    material.map = new THREE.Texture(shared);
    material.alphaMap = new THREE.Texture(shared);
    material.normalMap = new THREE.Texture(other);

    disposeGroup(model(material));

    expect(shared.close).toHaveBeenCalledTimes(1);
    expect(other.close).toHaveBeenCalledTimes(1);
  });

  it('loads the pair once for all the steps of a slider; the last scene frees it', async () => {
    class TestBitmap {
      width = 8;
      height = 8;
      close = vi.fn();
    }
    vi.stubGlobal('ImageBitmap', TestBitmap);
    stubMetadata();
    const bitmaps: TestBitmap[] = [];
    loadAsync.mockImplementation(() => {
      const bitmap = new TestBitmap();
      bitmaps.push(bitmap);
      const person = model(new THREE.MeshStandardMaterial({ map: new THREE.Texture(bitmap) }));
      (person.children[0] as THREE.Mesh).morphTargetInfluences = [0];
      return Promise.resolve({ scene: person });
    });
    const freed = [
      vi.spyOn(THREE.BufferGeometry.prototype, 'dispose'),
      vi.spyOn(THREE.Material.prototype, 'dispose'),
    ];
    const step = (d: number) => {
      const { kit } = testKit('medium');
      let reported: boolean | null = null;
      const scene = buildRulerScene(kit, {
        place: null,
        g: 9.8,
        d,
        times: [],
        read: () => null,
        onPeopleDrawn: (drawn) => (reported = drawn),
      });
      const mesh = (who: string) =>
        kit.scene.getObjectByName(`ruler-person-${who}`)?.children[0] as THREE.Mesh | undefined;
      return { kit, scene, mesh, reported: () => reported };
    };

    let shown = step(0.1);
    expect(shown.scene.state().people).toBe(false);
    await expect(shown.scene.peopleReady).resolves.toBe(true);
    const { geometry, material } = shown.mesh('dropper')!;
    expect(rulerPeopleLoaded()).toBe(true);
    for (let i = 1; i <= 20; i++) {
      // The scene before goes once the new one is drawn; one that never was, just before it.
      const neverDrawn = i % 2 === 0;
      if (neverDrawn) shown.kit.dispose();
      const next = step(0.1 + i / 100);
      // There at once: the picture of this step has them, the camera stays on them.
      expect([next.scene.state().people, next.reported()]).toEqual([true, true]);
      expect(next.mesh('dropper')?.geometry).toBe(geometry);
      if (!neverDrawn) {
        // Each scene has a grip of its own.
        shown.mesh('dropper')!.morphTargetInfluences![0] = 1;
        expect(next.mesh('dropper')?.morphTargetInfluences).toEqual([0]);
        shown.kit.dispose();
      }
      shown = next;
      await Promise.resolve();
    }
    expect(loadAsync).toHaveBeenCalledTimes(2);
    const gone = (o: unknown) => freed.some((spy) => spy.mock.contexts.includes(o));
    expect([gone(geometry), gone(material)]).toEqual([false, false]);
    expect(bitmaps.map((b) => b.close.mock.calls.length)).toEqual([0, 0]);

    shown.kit.dispose();
    await Promise.resolve();
    expect([gone(geometry), gone(material)]).toEqual([true, true]);
    expect(bitmaps.map((b) => b.close.mock.calls.length)).toEqual([1, 1]);
    expect(rulerPeopleLoaded()).toBe(false);
    // Opened again later: a new pair.
    const again = step(0.1);
    await expect(again.scene.peopleReady).resolves.toBe(true);
    expect(loadAsync).toHaveBeenCalledTimes(4);
    again.kit.dispose();
    await Promise.resolve();
    expect(bitmaps.map((b) => b.close.mock.calls.length)).toEqual([1, 1, 1, 1]);
  });

  it('two scenes that want the people at once share the load, also when it ends after them', async () => {
    let finish!: () => void;
    const slow = new Promise<void>((resolve) => (finish = resolve));
    stubMetadata();
    const materials: THREE.Material[] = [];
    loadAsync.mockImplementation(async () => {
      await slow;
      const material = new THREE.MeshStandardMaterial({ map: decodedTexture() });
      materials.push(material);
      return { scene: model(material) };
    });
    const freed = vi.spyOn(THREE.Material.prototype, 'dispose');
    const scenes = [1, 2].map(() => {
      const { kit } = testKit('medium');
      return {
        kit,
        scene: buildRulerScene(kit, { place: null, g: 9.8, d: 0.2, times: [], read: () => null }),
      };
    });
    for (const { kit } of scenes) kit.dispose();
    finish();
    for (const { scene } of scenes) await expect(scene.peopleReady).resolves.toBe(false);
    await Promise.resolve();
    expect(loadAsync).toHaveBeenCalledTimes(2);
    expect(rulerPeopleLoaded()).toBe(false);
    for (const material of materials)
      expect(freed.mock.contexts.filter((m) => m === material)).toHaveLength(1);
  });
});
