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
import { solveTwinDrop } from './model';
import { buildTwinDropScene } from './scene3d';
import { TWIN_DROP_DEFAULTS, TWIN_DROP_ENLARGEMENT, twinDropDrawRadius } from './variants';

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

function labelOverlapsSphere(
  scene: ReturnType<typeof buildTwinDropScene>,
  sphere: THREE.Object3D,
  camera: THREE.Camera,
  lowY: number,
  highY: number,
): string[] {
  scene.kit.scene.updateMatrixWorld(true);
  const center = sphere.getWorldPosition(new THREE.Vector3());
  const radius = (sphere as THREE.Mesh).scale.x;
  const box = new THREE.Box3(
    new THREE.Vector3(center.x - radius, lowY, center.z - radius),
    new THREE.Vector3(center.x + radius, highY, center.z + radius),
  );
  const projected = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ].map((point) => point.project(camera));
  const sphereRect = {
    left: ((Math.min(...projected.map((point) => point.x)) + 1) * compact.width) / 2,
    right: ((Math.max(...projected.map((point) => point.x)) + 1) * compact.width) / 2,
    top: ((1 - Math.max(...projected.map((point) => point.y))) * compact.height) / 2,
    bottom: ((1 - Math.min(...projected.map((point) => point.y))) * compact.height) / 2,
  };
  const overlaps: string[] = [];
  scene.kit.scene.traverse((object) => {
    const label = object as THREE.Object3D & { element?: HTMLElement; center?: THREE.Vector2 };
    if (!label.element || !label.visible) return;
    const point = label.getWorldPosition(new THREE.Vector3()).project(camera);
    const width = label.element.textContent.length * 9 + 18;
    const height = 26;
    const centerX = label.center?.x ?? 0.5;
    const centerY = label.center?.y ?? 0.5;
    const left = ((point.x + 1) * compact.width) / 2 - width * centerX;
    const top = ((1 - point.y) * compact.height) / 2 - height * centerY;
    if (
      left < sphereRect.right &&
      left + width > sphereRect.left &&
      top < sphereRect.bottom &&
      top + height > sphereRect.top
    )
      overlaps.push(label.name || label.element.textContent || 'label');
  });
  return overlaps;
}

describe('twinDrop place scene', () => {
  it('shows steel-sized shots on separate brackets, clears labels from their paths, and freezes event readings', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = null;
    const events = solveTwinDrop({ ...TWIN_DROP_DEFAULTS });
    const scene = buildTwinDropScene(kit, {
      place: testPlace('field'),
      h1: TWIN_DROP_DEFAULTS.h1,
      h2: TWIN_DROP_DEFAULTS.h2,
      m1: TWIN_DROP_DEFAULTS.m1,
      m2: TWIN_DROP_DEFAULTS.m2,
      locale: 'en',
      eventTime1: events.t1,
      eventTime2: events.t2,
      read: () => current,
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, compact);
    const sphere1 = kit.scene.getObjectByName('steel-shot-1-sphere');
    const sphere2 = kit.scene.getObjectByName('steel-shot-2-sphere');
    expect(frame.fits).toBe(true);
    expect(sphere1).toBeDefined();
    expect(sphere2).toBeDefined();
    expect(projectedHeight(sphere1 as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(16);
    expect(projectedHeight(sphere2 as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(16);
    expect(projectedHeight(sphere1 as THREE.Object3D, frame.camera)).toBeLessThan(30);
    expect(projectedHeight(sphere2 as THREE.Object3D, frame.camera)).toBeLessThan(30);
    expect(scene.state().magnification1).toBe(TWIN_DROP_ENLARGEMENT);
    expect(scene.state().magnification2).toBe(TWIN_DROP_ENLARGEMENT);
    expect(scene.state().barY1).toBeCloseTo(
      TWIN_DROP_DEFAULTS.h1 +
        2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m1, TWIN_DROP_ENLARGEMENT) +
        0.24,
      12,
    );
    expect(scene.state().barY2).toBeCloseTo(
      TWIN_DROP_DEFAULTS.h2 +
        2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m2, TWIN_DROP_ENLARGEMENT) +
        0.24,
      12,
    );
    expect(scene.state().barY1).toBeLessThan(scene.state().barY2);
    expect(kit.scene.getObjectByName('release-clamp-1')).toBeDefined();
    expect(kit.scene.getObjectByName('release-clamp-2')).toBeDefined();
    expect(kit.scene.getObjectByName('release-link-1')?.visible).toBe(true);
    expect(scene.state().reading1).toBeNull();
    expect(scene.state().reading2).toBeNull();
    expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    expect(
      placeLabelAreaShare(scene, [0, 0, 1], ['h₁ = 4 m', 'h₂ = 8 m'], compact, PLACE_VIEW_INSETS),
    ).toBeLessThanOrEqual(0.15);

    const before = kit.scene.children.length;
    for (const time of [0, events.t1 / 2, events.t1, events.t2 / 2, events.t2]) {
      current = new Float64Array([
        Math.max(0, TWIN_DROP_DEFAULTS.h1 - 0.5 * TWIN_DROP_DEFAULTS.g * time * time),
        TWIN_DROP_DEFAULTS.g * time,
        Math.max(0, TWIN_DROP_DEFAULTS.h2 - 0.5 * TWIN_DROP_DEFAULTS.g * time * time),
        TWIN_DROP_DEFAULTS.g * time,
        time >= events.t1 ? 1 : 0,
        time >= events.t2 ? 1 : 0,
      ]);
      scene.setTime?.(time);
      expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    }
    expect(
      labelOverlapsSphere(
        scene,
        sphere1 as THREE.Object3D,
        frame.camera,
        0.04,
        TWIN_DROP_DEFAULTS.h1 +
          2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m1, TWIN_DROP_ENLARGEMENT),
      ),
    ).toEqual([]);
    expect(
      labelOverlapsSphere(
        scene,
        sphere2 as THREE.Object3D,
        frame.camera,
        0.04,
        TWIN_DROP_DEFAULTS.h2 +
          2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m2, TWIN_DROP_ENLARGEMENT),
      ),
    ).toEqual([]);
    expect(scene.state().reading1).toBeCloseTo(events.t1, 12);
    expect(scene.state().reading2).toBeCloseTo(events.t2, 12);

    scene.setTime?.(events.t1 - 0.01);
    expect(scene.state().reading1).toBeNull();
    expect(scene.state().reading2).toBeNull();
    scene.setTime?.(events.t1 - 1e-7);
    expect(scene.state().reading1).toBeCloseTo(events.t1, 12);
    expect(scene.state().reading2).toBeNull();
    const open1 = kit.scene.getObjectByName('release-clamp-1')?.position.x;
    const open2 = kit.scene.getObjectByName('release-clamp-2')?.position.x;
    current = new Float64Array([0.001, 0, 0.01, 0, 1, 0]);
    scene.setTime?.(events.t1 + 0.001);
    expect(scene.state().y1).toBeCloseTo(0.04, 12);
    expect(scene.state().released).toBe(true);
    expect(kit.scene.getObjectByName('release-link-1')?.visible).toBe(false);
    expect(kit.scene.getObjectByName('release-clamp-1')?.position.x).toBe(open1);
    expect(kit.scene.getObjectByName('release-clamp-2')?.position.x).toBe(open2);
    expect(kit.scene.children.length).toBe(before);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });
});
