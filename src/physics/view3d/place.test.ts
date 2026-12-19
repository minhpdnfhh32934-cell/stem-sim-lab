import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { LAYER } from '@/ui/three/layers';
import { POSTFX_LAYERS } from '@/ui/three/postfx';
import hand from './hand.json';
import facts from './places.json';
import {
  EYE,
  SKY_BITMAP_OPTIONS,
  configureSkyBitmapLoader,
  configureSkyTexture,
  enterPlace,
  loadSkyTexture,
  placeCacheKey,
  shouldUse8kSky,
  textureFromSkyBitmap,
  type PlaceId,
} from './place';
import { testPlace } from './placeTesting';
import { addBench, addHand } from './props';
import { addTower, towerWidth } from './tower';

describe('place sky resolution', () => {
  it.each([
    ['high', 'discrete', 8192, true],
    ['high', 'discrete', 8191, false],
    ['high', 'integrated', 16384, false],
    ['high', 'software', 16384, false],
    ['high', 'unknown', 16384, false],
    ['medium', 'discrete', 16384, false],
    ['low', 'discrete', 16384, false],
  ] as const)('%s / %s / MAX_TEXTURE_SIZE %i → 8K: %s', (tier, gpu, max, expected) => {
    expect(shouldUse8kSky(tier, gpu, max)).toBe(expected);
  });

  it('keeps 4K and 8K textures under separate place cache keys', () => {
    expect(placeCacheKey('field', false)).not.toBe(placeCacheKey('field', true));
    expect(placeCacheKey('field', false)).not.toBe(placeCacheKey('workshop', false));
  });

  it('falls back to sky.webp and warns when the 8K file fails to load or decode', async () => {
    const error = new Error('decode failed');
    const fallback = new THREE.Texture();
    const loadBitmap = vi.fn().mockRejectedValue(error);
    const loadImage = vi.fn().mockResolvedValue(fallback);
    const warn = vi.fn();

    await expect(loadSkyTexture('field', true, { loadBitmap, loadImage }, warn)).resolves.toBe(
      fallback,
    );

    expect(loadBitmap).toHaveBeenCalledWith(expect.stringContaining('field/sky-8k.webp'));
    expect(loadImage).toHaveBeenCalledWith(expect.stringContaining('field/sky.webp'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('falling back to sky.webp'), error);
  });

  it('matches the 4K upload orientation and keeps identical sky sampling settings', () => {
    expect(SKY_BITMAP_OPTIONS.imageOrientation).toBe('flipY');
    const setOptions = vi.fn();
    configureSkyBitmapLoader({ setOptions } as unknown as THREE.ImageBitmapLoader);
    expect(setOptions).toHaveBeenCalledWith({
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
    });
    const bitmapTexture = configureSkyTexture(new THREE.Texture(), 'bitmap-flipped');
    const imageTexture = configureSkyTexture(new THREE.Texture(), 'image-loader');

    expect(bitmapTexture.flipY).toBe(false);
    expect(imageTexture.flipY).toBe(true);
    for (const texture of [bitmapTexture, imageTexture]) {
      expect(texture.mapping).toBe(THREE.EquirectangularReflectionMapping);
      expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(texture.generateMipmaps).toBe(false);
      expect(texture.minFilter).toBe(THREE.LinearFilter);
    }
  });

  it('closes the decoded bitmap when its texture is disposed', () => {
    const close = vi.fn();
    const bitmap = { close } as unknown as ImageBitmap;
    const texture = textureFromSkyBitmap(bitmap);

    texture.dispose();
    texture.dispose();

    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('places', () => {
  it.each(Object.keys(facts) as PlaceId[])('%s: a sun above the horizon, plausible light', (id) => {
    const { sun, ground, shade } = facts[id];
    expect(Math.hypot(...sun.direction)).toBeCloseTo(1, 3);
    expect(sun.direction[1]).toBeGreaterThan(0.1);
    for (const x of [...sun.irradiance, ...ground]) expect(x).toBeGreaterThan(0);
    // The share of the light that reaches a shadow.
    expect(shade).toBeGreaterThan(0);
    expect(shade).toBeLessThan(1);
  });

  it('surrounds the scene with the photo, its light and its ground, and frees them', () => {
    const { kit, track, start } = testKit();
    const place = testPlace('field');
    enterPlace(kit, place, { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } });
    expect(kit.scene.background).toBe(place.sky);
    expect(kit.scene.userData.environment).toBe(place.light);
    const sun = kit.scene.getObjectByName('place-sun');
    expect(sun).toBeInstanceOf(THREE.DirectionalLight);
    expect((sun as THREE.DirectionalLight).castShadow).toBe(kit.accents);
    expect((sun as THREE.DirectionalLight).shadow.camera.layers.mask).toBe(-1);
    const grounds = kit.scene.children.filter((o) => o.name === 'place-ground');
    expect(grounds).toHaveLength(2);
    // The camera frames the subject, not the ground.
    for (const g of grounds) expect(g.userData.place).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('the ground is the photo where one stands, plain as one leaves, the photo at the next place', () => {
    const { kit, track, start } = testKit();
    enterPlace(kit, testPlace('field'), { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } });
    const photo = kit.scene.getObjectByName('place-ground') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.ShaderMaterial
    >;
    const camera = new THREE.PerspectiveCamera();
    const moved = (z: number) => {
      camera.position.set(0, EYE, z);
      const none = null as never;
      photo.onBeforeRender(none, kit.scene, camera, photo.geometry, photo.material, none);
      return photo.material.uniforms.moved?.value as number;
    };
    expect(moved(100)).toBe(0);
    expect(moved(60)).toBe(1);
    (kit.scene.userData.stand as () => void)();
    expect(moved(60)).toBe(0);
    expectAllFreed(kit, track, start);
  });

  it.each(['medium', 'high'] as const)(
    '%s: the place sun casts its shadow when accents are available',
    (tier) => {
      const { kit, track, start } = testKit(tier);
      enterPlace(kit, testPlace('field'), { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } });
      const sun = kit.scene.getObjectByName('place-sun') as THREE.DirectionalLight;
      expect(kit.accents).toBe(true);
      expect(sun.castShadow).toBe(true);
      expect(sun.shadow.mapSize.x).toBeGreaterThan(0);
      const shadowGround = kit.scene.children.find(
        (object) =>
          object instanceof THREE.Mesh &&
          object.name === 'place-ground' &&
          object.material instanceof THREE.ShadowMaterial,
      ) as THREE.Mesh | undefined;
      expect(shadowGround?.receiveShadow).toBe(true);
      expectAllFreed(kit, track, start);
    },
  );
});

describe('the tower', () => {
  it('its top is the height asked for, and nothing of it stands where things fall', () => {
    for (const h of [2, 8, 45, 200]) {
      const { kit, track, start } = testKit();
      const w = towerWidth(h);
      const stop = 0.02 * h;
      const tower = addTower(kit, h, 10, { reach: 0.7 * w, stop });
      kit.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(tower);
      expect(box.max.y).toBeCloseTo(h, 6);
      expect(box.min.y).toBeGreaterThan(-0.1 * w);
      expect(box.max.x).toBeLessThanOrEqual(-stop + 1e-9);
      expectAllFreed(kit, track, start);
    }
  });

  it.each([
    [1, 0.2],
    [8, 2],
    [12.5, 5],
    [45, 10],
    [200, 50],
  ])('%d m, marks every %d m: its paint changes exactly at the marks', (h, band) => {
    const { kit, track, start } = testKit();
    vi.spyOn(kit, 'color').mockImplementation((name) =>
      name === '--place-paint' ? '#ff0000' : '#808080',
    );
    const tower = addTower(kit, h, band, { reach: 1, stop: 0 });
    const steel = tower.children.find((o) => o instanceof THREE.InstancedMesh);
    const painted = (steel as THREE.InstancedMesh).material as THREE.MeshStandardMaterial;
    expect(painted.roughness).toBe(0.48);
    expect(painted.metalness).toBe(0.45);
    const [m, at, turn, size] = [
      new THREE.Matrix4(),
      new THREE.Vector3(),
      new THREE.Quaternion(),
      new THREE.Vector3(),
    ];
    const colors = new Map<number, string>();
    for (let i = 0; i < (steel?.count ?? 0); i++) {
      steel?.getMatrixAt(i, m);
      m.decompose(at, turn, size);
      // The legs: the upright ones.
      if (Math.abs(turn.w) < 1 - 1e-9) continue;
      const [low, high] = [(at.y - size.y / 2) / band, (at.y + size.y / 2) / band];
      const k = Math.floor(low + 1e-6);
      expect(high).toBeLessThanOrEqual(k + 1 + 1e-6);
      const color = new THREE.Color();
      steel?.getColorAt(i, color);
      expect(colors.get(k) ?? color.getHexString()).toBe(color.getHexString());
      colors.set(k, color.getHexString());
    }
    expect(colors.size).toBe(Math.ceil((0.995 * h) / band - 1e-9));
    for (const [k, c] of colors) if (colors.has(k + 1)) expect(colors.get(k + 1)).not.toBe(c);
    expectAllFreed(kit, track, start);
  });
});

describe('the workshop bench', () => {
  it('uses the place wood texture with a matte non-metal material and grounded shadows', () => {
    const { kit, track, start } = testKit();
    const wood = testPlace('workshop').things.wood;
    addBench(kit, wood ?? null, { width: 1.5, depth: 0.65, height: 0.76 });
    const top = kit.scene.children.find(
      (object) =>
        object instanceof THREE.InstancedMesh &&
        (object.material as THREE.MeshStandardMaterial).map === wood,
    ) as THREE.InstancedMesh | undefined;
    const material = top?.material as THREE.MeshStandardMaterial | undefined;
    expect(material?.map).toBe(wood);
    expect(material?.roughness).toBe(0.68);
    expect(material?.metalness).toBe(0);
    expect(top?.castShadow).toBe(true);
    expect(top?.receiveShadow).toBe(true);
    expectAllFreed(kit, track, start);
  });
});

describe('the hand', () => {
  it('both poses are the same arm: as many corners, in metres, around the pinch', () => {
    expect(hand.held).toHaveLength(hand.open.length);
    const { kit, track, start } = testKit();
    const right = addHand(kit, kit.scene, 1, null);
    const left = addHand(kit, kit.scene, -1, null);
    const material = right.mesh.material as THREE.MeshStandardMaterial;
    expect(material.transparent).toBe(false);
    expect(material.opacity).toBe(1);
    expect(right.mesh.geometry.getAttribute('color')).toBeUndefined();
    expect(right.mesh.layers.isEnabled(LAYER.OPAQUE)).toBe(true);
    expect((POSTFX_LAYERS.hdr & (1 << LAYER.OPAQUE)) !== 0).toBe(true);
    expect(right.mesh.castShadow).toBe(true);
    expect(right.mesh.receiveShadow).toBe(true);
    const held = right.mesh.geometry;
    right.grip(false);
    expect(right.mesh.geometry).not.toBe(held);
    right.grip(true);
    expect(right.mesh.geometry).toBe(held);
    // One shape for both hands, mirrored.
    expect(left.mesh.geometry).toBe(held);
    expect(left.mesh.scale.x).toBe(-1);
    held.computeBoundingBox();
    const size = held.boundingBox?.getSize(new THREE.Vector3()).length() ?? 0;
    expect(size).toBeGreaterThan(0.3);
    expect(size).toBeLessThan(0.7);
    expectAllFreed(kit, track, start);
  });
});
