import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '../testing';
import { cellShells } from './cellShells';
import { desk, slabGeometry } from './desk';
import { FLY, flies, type FlyLook } from './fruitFly';

const look = (o: Partial<FlyLook>): FlyLook => ({
  sex: 'female',
  wings: 'long',
  body: '#808080',
  eyes: '#ff0000',
  ...o,
});

/** The box around instance i of every mesh with this name (all of them when it is ''). */
function boxOf(scene: THREE.Scene, i: number, name: string): THREE.Box3 {
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  scene.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh) || (name && o.name !== name) || i >= o.count) return;
    o.getMatrixAt(i, m);
    const g = o.geometry as THREE.BufferGeometry;
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox.clone().applyMatrix4(m));
  });
  return box;
}

describe('things on a desk', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a slab stands on the desk and is as wide, deep and tall as asked', () => {
    const g = slabGeometry(5.5, 3.9, 0.32, 0.25);
    g.computeBoundingBox();
    const size = g.boundingBox?.getSize(new THREE.Vector3());
    expect(g.boundingBox?.min.y).toBeCloseTo(0, 6);
    expect(size?.toArray().map((v) => Math.round(v * 100) / 100)).toEqual([5.5, 0.32, 3.9]);
  });

  it('a fly stands on its feet; the male is smaller, vestigial wings are stubs', () => {
    const { kit } = testKit();
    // One of each sex, so that instance 0 of every mesh belongs to one fly.
    const alone = (l: Partial<FlyLook>) => {
      const k = testKit().kit;
      const f = flies(k, [look(l)]);
      f.pose(0, { at: [0, 0, 0], yaw: 0, scale: 1 });
      f.done();
      return { all: boxOf(k.scene, 0, ''), wing: boxOf(k.scene, 0, 'fly-wing') };
    };
    const female = alone({});
    const male = alone({ sex: 'male' });
    const stub = alone({ wings: 'vestigial' });
    expect(female.all.min.y).toBeGreaterThan(-0.03);
    expect(female.all.min.y).toBeLessThan(0.05);
    expect(male.all.max.x).toBeCloseTo(FLY.male * female.all.max.x, 1);
    const long = (b: THREE.Box3) => b.getSize(new THREE.Vector3()).length();
    expect(long(stub.wing)).toBeLessThan(0.75 * long(female.wing));
    kit.dispose();
  });

  it('a fly nobody has posed yet is not seen', () => {
    const { kit } = testKit();
    flies(kit, [look({}), look({ sex: 'male' })]);
    expect(boxOf(kit.scene, 0, '').getSize(new THREE.Vector3()).length()).toBeLessThan(0.02);
  });

  it('desk, cells and flies are freed with their scene', () => {
    const { kit, track, start } = testKit();
    desk(kit, { x: 0, back: -4, front: 6 });
    const cells = cellShells(kit, 2);
    cells.put(0, 0, 1, 0, 1);
    cells.put(1, 3, 1, 0, 0.5, 1);
    cells.done();
    flies(kit, [look({}), look({ sex: 'male', wings: 'vestigial' })]);
    expectAllFreed(kit, track, start);
  });
});
