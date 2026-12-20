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
import { buildFallMarkerScene } from './scene3d';
import { FALL_MARKER_HEIGHT } from './variants';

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

describe('fallMarker place scene', () => {
  it('frames the full fall from a side camera and keeps the moving steel sphere at least 30 px high', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = null;
    const scene = buildFallMarkerScene(kit, {
      place: testPlace('field'),
      s: 4,
      mass: 1,
      read: () => current,
      distanceLabels: { height: 'H = 8 m', upper: 's = 4 m', lower: 'H − s = 4 m' },
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, compact);
    const sphere = kit.scene.getObjectByName('fall-marker-sphere');
    expect(frame.fits).toBe(true);
    expect(sphere).toBeDefined();
    expect(projectedHeight(sphere as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(30);
    expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    expect(
      placeLabelAreaShare(
        scene,
        [0, 0, 1],
        ['H = 8 m', 's = 4 m', 'g = 9.81 m/s²'],
        compact,
        PLACE_VIEW_INSETS,
      ),
    ).toBeLessThanOrEqual(0.15);
    const before = kit.scene.children.length;
    current = new Float64Array([0, FALL_MARKER_HEIGHT / 2, 0, -1, 0, -9.81, 0]);
    scene.setTime?.(1);
    expect(kit.scene.children.length).toBe(before);
    expect(scene.state().y).toBeCloseTo(FALL_MARKER_HEIGHT / 2, 12);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });
});
