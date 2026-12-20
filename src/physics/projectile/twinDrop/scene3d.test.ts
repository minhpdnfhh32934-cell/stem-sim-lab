// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  PLACE_BUDGET,
  PLACE_VIEW_INSETS,
  placeFrameMetrics,
  placeLabelAreaShare,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { buildTwinDropScene } from './scene3d';

const compact = { width: 808, height: 385, fov: 50 };

function projectedHeight(object: THREE.Object3D, camera: THREE.Camera): number {
  object.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const center = object.getWorldPosition(new THREE.Vector3());
  const radius = (object as THREE.Mesh).scale.y;
  const top = center
    .clone()
    .add(new THREE.Vector3(0, radius, 0))
    .project(camera).y;
  const bottom = center
    .clone()
    .add(new THREE.Vector3(0, -radius, 0))
    .project(camera).y;
  return Math.abs(top - bottom) * (compact.height / 2);
}

describe('twinDrop place scene', () => {
  it('shows two clamped steel weights, opens at t > 0, fits both falls, and stays in budget', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = null;
    const scene = buildTwinDropScene(kit, {
      place: testPlace('field'),
      hA: 8,
      hB: 15,
      mA: 1,
      mB: 2,
      locale: 'en',
      read: () => current,
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, compact);
    const sphereA = kit.scene.getObjectByName('steel-weight-A-sphere');
    const sphereB = kit.scene.getObjectByName('steel-weight-B-sphere');
    expect(frame.fits).toBe(true);
    expect(projectedHeight(sphereA as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(30);
    expect(projectedHeight(sphereB as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(30);
    expect(kit.scene.getObjectByName('release-clamp-A')).toBeDefined();
    expect(kit.scene.getObjectByName('release-clamp-B')).toBeDefined();
    expect(kit.scene.getObjectByName('release-cord-A')?.visible).toBe(true);
    expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    expect(
      placeLabelAreaShare(
        scene,
        [0, 0, 1],
        ['h_A = 8 m', 'h_B = 15 m'],
        compact,
        PLACE_VIEW_INSETS,
      ),
    ).toBeLessThanOrEqual(0.15);

    const before = kit.scene.children.length;
    current = new Float64Array([0, 0, 0, 0, 1, 1]);
    scene.setTime?.(2);
    expect(kit.scene.children.length).toBe(before);
    expect(scene.state().released).toBe(true);
    expect(kit.scene.getObjectByName('release-cord-A')?.visible).toBe(false);
    expect(scene.state().yA).toBeCloseTo(0.04, 12);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });
});
