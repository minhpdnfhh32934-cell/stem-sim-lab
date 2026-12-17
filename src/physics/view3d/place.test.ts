import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import hand from './hand.json';
import facts from './places.json';
import { enterPlace, type PlaceId } from './place';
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
