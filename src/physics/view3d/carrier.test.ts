import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { PLACE_BUDGET } from './placeTesting';
import { CARRIER_DIMENSIONS, makeCarrier } from './carrier';

describe('warehouse carrier', () => {
  it('keeps its assumed size, touches the ground, turns its wheels with signed travel, and stays within budget', () => {
    const { kit, track, start } = testKit('medium');
    const carrier = makeCarrier(kit, {
      name: 'carrier-A',
      letter: 'A',
      stripe: 'accent',
      load: true,
    });
    expect(CARRIER_DIMENSIONS).toMatchObject({ length: 0.95, width: 0.7, height: 0.3 });

    carrier.place(1.25, -0.55, 1);
    const tires = kit.scene.getObjectByName('carrier-A-wheels') as THREE.InstancedMesh;
    const markers = kit.scene.getObjectByName('carrier-A-wheel-markers') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    tires.getMatrixAt(0, matrix);
    matrix.decompose(position, new THREE.Quaternion(), new THREE.Vector3());
    expect(position.y).toBeCloseTo(CARRIER_DIMENSIONS.wheelRadius, 7);

    markers.getMatrixAt(0, matrix);
    matrix.decompose(position, new THREE.Quaternion(), new THREE.Vector3());
    const forwardY = position.y;
    carrier.place(1.25, -0.55, -1);
    markers.getMatrixAt(0, matrix);
    matrix.decompose(position, new THREE.Quaternion(), new THREE.Vector3());
    expect(
      (forwardY - CARRIER_DIMENSIONS.wheelRadius) * (position.y - CARRIER_DIMENSIONS.wheelRadius),
    ).toBeLessThan(0);

    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });
});
