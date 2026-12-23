import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { addPlaceShadows } from './placeShadows';

describe('batched place contact shadows', () => {
  it('fades and widens from object height without building new geometry on updates', () => {
    const { kit, track, start } = testKit();
    const grounded = new THREE.Group();
    grounded.position.y = 1;
    const raised = new THREE.Group();
    raised.position.y = 5;
    kit.scene.add(grounded, raised);
    const shadows = addPlaceShadows(kit, [
      {
        object: grounded,
        groundY: 0,
        bottomOffset: 1,
        radiusX: 0.5,
        radiusZ: 0.25,
        fadeHeight: 8,
      },
      {
        object: raised,
        groundY: 0,
        bottomOffset: 1,
        radiusX: 0.5,
        radiusZ: 0.25,
        fadeHeight: 8,
      },
    ]);
    const opacity = shadows.mesh.geometry.getAttribute('instanceOpacity') as
      THREE.InstancedBufferAttribute | undefined;
    expect(shadows.mesh.name).toBe('place-contact-shadows');
    expect(shadows.mesh.count).toBe(2);
    expect(opacity?.getX(0)).toBe(1);
    expect(opacity?.getX(1)).toBeCloseTo(0.5, 12);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    shadows.mesh.getMatrixAt(1, matrix);
    matrix.decompose(position, rotation, scale);
    // 1 mm over the ground: in its plane the two flicker.
    expect([position.x, position.z]).toEqual([0, 0]);
    expect(position.y).toBeCloseTo(0.001, 6);
    expect(scale.x).toBeCloseTo(0.75, 12);
    expect(scale.y).toBeCloseTo(0.375, 12);

    const children = kit.scene.children.length;
    const geometry = shadows.mesh.geometry;
    const matrices = shadows.mesh.instanceMatrix.array;
    raised.position.y = 9;
    for (let index = 0; index < 20; index++) shadows.update();
    expect(opacity?.getX(1)).toBe(0);
    expect(kit.scene.children.length).toBe(children);
    expect(shadows.mesh.geometry).toBe(geometry);
    expect(shadows.mesh.instanceMatrix.array).toBe(matrices);
    expectAllFreed(kit, track, start);
  });
});
