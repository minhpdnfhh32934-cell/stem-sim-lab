import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { LAYER } from '@/ui/three/layers';
import { POSTFX_LAYERS } from '@/ui/three/postfx';
import type { RendererLike } from '@/ui/three/renderer';
import hand from './hand.json';
import facts from './places.json';
import {
  disposePlace,
  EYE,
  LOOK,
  SKY_BITMAP_OPTIONS,
  configureSkyBitmapLoader,
  configureSkyTexture,
  enterPlace,
  loadPlace,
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
    ['high', 'NVIDIA GeForce RTX 5060', 8192, true],
    ['high', 'NVIDIA GeForce RTX 5060', 8191, false],
    ['high', 'AMD Radeon R7 Graphics', 16384, false],
    ['high', 'Intel Arc B390 Graphics', 16384, false],
    ['high', 'AMD Radeon(TM) 780M Graphics', 16384, false],
    ['high', 'ANGLE (Google, SwiftShader Device, NVIDIA GeForce RTX 5060)', 16384, false],
    ['medium', 'NVIDIA GeForce RTX 5060', 16384, false],
    ['low', 'NVIDIA GeForce RTX 5060', 16384, false],
  ] as const)('%s / %s / MAX_TEXTURE_SIZE %i → 8K: %s', (tier, renderer, max, expected) => {
    expect(shouldUse8kSky(tier, renderer, max)).toBe(expected);
  });

  it('keeps 4K and 8K textures under separate place cache keys', () => {
    expect(placeCacheKey('field', false)).not.toBe(placeCacheKey('field', true));
    expect(placeCacheKey('field', false)).not.toBe(placeCacheKey('workshop', false));
  });

  it('falls back to sky.webp and warns when the 8K file fails to load or decode', async () => {
    const error = new Error('decode failed');
    const fallback = new THREE.Texture();
    const load = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(fallback);
    const warn = vi.fn();

    await expect(loadSkyTexture('field', true, load, warn)).resolves.toBe(fallback);

    expect(load).toHaveBeenNthCalledWith(1, expect.stringContaining('field/sky-8k.webp'));
    expect(load).toHaveBeenNthCalledWith(2, expect.stringContaining('field/sky.webp'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('falling back to sky.webp'), error);
  });

  it('flips the sky while it is decoded, never again at the upload', () => {
    expect(SKY_BITMAP_OPTIONS.imageOrientation).toBe('flipY');
    const setOptions = vi.fn();
    configureSkyBitmapLoader({ setOptions } as unknown as THREE.ImageBitmapLoader);
    expect(setOptions).toHaveBeenCalledWith({
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
    });
    const texture = configureSkyTexture(new THREE.Texture());

    expect(texture.flipY).toBe(false);
    expect(texture.mapping).toBe(THREE.EquirectangularReflectionMapping);
    expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
  });

  it('closes the decoded bitmap when its texture is disposed', () => {
    const close = vi.fn();
    const bitmap = { close } as unknown as ImageBitmap;
    const texture = textureFromSkyBitmap(bitmap);

    texture.dispose();
    texture.dispose();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each(['light', 'surface'] as const)(
    'disposes successful siblings and closes the sky bitmap when the %s load fails',
    async (failed) => {
      const close = vi.fn();
      const sky = textureFromSkyBitmap({ close } as unknown as ImageBitmap);
      const light = new THREE.Texture();
      const detail = new THREE.Texture();
      const disposeSky = vi.spyOn(sky, 'dispose');
      const disposeLight = vi.spyOn(light, 'dispose');
      const disposeDetail = vi.spyOn(detail, 'dispose');
      const loaders = {
        sky: vi.fn().mockResolvedValue(sky),
        light: vi
          .fn()
          .mockImplementation(() =>
            failed === 'light' ? Promise.reject(new Error('light failed')) : Promise.resolve(light),
          ),
        surface: vi
          .fn()
          .mockImplementation(() =>
            failed === 'surface'
              ? Promise.reject(new Error('surface failed'))
              : Promise.resolve(detail),
          ),
      };

      await expect(loadPlace('field', true, loaders)).rejects.toThrow(`${failed} failed`);
      expect(disposeSky).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
      if (failed === 'light') expect(disposeDetail).toHaveBeenCalledTimes(1);
      else expect(disposeLight).toHaveBeenCalledTimes(1);
    },
  );

  it.each([0x0505, 0x0501])(
    'replaces an 8K sky with 4K when texture upload reports WebGL error %i',
    async (uploadError) => {
      const { kit, track, start } = testKit();
      const place = testPlace('field', '8k');
      const close = vi.fn();
      const original = textureFromSkyBitmap({ close } as unknown as ImageBitmap);
      original.userData.placeSkyResolution = '8k';
      place.sky = original;
      const fallback = new THREE.Texture();
      const warn = vi.fn();
      const errors = [0, uploadError, 0];
      const gl = {
        NO_ERROR: 0,
        INVALID_VALUE: 0x0501,
        OUT_OF_MEMORY: 0x0505,
        CONTEXT_LOST_WEBGL: 0x9242,
        isContextLost: vi.fn(() => false),
        getError: vi.fn(() => errors.shift() ?? 0),
      } as unknown as WebGLRenderingContext;
      const renderer = { initTexture: vi.fn(), getContext: () => gl };
      enterPlace(
        kit,
        place,
        { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } },
        { loadFallbackSky: vi.fn().mockResolvedValue(fallback), warn },
      );

      await kit.prepare(renderer as unknown as RendererLike);

      const sky = kit.scene.getObjectByName('place-sky') as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.ShaderMaterial
      >;
      const ground = kit.scene.children.find(
        (object) =>
          object.name === 'place-ground' &&
          (object as THREE.Mesh).material instanceof THREE.ShaderMaterial,
      ) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      expect(place.sky).toBe(fallback);
      expect(place.skyResolution).toBe('4k');
      expect(sky.material.uniforms.sky?.value).toBe(fallback);
      expect(ground.material.uniforms.sky?.value).toBe(fallback);
      expect(close).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('falling back to sky.webp'),
        expect.any(Error),
      );
      expect(renderer.initTexture).toHaveBeenCalledTimes(2);
      expectAllFreed(kit, track, start);
    },
  );

  it('uses the 4K sky after detecting a lost context and does not expose the scene until ready', async () => {
    const { kit, track, start } = testKit();
    const place = testPlace('field', '8k');
    const close = vi.fn();
    place.sky = textureFromSkyBitmap({ close } as unknown as ImageBitmap);
    const fallback = new THREE.Texture();
    const warn = vi.fn();
    const gl = {
      NO_ERROR: 0,
      INVALID_VALUE: 0x0501,
      OUT_OF_MEMORY: 0x0505,
      CONTEXT_LOST_WEBGL: 0x9242,
      isContextLost: vi.fn().mockReturnValueOnce(true).mockReturnValue(false),
      getError: vi.fn(() => 0),
    } as unknown as WebGLRenderingContext;
    const renderer = { initTexture: vi.fn(), getContext: () => gl };
    enterPlace(
      kit,
      place,
      { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } },
      { loadFallbackSky: vi.fn().mockResolvedValue(fallback), warn },
    );

    await kit.prepare(renderer as unknown as RendererLike);

    expect(place.sky).toBe(fallback);
    expect(close).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledOnce();
    expect(renderer.initTexture).toHaveBeenCalledOnce();
    expectAllFreed(kit, track, start);
  });
});

describe('a place closed while its 4K photo is on its way (#481)', () => {
  it('frees that photo instead of giving it to a place nobody shows', async () => {
    const { kit } = testKit();
    const place = testPlace('field', '8k');
    const old = vi.fn();
    place.sky = textureFromSkyBitmap({ close: old } as unknown as ImageBitmap);
    const close = vi.fn();
    let arrive: ((texture: THREE.Texture) => void) | undefined;
    const loadFallbackSky = () =>
      new Promise<THREE.Texture>((done) => {
        arrive = done;
      });
    enterPlace(
      kit,
      place,
      { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } },
      { loadFallbackSky, warn: vi.fn() },
    );
    const renderer = {
      initTexture: vi.fn(() => {
        throw new Error('too large');
      }),
      getContext: () => ({ NO_ERROR: 0, isContextLost: () => false, getError: () => 0 }),
    };
    const prepared = kit.prepare(renderer as unknown as RendererLike);
    await vi.waitFor(() => {
      expect(arrive).toBeDefined();
    });
    kit.dispose();
    disposePlace(place);
    arrive?.(textureFromSkyBitmap({ close } as unknown as ImageBitmap));
    await prepared;
    expect(old).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('places', () => {
  it.each(Object.keys(facts) as PlaceId[])('%s: turned as one: photo, light and sun', (id) => {
    const { kit } = testKit();
    enterPlace(kit, testPlace(id), { ground: 20, shadow: { center: [0, 0, 0], radius: 1 } });
    const lamp = kit.scene.getObjectByName('place-sun') as THREE.DirectionalLight;
    // Turned back by the angle the photo is looked up with, the lamp stands at the photo's sun.
    const back = lamp.position.clone().normalize();
    back.applyAxisAngle(new THREE.Vector3(0, 1, 0), LOOK[id]);
    back.toArray().forEach((v, i) => {
      expect(v).toBeCloseTo(facts[id].sun.direction[i] ?? NaN, 3);
    });
    expect(kit.scene.environmentRotation.y).toBeCloseTo(-LOOK[id], 12);
    const [cos, sin] = [Math.cos(LOOK[id]), Math.sin(LOOK[id])];
    const materials = ['place-sky', 'place-ground'].map(
      (name) => (kit.scene.getObjectByName(name) as THREE.Mesh).material as THREE.ShaderMaterial,
    );
    for (const m of materials) {
      expect((m.uniforms.look?.value as THREE.Vector2).toArray()).toEqual([cos, sin]);
      expect(m.fragmentShader).toContain('inPhoto(');
    }
    // The shader's own turn is that same rotation.
    const d = new THREE.Vector3(0.3, 0.2, -0.9);
    const turned = d.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), LOOK[id]);
    expect(turned.x).toBeCloseTo(cos * d.x + sin * d.z, 12);
    expect(turned.z).toBeCloseTo(cos * d.z - sin * d.x, 12);
    kit.dispose();
  });

  it.each(Object.keys(facts) as PlaceId[])('%s: a sun above the horizon, plausible light', (id) => {
    const { sun, ground, shade } = facts[id];
    expect(Math.hypot(...sun.direction)).toBeCloseTo(1, 3);
    expect(sun.direction[1]).toBeGreaterThan(0.1);
    for (const x of sun.irradiance) expect(x).toBeGreaterThanOrEqual(0);
    for (const x of ground) expect(x).toBeGreaterThan(0);
    // The share of the light that reaches a shadow: 1 only where the photo shows no direct sun.
    expect(shade).toBeGreaterThan(0);
    const [r = 0, g = 0, b = 0] = sun.irradiance;
    const sunLight = r * 0.2126 + g * 0.7152 + b * 0.0722;
    if (sunLight < 1e-3) expect(shade).toBe(1);
    else expect(shade).toBeLessThan(1);
  });

  it.each([true, false])(
    'casts no sharp shadow in a place without direct sun (the court, at dawn), accents %s',
    (accents) => {
      expect(facts.court.shade).toBe(1);
      const parts = (id: PlaceId) => {
        const { kit } = testKit();
        Object.assign(kit, { accents });
        enterPlace(kit, testPlace(id), { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } });
        const lamp = kit.scene.getObjectByName('place-sun') as THREE.DirectionalLight;
        const grounds: THREE.Mesh[] = [];
        kit.scene.traverse((o) => {
          if (o.name === 'place-ground') grounds.push(o as THREE.Mesh);
        });
        const shadow = grounds.find((m) => m.material instanceof THREE.ShadowMaterial);
        const photo = grounds.find((m) => m.material instanceof THREE.ShaderMaterial);
        return { lamp, shadow: shadow?.material as THREE.ShadowMaterial, photo };
      };
      const court = parts('court');
      // The lamp is the photo's (near-zero) sunlight, and no shadow darkens the ground.
      expect(court.lamp.castShadow).toBe(false);
      expect(court.lamp.color.r).toBeCloseTo(facts.court.sun.irradiance[0] ?? NaN, 6);
      expect(court.lamp.color.r).toBeLessThan(1e-3);
      expect(court.shadow.opacity).toBe(0);
      const plain = (court.photo?.material as THREE.ShaderMaterial).uniforms.plain
        ?.value as THREE.Vector3;
      expect(plain.toArray()).toEqual(facts.court.ground);
      // A place with a sun casts shadows with the same kit (when accents are on).
      const field = parts('field');
      expect(field.lamp.castShadow).toBe(accents);
      expect(field.shadow.opacity).toBeCloseTo(1 - facts.field.shade, 6);
    },
  );

  it('surrounds the scene with the photo, its light and its ground, and frees them', () => {
    const { kit, track, start } = testKit();
    const place = testPlace('field');
    enterPlace(kit, place, { ground: 60, shadow: { center: [0, 5, 0], radius: 6 } });
    expect(kit.scene.background).toBeNull();
    expect(kit.scene.userData.customBackdrop).toBe(true);
    expect(kit.scene.userData.environment).toBe(place.light);
    const sky = kit.scene.getObjectByName('place-sky') as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.ShaderMaterial
    >;
    expect(sky.layers.mask).toBe(2 ** LAYER.BACKDROP);
    expect(sky.userData.layer).toBe(LAYER.BACKDROP);
    expect(sky.renderOrder).toBeLessThan(-1);
    expect(sky.material.side).toBe(THREE.DoubleSide);
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.toneMapped).toBe(false);
    expect(sky.geometry).toBeInstanceOf(THREE.PlaneGeometry);
    expect(sky.geometry.index?.count).toBe(6);
    expect(sky.material.fragmentShader).toContain('equirectUv(inPhoto(worldDirection))');
    expect(sky.material.fragmentShader).toContain('uniform mat4 cameraWorld');
    expect(sky.material.fragmentShader).toContain('uniform mat4 inverseProjection');
    expect(sky.material.fragmentShader).not.toContain('#include <tonemapping_fragment>');
    expect(sky.material.fragmentShader).toContain('#include <colorspace_fragment>');
    expect(POSTFX_LAYERS.hdr & (1 << LAYER.BACKDROP)).not.toBe(0);
    expect(POSTFX_LAYERS.backdrop).toBe(1 << LAYER.BACKDROP);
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
    const stand = kit.scene.userData.stand as (moving?: () => boolean) => void;
    stand();
    expect(moved(60)).toBe(0);
    // The app's own glide keeps the photo on the ground; where it ends is the new place to stand.
    let gliding = true;
    stand(() => gliding);
    expect(moved(80)).toBe(0);
    expect(moved(100)).toBe(0);
    gliding = false;
    expect(moved(120)).toBe(0);
    expect(moved(60)).toBe(1);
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

describe('a tower of kilometres', () => {
  it.each([
    [4e3, 1.5],
    [4e3, 500],
    [1e6, 2],
  ])('%d m, marks every %d m: as many beams as a tower of a few hundred metres', (h, band) => {
    const { kit, track, start } = testKit();
    vi.spyOn(kit, 'color').mockImplementation((name) =>
      name === '--place-paint' ? '#ff0000' : '#808080',
    );
    const tower = addTower(kit, h, band, { reach: towerWidth(h), stop: 0 });
    kit.scene.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(tower).max.y / h).toBeCloseTo(1, 6);
    const steel = tower.children.find((o) => o instanceof THREE.InstancedMesh);
    expect(steel?.count).toBeLessThanOrEqual(1200);
    // The paint still changes, and only at marks: the foot of one leg of every bay, bottom to top.
    const [m, color] = [new THREE.Matrix4(), new THREE.Color()];
    let before = '';
    let changes = 0;
    for (let i = 0; i < (steel?.count ?? 0); i += 12) {
      steel?.getMatrixAt(i, m);
      steel?.getColorAt(i, color);
      const foot = (m.elements[13] - m.elements[5] / 2) / band;
      if (before && before !== color.getHexString()) {
        changes += 1;
        // The matrices are single precision.
        expect(Math.abs(foot - Math.round(foot))).toBeLessThan(0.05);
      }
      before = color.getHexString();
    }
    expect(changes).toBeGreaterThan(5);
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
    // The arm is cut straight only while the distances behind the cut are the real ones.
    expect(Math.min(...hand.alpha)).toBeLessThan(0);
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
