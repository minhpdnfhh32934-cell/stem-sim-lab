import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import hand from './hand.json';
import facts from './places.json';
import { EYE, enterPlace, type PlaceId } from './place';
import { testPlace } from './placeTesting';
import { addHand } from './props';
import { addTower, towerWidth } from './tower';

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

describe('the hand', () => {
  it('both poses are the same arm: as many corners, in metres, around the pinch', () => {
    expect(hand.held).toHaveLength(hand.open.length);
    const { kit, track, start } = testKit();
    const right = addHand(kit, kit.scene, 1, null);
    const left = addHand(kit, kit.scene, -1, null);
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
