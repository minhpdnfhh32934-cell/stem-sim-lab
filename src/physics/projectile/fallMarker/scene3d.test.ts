// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { ProjectileEngine, PS } from '@/physics/projectile/engine';
import {
  PLACE_BUDGET,
  PLACE_VIEW_INSETS,
  placeFrameMetrics,
  placeLabelAreaShare,
  placeLabelOverlaps,
  testPlace,
  fallPathHits,
  insideFixedPart,
} from '@/physics/view3d/placeTesting';
import { steelSphereDiameter } from '@/physics/projectile/steelSphere';
import { solveFallMarker } from './model';
import { buildFallMarkerScene } from './scene3d';
import { fallMarker } from './scenes';
import { FALL_MARKER_DEFAULTS, FALL_MARKER_ENLARGEMENT, FALL_MARKER_HEIGHT } from './variants';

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
  scene: ReturnType<typeof buildFallMarkerScene>,
  sphere: THREE.Object3D,
  camera: THREE.Camera,
  lowY?: number,
  highY?: number,
) {
  scene.kit.scene.updateMatrixWorld(true);
  const center = sphere.getWorldPosition(new THREE.Vector3());
  const radius = (sphere as THREE.Mesh).scale.x;
  const box =
    lowY === undefined || highY === undefined
      ? new THREE.Box3().setFromObject(sphere)
      : new THREE.Box3(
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

describe('fallMarker place scene', () => {
  it('uses steel size, a visible band/flag, and labels that stay off the sphere path', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = null;
    const markerTime = solveFallMarker({
      H: FALL_MARKER_HEIGHT,
      s: FALL_MARKER_DEFAULTS.s,
      g: FALL_MARKER_DEFAULTS.g,
    }).tFirst;
    const landingTime = Math.sqrt((2 * FALL_MARKER_HEIGHT) / FALL_MARKER_DEFAULTS.g);
    const scene = buildFallMarkerScene(kit, {
      place: testPlace('field'),
      s: FALL_MARKER_DEFAULTS.s,
      mass: FALL_MARKER_DEFAULTS.m,
      eventTime: markerTime,
      diameter: steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
      locale: 'en',
      read: () => current,
      distanceLabels: { height: 'H = 5 m', upper: 's = 2 m', lower: 'H − s = 3 m' },
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, compact);
    const sphere = kit.scene.getObjectByName('fall-marker-sphere');
    const shadows = kit.scene.getObjectByName('place-contact-shadows') as
      THREE.InstancedMesh | undefined;
    expect(shadows?.count).toBe(1);
    expect(frame.fits).toBe(true);
    expect(sphere).toBeDefined();
    expect(projectedHeight(sphere as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(16);
    expect(projectedHeight(sphere as THREE.Object3D, frame.camera)).toBeLessThan(30);
    expect(scene.state().bandHeight).toBe(0.12);
    expect(scene.state().flagRodLength).toBe(0.5);
    expect(scene.state().flagHeight).toBeGreaterThanOrEqual(0.4);
    const flagArm = kit.scene.getObjectByName('fall-marker-flag-arm') as THREE.Mesh | undefined;
    const flagPole = kit.scene.getObjectByName('fall-marker-flag-pole');
    expect(flagArm?.scale.x).toBe(0.5);
    expect(projectedHeight(flagPole as THREE.Object3D, frame.camera)).toBeGreaterThanOrEqual(12);
    expect(scene.state().releaseBarY).toBeGreaterThan(FALL_MARKER_HEIGHT);
    expect(kit.scene.getObjectByName('fall-marker-release-clamp')).toBeDefined();
    expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    expect(
      placeLabelAreaShare(
        scene,
        [0, 0, 1],
        ['H = 5 m', 's = 2 m', 'g = 9.81 m/s²'],
        compact,
        PLACE_VIEW_INSETS,
      ),
    ).toBeLessThanOrEqual(0.15);

    const before = kit.scene.children.length;
    for (const time of [0, markerTime / 2, markerTime, landingTime * 0.8, landingTime]) {
      const y = Math.max(0, FALL_MARKER_HEIGHT - 0.5 * FALL_MARKER_DEFAULTS.g * time * time);
      current = new Float64Array([
        0,
        y,
        0,
        -FALL_MARKER_DEFAULTS.g * time,
        0,
        -FALL_MARKER_DEFAULTS.g,
        0,
      ]);
      scene.setTime?.(time);
      expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
    }
    expect(
      labelOverlapsSphere(
        scene,
        sphere as THREE.Object3D,
        frame.camera,
        0,
        FALL_MARKER_HEIGHT + steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
      ),
    ).toEqual([]);
    expect(scene.state().markerTime).toBeCloseTo(markerTime, 12);
    scene.setTime?.(markerTime - 0.01);
    expect(scene.state().markerTime).toBeNull();
    scene.setTime?.(markerTime - 1e-7);
    expect(scene.state().markerTime).toBeNull();
    scene.setTime?.(markerTime - markerTime * 5e-10);
    expect(scene.state().markerTime).toBeCloseTo(markerTime, 12);
    scene.setTime?.(markerTime);
    expect(scene.state().markerTime).toBeCloseTo(markerTime, 12);
    scene.setTime?.(0.01);
    const openX = kit.scene.getObjectByName('fall-marker-release-clamp')?.position.x;
    expect(scene.state().released).toBe(true);
    scene.setTime?.(0.02);
    expect(kit.scene.getObjectByName('fall-marker-release-clamp')?.position.x).toBe(openX);
    expect(kit.scene.children.length).toBe(before);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });

  it('hides the flag when the marker is on the ground', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = new Float64Array([0, 0, 0, 0, 0, 0, 0]);
    const events = solveFallMarker({
      H: FALL_MARKER_HEIGHT,
      s: FALL_MARKER_HEIGHT,
      g: FALL_MARKER_DEFAULTS.g,
    });
    const scene = buildFallMarkerScene(kit, {
      place: testPlace('field'),
      s: FALL_MARKER_HEIGHT,
      mass: FALL_MARKER_DEFAULTS.m,
      eventTime: events.tFirst,
      diameter: steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
      locale: 'en',
      read: () => current,
      distanceLabels: { height: 'H = 5 m', upper: null, lower: null },
    });
    const flag = kit.scene.getObjectByName('fall-marker-flag');
    expect(scene.state().markerY).toBe(0);
    expect(flag?.visible).toBe(false);
    scene.setTime?.(events.tFirst - 1e-7);
    expect(scene.state().markerTime).toBeNull();
    current = new Float64Array([0, 0, 0, 0, 0, 0, 1]);
    scene.setTime?.(events.tFirst);
    expect(scene.state().markerTime).toBe(events.tFirst);
    expect(flag?.visible).toBe(false);
    expectAllFreed(kit, track, start);
  });

  it('shows a ground-marker reading from the landed flag at recorded engine finishes across g', () => {
    const gravity = fallMarker.params.find((param) => param.key === 'g');
    if (gravity?.min === undefined || gravity.max === undefined)
      throw new Error('fallMarker gravity slider bounds are missing');
    for (const g of [gravity.min, FALL_MARKER_DEFAULTS.g, gravity.max]) {
      const { kit, track, start } = testKit();
      const events = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: FALL_MARKER_HEIGHT, g });
      const engine = new ProjectileEngine();
      engine.reset({ v0: 0, angle: 0, h0: FALL_MARKER_HEIGHT, g });
      for (let i = 0; i < 10000 && !engine.finished(); i++) engine.step();
      const current = new Float64Array(engine.stateSize);
      engine.readState(current);
      expect(engine.finished()).toBe(true);
      expect(current[PS.landed]).toBe(1);
      if (g === FALL_MARKER_DEFAULTS.g) expect(engine.time()).toBeLessThan(events.tFirst);

      const scene = buildFallMarkerScene(kit, {
        place: testPlace('field'),
        s: FALL_MARKER_HEIGHT,
        mass: FALL_MARKER_DEFAULTS.m,
        eventTime: events.tFirst,
        diameter: steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
        locale: 'en',
        read: () => current,
        distanceLabels: { height: 'H = 5 m', upper: null, lower: null },
      });
      scene.setTime?.(engine.time());
      expect(scene.state().markerTime).toBe(events.tFirst);
      expectAllFreed(kit, track, start);
    }
  });

  it('clears a stale landed reading immediately when time resets to zero', () => {
    const { kit, track, start } = testKit();
    const events = solveFallMarker({
      H: FALL_MARKER_HEIGHT,
      s: FALL_MARKER_HEIGHT,
      g: FALL_MARKER_DEFAULTS.g,
    });
    const current = new Float64Array([
      0,
      0,
      0,
      -Math.sqrt(2 * FALL_MARKER_DEFAULTS.g * FALL_MARKER_HEIGHT),
      0,
      -FALL_MARKER_DEFAULTS.g,
      1,
    ]);
    const scene = buildFallMarkerScene(kit, {
      place: testPlace('field'),
      s: FALL_MARKER_HEIGHT,
      mass: FALL_MARKER_DEFAULTS.m,
      eventTime: events.tFirst,
      diameter: steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
      locale: 'en',
      read: () => current,
      distanceLabels: { height: 'H = 5 m', upper: null, lower: null },
    });

    scene.setTime?.(events.tFirst);
    expect(scene.state().markerTime).toBe(events.tFirst);
    scene.setTime?.(0);
    expect(scene.state().markerTime).toBeNull();
    expectAllFreed(kit, track, start);
  });

  it('moves at every frame, and shows one moment while a reset waits for the engine', () => {
    const { kit, track, start } = testKit();
    const s = 2;
    const eventTime = Math.sqrt((2 * s) / FALL_MARKER_DEFAULTS.g);
    const state = (y: number, landed: number) => {
      const now = new Float64Array(8);
      now[PS.y] = y;
      now[PS.landed] = landed;
      return now;
    };
    let current = state(FALL_MARKER_HEIGHT, 0);
    let at = 0;
    const scene = buildFallMarkerScene(kit, {
      place: null,
      s,
      mass: FALL_MARKER_DEFAULTS.m,
      eventTime,
      diameter: steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT,
      locale: 'en',
      read: () => current,
      readTime: () => at,
      distanceLabels: { height: 'H = 5 m', upper: null, lower: null },
    });
    expect(scene.state().y).toBeCloseTo(FALL_MARKER_HEIGHT, 9);
    current = state(2.5, 0);
    at = 0.7;
    scene.tick?.(1 / 60);
    expect(scene.state().y).toBeCloseTo(2.5, 9);
    // Reset: the page's clock is at 0 already, the frame drawn is still the landed one.
    current = state(0, 1);
    at = 1.01;
    scene.setTime?.(0);
    expect(scene.state().markerTime).toBe(eventTime);
    expectAllFreed(kit, track, start);
  });

  it('lets even the largest shot fall past the flag without touching it', () => {
    for (const mass of [0.01, 4, 20])
      for (const s of [0.5, 2, 4.5]) {
        const { kit } = testKit();
        const diameter = steelSphereDiameter(mass) * FALL_MARKER_ENLARGEMENT;
        buildFallMarkerScene(kit, {
          place: testPlace('field'),
          s,
          mass,
          eventTime: Math.sqrt((2 * s) / 9.81),
          diameter,
          locale: 'en',
          read: () => null,
          distanceLabels: { height: 'H = 5 m', upper: null, lower: null },
        });
        expect(fallPathHits(kit.scene, 0, diameter / 2, 5), `m=${mass} s=${s}`).toEqual([]);
        // The release bar is held by the tower's two right legs.
        const barY = (kit.scene.getObjectByName('fall-marker-release-clamp') as THREE.Object3D)
          .position.y;
        const tower = kit.scene.getObjectByName('place-tower') as THREE.Object3D;
        const size = new THREE.Box3().setFromObject(tower).getSize(new THREE.Vector3());
        for (const leg of [-1, 1])
          expect(
            insideFixedPart(kit.scene, tower.position.x - 0.01, barY, leg * 0.4 * size.z),
            `leg ${leg}, m=${mass}`,
          ).toBe(true);
        // Thin parts slip between rays: measure them exactly (boxes along the axes).
        kit.scene.updateMatrixWorld(true);
        for (const part of ['arm', 'tie', 'pole', 'yellow', 'white']) {
          const mesh = kit.scene.getObjectByName(`fall-marker-flag-${part}`) as THREE.Mesh;
          const box = new THREE.Box3().setFromObject(mesh);
          const nearest = Math.hypot(
            THREE.MathUtils.clamp(0, box.min.x, box.max.x),
            THREE.MathUtils.clamp(0, box.min.z, box.max.z),
          );
          expect(nearest, `${part}, m=${mass}`).toBeGreaterThan(diameter / 2);
        }
      }
  });
});
