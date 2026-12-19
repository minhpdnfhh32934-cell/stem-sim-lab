import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { testPlace } from '../view3d/placeTesting';
import { disposeGroup, loadRulerPeople } from './people';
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

describe('ruler people assets', () => {
  beforeEach(() => {
    loadAsync.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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
});
