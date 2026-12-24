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
  fallPathHits,
  insideFixedPart,
} from '@/physics/view3d/placeTesting';
import { towerWidth } from '@/physics/view3d/tower';
import { solveTwinDrop } from './model';
import { buildTwinDropScene } from './scene3d';
import {
  TWIN_DROP_3D_PAD_WIDTH,
  TWIN_DROP_DEFAULTS,
  TWIN_DROP_ENLARGEMENT,
  TWIN_DROP_PAD_GAP,
  twinDropDrawRadius,
} from './variants';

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

const clampOf = (scene: THREE.Scene, n: number) =>
  (scene.getObjectByName(`release-clamp-${n}`) as THREE.Object3D).position;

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
    const shadows = kit.scene.getObjectByName('place-contact-shadows') as
      THREE.InstancedMesh | undefined;
    expect(shadows?.count).toBe(2);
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
        0,
        TWIN_DROP_DEFAULTS.h1 +
          2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m1, TWIN_DROP_ENLARGEMENT),
      ),
    ).toEqual([]);
    expect(
      labelOverlapsSphere(
        scene,
        sphere2 as THREE.Object3D,
        frame.camera,
        0,
        TWIN_DROP_DEFAULTS.h2 +
          2 * twinDropDrawRadius(TWIN_DROP_DEFAULTS.m2, TWIN_DROP_ENLARGEMENT),
      ),
    ).toEqual([]);
    expect(scene.state().reading1).toBeCloseTo(events.t1, 12);
    expect(scene.state().reading2).toBeCloseTo(events.t2, 12);

    const beforeFirstLanding = events.t1 - 0.01;
    current = new Float64Array([
      TWIN_DROP_DEFAULTS.h1 - 0.5 * TWIN_DROP_DEFAULTS.g * beforeFirstLanding ** 2,
      TWIN_DROP_DEFAULTS.g * beforeFirstLanding,
      TWIN_DROP_DEFAULTS.h2 - 0.5 * TWIN_DROP_DEFAULTS.g * beforeFirstLanding ** 2,
      TWIN_DROP_DEFAULTS.g * beforeFirstLanding,
      0,
      0,
    ]);
    scene.setTime?.(beforeFirstLanding);
    expect(scene.state().reading1).toBeNull();
    expect(scene.state().reading2).toBeNull();
    scene.setTime?.(events.t1 - 1e-7);
    expect(scene.state().reading1).toBeNull();
    expect(scene.state().reading2).toBeNull();
    current = new Float64Array([0, 0, TWIN_DROP_DEFAULTS.h2, 0, 1, 0]);
    scene.setTime?.(events.t1);
    expect(scene.state().reading1).toBeCloseTo(events.t1, 12);
    expect(scene.state().reading2).toBeNull();
    current = new Float64Array([0, 0, TWIN_DROP_DEFAULTS.h2, 0, 1, 0]);
    scene.setTime?.(events.t1 - 1e-15);
    expect(scene.state().reading1).toBe(events.t1);
    expect(scene.state().reading2).toBeNull();
    const open1 = kit.scene.getObjectByName('release-clamp-1')?.position.x;
    const open2 = kit.scene.getObjectByName('release-clamp-2')?.position.x;
    current = new Float64Array([0.001, 0, 0.01, 0, 1, 0]);
    scene.setTime?.(events.t1 + 0.001);
    expect(scene.state().y1).toBeCloseTo(0.001, 12);
    expect(scene.state().released).toBe(true);
    expect(kit.scene.getObjectByName('release-link-1')?.visible).toBe(false);
    expect(kit.scene.getObjectByName('release-clamp-1')?.position.x).toBe(open1);
    expect(kit.scene.getObjectByName('release-clamp-2')?.position.x).toBe(open2);
    expect(kit.scene.children.length).toBe(before);
    expect(scene.state().reading1).toBe(events.t1);
    current = new Float64Array([0, 0, 0.01, 0, 1, 0]);
    scene.setTime?.(events.t1 + 0.001);
    expect(scene.state().y1).toBe(0);
    expect(scene.state().reading1).toBe(events.t1);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });

  it('keeps both paths clear of labels at the mass and height extremes', () => {
    const cases = [
      { h1: 4, h2: 8, m1: 20, m2: 20 },
      { h1: 200, h2: 200, m1: 20, m2: 20 },
      { h1: 0.1, h2: 0.1, m1: 0.01, m2: 0.01 },
    ];
    for (const values of cases) {
      const { kit, track, start } = testKit();
      let current: Float64Array | null = null;
      const params = { ...values, g: 9.81 };
      const events = solveTwinDrop(params);
      const scene = buildTwinDropScene(kit, {
        place: testPlace('field'),
        ...values,
        locale: 'en',
        eventTime1: events.t1,
        eventTime2: events.t2,
        read: () => current,
      });
      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, compact);
      const sphere1 = kit.scene.getObjectByName('steel-shot-1-sphere');
      const sphere2 = kit.scene.getObjectByName('steel-shot-2-sphere');
      const r1 = twinDropDrawRadius(values.m1, TWIN_DROP_ENLARGEMENT);
      const r2 = twinDropDrawRadius(values.m2, TWIN_DROP_ENLARGEMENT);
      const x1 = sphere1?.getWorldPosition(new THREE.Vector3()).x ?? 0;
      const x2 = sphere2?.getWorldPosition(new THREE.Vector3()).x ?? 0;
      expect(frame.fits).toBe(true);
      expect(Math.abs(x2 - x1)).toBeGreaterThanOrEqual(r1 + r2 + 0.25 - 1e-12);
      expect(Math.abs(x2 - x1)).toBeGreaterThanOrEqual(
        TWIN_DROP_3D_PAD_WIDTH + TWIN_DROP_PAD_GAP - 1e-12,
      );
      for (const time of [0, events.t1 / 2, events.t1, events.t2 / 2, events.t2]) {
        const landed1 = time >= events.t1;
        const landed2 = time >= events.t2;
        current = new Float64Array([
          landed1 ? 0 : values.h1 - 0.5 * params.g * time * time,
          landed1 ? 0 : params.g * time,
          landed2 ? 0 : values.h2 - 0.5 * params.g * time * time,
          landed2 ? 0 : params.g * time,
          landed1 ? 1 : 0,
          landed2 ? 1 : 0,
        ]);
        scene.setTime?.(time);
        expect(placeLabelOverlaps(scene, [0, 0, 1], compact, PLACE_VIEW_INSETS)).toEqual([]);
      }
      expect(
        labelOverlapsSphere(scene, sphere1 as THREE.Object3D, frame.camera, 0, values.h1 + 2 * r1),
      ).toEqual([]);
      expect(
        labelOverlapsSphere(scene, sphere2 as THREE.Object3D, frame.camera, 0, values.h2 + 2 * r2),
      ).toEqual([]);
      expectAllFreed(kit, track, start);
    }
  });

  it('drops a 0.1 m fall onto the pad with the sphere bottom and pad top at y = 0', () => {
    const { kit, track, start } = testKit();
    let current: Float64Array | null = new Float64Array([0.1, 0, 0.1, 0, 0, 0]);
    const values = { h1: 0.1, h2: 0.1, m1: 0.01, m2: 0.01 };
    const params = { ...values, g: 9.81 };
    const events = solveTwinDrop(params);
    const scene = buildTwinDropScene(kit, {
      place: testPlace('field'),
      ...values,
      locale: 'en',
      eventTime1: events.t1,
      eventTime2: events.t2,
      read: () => current,
    });
    const shot = kit.scene.getObjectByName('steel-shot-1');
    const shotCenter = shot?.getWorldPosition(new THREE.Vector3()).y ?? NaN;
    const radius = twinDropDrawRadius(values.m1, TWIN_DROP_ENLARGEMENT);
    expect(scene.state().y1).toBeCloseTo(0.1, 12);
    expect(shotCenter - radius).toBeCloseTo(0.1, 12);

    const padTops: number[] = [];
    kit.scene.traverse((object) => {
      if (!(object instanceof THREE.InstancedMesh)) return;
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        matrix.decompose(position, new THREE.Quaternion(), scale);
        if (
          Math.abs(position.x - 0.15) < 1e-6 &&
          Math.abs(position.y + 0.02) < 1e-6 &&
          Math.abs(scale.x - 1.1) < 1e-6
        )
          padTops.push(position.y + scale.y / 2);
      }
    });
    expect(padTops).toHaveLength(1);
    expect(padTops[0]).toBeCloseTo(0, 12);

    current = new Float64Array([0, 0, 0, 0, 1, 1]);
    scene.setTime?.(events.t1);
    const landedCenter = shot?.getWorldPosition(new THREE.Vector3()).y ?? NaN;
    expect(scene.state().y1).toBe(0);
    expect(landedCenter - radius).toBe(0);
    expectAllFreed(kit, track, start);
  });

  it('clears both stale landed readings immediately when time resets to zero', () => {
    const { kit, track, start } = testKit();
    const values = { ...TWIN_DROP_DEFAULTS };
    const events = solveTwinDrop(values);
    const current = new Float64Array([0, 0, 0, 0, 1, 1]);
    const scene = buildTwinDropScene(kit, {
      place: testPlace('field'),
      h1: values.h1,
      h2: values.h2,
      m1: values.m1,
      m2: values.m2,
      locale: 'en',
      eventTime1: events.t1,
      eventTime2: events.t2,
      read: () => current,
    });

    scene.setTime?.(events.t2);
    expect(scene.state().reading1).toBe(events.t1);
    expect(scene.state().reading2).toBe(events.t2);
    scene.setTime?.(0);
    expect(scene.state().reading1).toBeNull();
    expect(scene.state().reading2).toBeNull();
    expectAllFreed(kit, track, start);
  });

  it('moves at every frame, and shows one moment while a reset waits for the engine', () => {
    const { kit, track, start } = testKit();
    const events = solveTwinDrop({ ...TWIN_DROP_DEFAULTS });
    let current = new Float64Array([4, 0, 8, 0, 0, 0]);
    let at = 0;
    const scene = buildTwinDropScene(kit, {
      place: null,
      ...TWIN_DROP_DEFAULTS,
      locale: 'en',
      eventTime1: events.t1,
      eventTime2: events.t2,
      read: () => current,
      readTime: () => at,
    });
    expect(scene.state()).toMatchObject({ y1: 4, y2: 8, released: false });
    current = new Float64Array([3, 4.4, 7, 4.4, 0, 0]);
    at = 0.45;
    scene.tick?.(1 / 60);
    expect(scene.state().y1).toBeCloseTo(3, 9);
    expect(scene.state().released).toBe(true);
    // Reset: the page's clock is at 0 already, the frame drawn is still the landed one.
    current = new Float64Array([0, 0, 0, 0, 1, 1]);
    at = events.t2;
    scene.setTime?.(0);
    expect(scene.state()).toMatchObject({ released: true, reading1: events.t1 });
    expectAllFreed(kit, track, start);
  });

  it('lets both shots fall past every bar, whichever starts higher', () => {
    for (const [h1, h2] of [
      [8, 4],
      [4, 8],
      [200, 0.5],
    ] as const)
      for (const [m1, m2] of [
        [4, 7],
        [20, 20],
        [0.01, 20],
      ] as const) {
        const { kit } = testKit();
        const events = solveTwinDrop({ ...TWIN_DROP_DEFAULTS, h1, h2, m1, m2 });
        buildTwinDropScene(kit, {
          place: testPlace('field'),
          h1,
          h2,
          m1,
          m2,
          locale: 'en',
          eventTime1: events.t1,
          eventTime2: events.t2,
          read: () => null,
        });
        // Held by the tower's legs, and holding both clamps, shut and open.
        const top = Math.max(...[1, 2].map((n) => clampOf(kit.scene, n).y)) + 0.35;
        for (const n of [1, 2]) {
          const { x, y } = clampOf(kit.scene, n);
          for (const at of [x, x + (n === 1 ? -0.16 : 0.16)])
            expect(insideFixedPart(kit.scene, at, y, 0), `clamp ${n} at ${at}`).toBe(true);
          for (const leg of [-1, 1])
            expect(
              insideFixedPart(kit.scene, -0.82, y, leg * 0.47 * towerWidth(top)),
              `leg ${leg}, bar ${n}, h ${h1}/${h2}`,
            ).toBe(true);
        }
        for (const [n, h] of [
          [1, h1],
          [2, h2],
        ] as const) {
          const sphere = kit.scene.getObjectByName(`steel-shot-${n}-sphere`) as THREE.Mesh;
          const centre = sphere.getWorldPosition(new THREE.Vector3());
          const radius = new THREE.Box3().setFromObject(sphere).getSize(new THREE.Vector3()).x / 2;
          expect(
            fallPathHits(kit.scene, centre.x, radius, h),
            `shot ${n}, h ${h1}/${h2}, m ${m1}/${m2}`,
          ).toEqual([]);
        }
      }
  });
});
