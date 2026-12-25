import * as THREE from 'three';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_VIEW_INSETS,
  PLACE_BUDGET,
  groundBelowHorizonPx,
  insideFixedPart,
  placeFrameMetrics,
  placeLabelAreaShare,
  placeLabelOverlaps,
  testPlace,
} from './placeTesting';
import { InclineEngine, IS } from '../incline/engine';
import { cargoTow } from '../incline/cargoTow/scenes';
import { coastingCart } from '../incline/coastingCart/scenes';
import { dumpBed } from '../incline/dumpBed/scenes';
import { bagSlide } from '../incline/bagSlide/scenes';
import {
  BAG_SIZE,
  bagCourtLength,
  bagStopDistance,
  bagStopTime,
} from '../incline/bagSlide/variants';
import { DUMP_TRUCK_LAYOUT } from '../incline/dumpBed/variants';
import { springLauncher } from '../thirdlaw/springLauncher/scenes';
import { TL, ThirdLawEngine } from '../thirdlaw/engine';
import { cartWidth } from '../thirdlaw/model';
import { fmtQty } from '../common/tex';
import { buildDynamicsScene, type DynamicsMode } from './dynamicsScene';
import { BASKET_BALL_CENTERS, CARTON_LAYOUT, DYNAMICS_CART, SURFACES } from './dynamicsProps';
import { setTimerOnce, springVisualState, timerReading, towRopeEndpoints } from './dynamicsProps';

const VIEWPORT = NEWTON_STAGE_VIEWPORT;

function paramsFor(mode: DynamicsMode): Record<string, number> {
  if (mode === 'coastingCart') return coastingCart.defaults;
  if (mode === 'cargoTow') return cargoTow.defaults;
  if (mode === 'dumpBed') return dumpBed.defaults;
  if (mode === 'bagSlide') return bagSlide.defaults;
  return springLauncher.defaults;
}

function stateAtTime(mode: DynamicsMode, params: Record<string, number>, t: number): Float64Array {
  if (mode === 'springLauncher') {
    const engine = new ThirdLawEngine();
    engine.reset(springLauncher.engineParams?.(params) ?? params);
    engine.writeState(new Float64Array(engine.stateSize), t);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    return state;
  }
  const scene =
    mode === 'cargoTow'
      ? cargoTow
      : mode === 'dumpBed'
        ? dumpBed
        : mode === 'bagSlide'
          ? bagSlide
          : coastingCart;
  const engine = new InclineEngine();
  engine.reset(scene.engineParams?.(params) ?? params);
  for (let i = 0; i < Math.ceil(t / engine.dt); i++) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return state;
}

function objectCount(scene: THREE.Scene): number {
  let count = 0;
  scene.traverse(() => count++);
  return count;
}

function geometryCount(scene: THREE.Scene): number {
  let count = 0;
  scene.traverse((object) => {
    if ('geometry' in object) count++;
  });
  return count;
}

function projectedLength(scene: ReturnType<typeof buildDynamicsScene>, mode: DynamicsMode): number {
  if (mode === 'dumpBed' || mode === 'bagSlide') {
    const name = mode === 'dumpBed' ? 'dump-crate' : 'bag-slide-bag';
    const size = mode === 'dumpBed' ? 0.6 : 0.22;
    const body = scene.kit.scene.getObjectByName(name);
    const world = body?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    const rotation = body?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion();
    const half = new THREE.Vector3(size / 2, 0, 0).applyQuaternion(rotation);
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
    const left = new THREE.Vector3(world.x - half.x, world.y - half.y, world.z - half.z).project(
      frame.camera,
    );
    const right = new THREE.Vector3(world.x + half.x, world.y + half.y, world.z + half.z).project(
      frame.camera,
    );
    return (Math.abs(right.x - left.x) * VIEWPORT.width) / 2;
  }
  const bodyName =
    mode === 'springLauncher'
      ? 'spring-launcher-platform'
      : mode === 'cargoTow'
        ? 'cargo-cart'
        : 'coasting-cart';
  const body = scene.kit.scene.getObjectByName(bodyName);
  const world = body?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  const length =
    mode === 'springLauncher' ? cartWidth(paramsFor(mode).m1 ?? 1) : DYNAMICS_CART.length;
  const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
  const left = new THREE.Vector3(world.x - length / 2, world.y + 0.25, world.z).project(
    frame.camera,
  );
  const right = new THREE.Vector3(world.x + length / 2, world.y + 0.25, world.z).project(
    frame.camera,
  );
  return (Math.abs(right.x - left.x) * VIEWPORT.width) / 2;
}

/** Labels that hide a part of one of the objects: rays through a grid of points of each label. */
function dumpLabelObjectOverlaps(
  scene: ReturnType<typeof buildDynamicsScene>,
  labels: readonly string[],
  objects: readonly string[],
): [string, string][] {
  const { camera } = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
  camera.updateMatrixWorld(true);
  scene.kit.scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const overlaps: [string, string][] = [];
  for (const name of labels) {
    const label = scene.kit.scene.getObjectByName(name) as
      (THREE.Object3D & { element?: HTMLElement }) | undefined;
    if (!label?.visible || !label.element) continue;
    const at = label.getWorldPosition(new THREE.Vector3()).project(camera);
    const width = label.element.textContent.length * 9 + 18;
    for (const object of objects) {
      const target = scene.kit.scene.getObjectByName(object) as THREE.Object3D;
      let hides = false;
      for (let i = 0; i <= 8; i += 1)
        for (let k = 0; k <= 4; k += 1) {
          const dx = ((i / 8 - 0.5) * width * 2) / VIEWPORT.width;
          const dy = ((k / 4 - 0.5) * 26 * 2) / VIEWPORT.height;
          ray.setFromCamera(new THREE.Vector2(at.x + dx, at.y + dy), camera);
          hides ||= ray.intersectObject(target, true).length > 0;
        }
      if (hides) overlaps.push([name, object]);
    }
  }
  return overlaps;
}

describe('Newton apparatus in real places', () => {
  it('keeps the main lesson HUD and Newton HUD insets separate', () => {
    // The throw lessons keep the insets they had before the Newton views (main).
    expect(PLACE_VIEW_INSETS).toEqual({ top: 56, right: 190, bottom: 106, left: 0 });
    expect(NEWTON_VIEW_INSETS).toEqual({ top: 60, right: 0, bottom: 60, left: 0 });
  });

  it('shows arrival at engine rounding error, avoids repeat draws, and clears when scrubbed back', () => {
    const finish = 1;
    const format = (value: number) => `${value.toFixed(2)} s`;
    expect(timerReading(finish - 1e-12, finish, format)).toBe('1.00 s');
    expect(timerReading(finish - 1e-6, finish, format)).toBe('');

    let shown = '';
    const show = vi.fn((text: string) => {
      shown = text;
    });
    const timer = { show, text: () => shown };
    setTimerOnce(timer, finish - 1e-12, finish, format);
    setTimerOnce(timer, finish - 1e-12, finish, format);
    expect(shown).toBe('1.00 s');
    expect(show).toHaveBeenCalledTimes(1);
    setTimerOnce(timer, finish - 1e-6, finish, format);
    setTimerOnce(timer, finish - 1e-6, finish, format);
    expect(shown).toBe('');
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('uses the requested rope anchors at equal heights and makes a horizontal rope in both views', () => {
    const ends = towRopeEndpoints(0.1, 4.65);
    expect(ends.hook[1]).toBe(ends.drum[1]);
    const direction = new THREE.Vector3(
      ends.drum[0] - ends.hook[0],
      ends.drum[1] - ends.hook[1],
      0,
    );
    expect(direction.y).toBe(0);
  });

  it.each([
    ['coastingCart', 'court'],
    ['cargoTow', 'workshop'],
    ['springLauncher', 'workshop'],
  ] as const)(
    '%s fits the production 808×385 view, keeps labels clear, stays within budget, and disposes',
    (mode, placeId) => {
      const { kit, track, start } = testKit('medium');
      let state = stateAtTime(mode, paramsFor(mode), mode === 'springLauncher' ? 0.1 : 1.1);
      const scene = buildDynamicsScene(kit, {
        mode,
        params: paramsFor(mode),
        place: testPlace(placeId),
        read: () => state,
        formatDistance: (value) => `${value.toFixed(1)} m`,
        formatTime: (value) => `${value.toFixed(2)} s`,
        formatAngle: (value) => fmtQty('vi', value, 'deg', 2),
      });
      scene.setTime?.(mode === 'springLauncher' ? 0.1 : 1.1);

      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
      const measuredFrame = {
        camera: Number(frame.cameraDistance.toFixed(3)),
        cart: Number(projectedLength(scene, mode).toFixed(2)),
      };
      const measuredExpected = {
        coastingCart: { camera: 5.193, cart: 71.05 },
        cargoTow: { camera: 4.365, cart: 84.29 },
        springLauncher: { camera: 1.291, cart: 84.2 },
      }[mode];
      expect(measuredFrame).toEqual(measuredExpected);
      expect(frame.fits).toBe(true);
      expect(
        projectedLength(scene, mode),
        `${mode}: body length at 808×385`,
      ).toBeGreaterThanOrEqual(60);
      const ticks = kit.scene.getObjectByName('dynamics-distance-ticks') as
        THREE.InstancedMesh | undefined;
      expect(ticks?.count ?? 0).toBe(mode === 'springLauncher' ? 0 : 3);
      expect(placeLabelOverlaps(scene, [0, 0, 1], VIEWPORT, NEWTON_VIEW_INSETS)).toEqual([]);
      expect(
        placeLabelAreaShare(scene, [0, 0, 1], [], VIEWPORT, NEWTON_VIEW_INSETS),
      ).toBeLessThanOrEqual(0.15);

      const bodyName =
        mode === 'springLauncher'
          ? 'spring-launcher-platform'
          : mode === 'cargoTow'
            ? 'cargo-cart'
            : 'coasting-cart';
      const pivot = kit.scene.getObjectByName(`${bodyName}-wheel-1`);
      expect(pivot).toBeDefined();
      const contactShadows = kit.scene.getObjectByName('place-contact-shadows') as
        THREE.InstancedMesh | undefined;
      expect(contactShadows?.count).toBe(mode === 'springLauncher' ? 2 : 1);
      const distance = mode === 'springLauncher' ? (state[TL.x1] ?? 0) : (state[0] ?? 0);
      const initial =
        mode === 'springLauncher' ? (stateAtTime(mode, paramsFor(mode), 0)[TL.x1] ?? 0) : 0;
      const radius = mode === 'springLauncher' ? 0.016 : DYNAMICS_CART.wheelRadius;
      expect(pivot?.rotation.z).toBeCloseTo(-(distance - initial) / radius, 8);
      const tyreMesh = kit.scene.getObjectByName(`${bodyName}-tyres`) as
        THREE.InstancedMesh | undefined;
      expect(tyreMesh?.castShadow).toBe(true);
      expect(tyreMesh?.receiveShadow).toBe(true);

      const beforeObjects = objectCount(kit.scene);
      const beforeGeometry = geometryCount(kit.scene);
      for (let frameIndex = 0; frameIndex < 30; frameIndex++) {
        const t = mode === 'springLauncher' ? 0.1 + frameIndex / 240 : 1.1 + frameIndex / 240;
        state = stateAtTime(mode, paramsFor(mode), t);
        scene.setTime?.(t);
      }
      expect(objectCount(kit.scene)).toBe(beforeObjects);
      expect(geometryCount(kit.scene)).toBe(beforeGeometry);
      const budget = drawStats(kit.scene);
      const measuredBudgets = {
        coastingCart: { calls: 27, triangles: 23_834, lines: 0 },
        cargoTow: { calls: 36, triangles: 5_698, lines: 0 },
        springLauncher: { calls: 35, triangles: 6_052, lines: 0 },
      }[mode];
      expect(budget).toEqual(measuredBudgets);
      expect(budget.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(budget.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    },
  );

  it.each([
    ['dumpBed', 'field'],
    ['bagSlide', 'court'],
  ] as const)(
    '%s fits the 808×385 place view, keeps the moving arrows, stays within budget, and disposes',
    (mode, placeId) => {
      const params = paramsFor(mode);
      const { kit, track, start } = testKit('medium');
      let state = stateAtTime(mode, params, 0.5);
      const scene = buildDynamicsScene(kit, {
        mode,
        params,
        place: testPlace(placeId),
        read: () => state,
        locale: 'vi',
        formatDistance: (value) => `${value.toFixed(1)} m`,
        formatTime: (value) => `${value.toFixed(2)} s`,
      });
      scene.setTime?.(0.5);

      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
      const measured = {
        camera: Number(frame.cameraDistance.toFixed(3)),
        bodyPx: Number(projectedLength(scene, mode).toFixed(2)),
        ...drawStats(kit.scene),
      };
      const measuredExpected =
        mode === 'dumpBed'
          ? { camera: 4.71, bodyPx: 47.55, calls: 33, triangles: 2728, lines: 10 }
          : { camera: 2.168, bodyPx: 40.36, calls: 16, triangles: 2454, lines: 0 };
      expect(measured).toEqual(measuredExpected);
      if (mode === 'bagSlide')
        expect(
          (kit.scene.getObjectByName('place-contact-shadows') as THREE.InstancedMesh).count,
        ).toBe(1);
      // The truck never moves: one still shadow, under its middle line.
      else expect(kit.scene.getObjectByName('contact-shadow')?.position.z).toBe(0);
      expect(frame.fits).toBe(true);
      if (mode === 'bagSlide') {
        const bagState = scene.state?.() as { timerStandX: number };
        expect(bagState.timerStandX + 0.175).toBeLessThanOrEqual(
          scene.bounds.points?.[2]?.[0] ?? -Infinity,
        );
      }
      expect(projectedLength(scene, mode)).toBeGreaterThanOrEqual(mode === 'dumpBed' ? 40 : 24);
      for (const at of [0, 0.5, 60]) {
        state = stateAtTime(mode, params, at);
        scene.setTime?.(at);
        expect(
          placeLabelOverlaps(scene, [0, 0, 1], VIEWPORT, NEWTON_VIEW_INSETS),
          `labels at ${at} s`,
        ).toEqual([]);
        // The mark of the stop must not give the answer away before the bag has stopped.
        if (mode === 'bagSlide')
          for (const name of ['bag-stop-marker', 'bag-stop-distance'])
            expect(kit.scene.getObjectByName(name)?.visible, name).toBe(at === 60);
      }
      state = stateAtTime(mode, params, 0.5);
      scene.setTime?.(0.5);
      expect(
        placeLabelAreaShare(scene, [0, 0, 1], [], VIEWPORT, NEWTON_VIEW_INSETS),
      ).toBeLessThanOrEqual(0.15);
      const arrowNames =
        mode === 'dumpBed'
          ? ['dump-weight-arrow', 'dump-normal-arrow', 'dump-friction-arrow']
          : ['bag-velocity-arrow', 'bag-friction-arrow'];
      for (const name of arrowNames)
        expect(kit.scene.getObjectByName(name)?.visible, name).toBe(true);
      const beforeObjects = objectCount(kit.scene);
      const beforeGeometry = geometryCount(kit.scene);
      for (let frameIndex = 0; frameIndex < 30; frameIndex++) {
        const t = 0.5 + frameIndex / 240;
        state = stateAtTime(mode, params, t);
        scene.setTime?.(t);
      }
      expect(objectCount(kit.scene)).toBe(beforeObjects);
      expect(geometryCount(kit.scene)).toBe(beforeGeometry);
      const budget = drawStats(kit.scene);
      expect(budget.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(budget.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    },
  );

  it.each([0, 25, 50])(
    'keeps the tipper wheels and crate on their supports at θ = %s°',
    (theta) => {
      const angle = (theta * Math.PI) / 180;
      const params = { ...dumpBed.defaults, theta: angle };
      const { kit, track, start } = testKit('low');
      const state = stateAtTime('dumpBed', params, 0);
      const scene = buildDynamicsScene(kit, {
        mode: 'dumpBed',
        params,
        place: testPlace('field'),
        read: () => state,
        locale: 'vi',
        formatDistance: (value) => `${value} m`,
        formatTime: (value) => `${value} s`,
        formatAngle: (value) => fmtQty('vi', value, 'deg', 2),
      });
      scene.setTime?.(0);
      kit.scene.updateMatrixWorld(true);

      const bed = kit.scene.getObjectByName('dump-bed') as THREE.Group;
      const crate = kit.scene.getObjectByName('dump-crate') as THREE.Group;
      const tyres = kit.scene.getObjectByName('dump-truck-tyres') as THREE.InstancedMesh;
      const bedBoxes = bed.children.find(
        (child) => child instanceof THREE.InstancedMesh,
      ) as THREE.InstancedMesh;
      const crateBoxes = crate.children.find(
        (child) => child instanceof THREE.InstancedMesh,
      ) as THREE.InstancedMesh;
      const floorMatrix = new THREE.Matrix4();
      const crateMatrix = new THREE.Matrix4();
      const floorPosition = new THREE.Vector3();
      const cratePosition = new THREE.Vector3();
      const floorScale = new THREE.Vector3();
      const crateScale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      bedBoxes.getMatrixAt(0, floorMatrix);
      crateBoxes.getMatrixAt(0, crateMatrix);
      floorMatrix.decompose(floorPosition, rotation, floorScale);
      crateMatrix.decompose(cratePosition, rotation, crateScale);
      const tyreMatrix = new THREE.Matrix4();
      const tyrePosition = new THREE.Vector3();
      const tyreScale = new THREE.Vector3();
      tyres.getMatrixAt(0, tyreMatrix);
      tyreMatrix.decompose(tyrePosition, rotation, tyreScale);

      expect(bed.rotation.z).toBeCloseTo(angle, 12);
      expect(tyrePosition.y - tyreScale.x).toBeCloseTo(0, 12);
      expect(crate.position.y + cratePosition.y - crateScale.y / 2).toBeCloseTo(
        floorPosition.y + floorScale.y / 2,
        8,
      );
      const shape = scene.state?.() as {
        tailX: number;
        tailY: number;
        hinge: number[];
        railTopY: number;
        rearAxleX: number;
        frontAxleX: number;
        cabStartX: number;
        cabEndX: number;
        cabBottomY: number;
        cabTopY: number;
        cabWidth: number;
        wheelCenterY: number;
        wheelRadius: number;
        cylinderBetweenAxles: boolean;
        cylinderFoot: number[];
        cylinderAttach: number[];
        cylinderOuterLength: number;
        cylinderInnerLength: number;
      };
      expect(shape.tailX).toBeCloseTo(0.15 - 0.15 * Math.cos(angle), 12);
      expect(shape.tailY).toBeCloseTo(0.9 - 0.15 * Math.sin(angle), 12);
      expect(shape.hinge).toEqual([0.15, 0.9, 0]);
      expect(shape.railTopY).toBe(0.9);
      expect(shape.rearAxleX).toBeCloseTo(0.7, 12);
      expect(shape.frontAxleX).toBeCloseTo(4.35, 12);
      expect(shape.cabStartX).toBeCloseTo(3.55, 12);
      expect(shape.cabEndX).toBeCloseTo(5.15, 12);
      expect(shape.cabBottomY).toBe(shape.railTopY);
      expect(shape.cabTopY - shape.cabBottomY).toBeCloseTo(1.6, 12);
      expect(shape.cabWidth).toBe(2);
      expect(shape.frontAxleX).toBeCloseTo((shape.cabStartX + shape.cabEndX) / 2, 12);
      expect(shape.rearAxleX - shape.hinge[0]!).toBeLessThan(0.6);
      expect(shape.wheelCenterY - shape.wheelRadius).toBe(0);
      expect(shape.cylinderBetweenAxles).toBe(true);

      const chassis = kit.scene.getObjectByName('dump-truck-chassis');
      const cab = kit.scene.getObjectByName('dump-truck-cab');
      const cabShell = kit.scene.getObjectByName('dump-truck-cab-shell');
      const frontAxle = kit.scene.getObjectByName('dump-front-axle');
      const rearAxle = kit.scene.getObjectByName('dump-rear-axle');
      expect(chassis).toBeDefined();
      for (const joined of [cab, bed, frontAxle, rearAxle, tyres])
        expect(joined?.parent).toBe(chassis);
      for (const side of ['left', 'right']) {
        const rail = kit.scene.getObjectByName(`dump-chassis-rail-${side}`);
        expect(rail?.parent).toBe(chassis);
        const railBox = new THREE.Box3().setFromObject(rail ?? kit.scene);
        expect(railBox.min.x).toBeCloseTo(shape.hinge[0]!, 6);
        expect(railBox.max.x).toBeCloseTo(DUMP_TRUCK_LAYOUT.rails.endX, 6);
        expect(railBox.min.y).toBeCloseTo(DUMP_TRUCK_LAYOUT.rails.bottom, 6);
        expect(railBox.max.y).toBeCloseTo(shape.railTopY, 8);
      }
      // The cylinder stands on a cross member: looked at beside it, between the two rails.
      const [footX = NaN, footY = NaN] = shape.cylinderFoot;
      kit.scene.updateMatrixWorld(true);
      const under = new THREE.Raycaster(
        new THREE.Vector3(footX, footY + 0.05, 0.3),
        new THREE.Vector3(0, -1, 0),
        0,
        0.2,
      ).intersectObject(chassis ?? kit.scene);
      expect(under.some((hit) => Math.abs(hit.point.y - shape.railTopY) < 1e-6)).toBe(true);
      const cabBox = new THREE.Box3().setFromObject(cabShell ?? kit.scene);
      expect(cabBox.min.y).toBeCloseTo(shape.cabBottomY, 7);
      expect(cabBox.max.y).toBeCloseTo(shape.cabTopY, 7);
      expect(cabBox.max.z - cabBox.min.z).toBeCloseTo(shape.cabWidth, 7);
      expect(frontAxle?.position.x).toBeCloseTo(shape.cabStartX + 0.8, 12);
      expect(rearAxle?.position.x).toBeCloseTo(shape.rearAxleX, 12);
      expect(cabShell?.parent).toBe(cab);
      expect(kit.scene.getObjectByName('dump-truck-dark-glass')?.parent).toBe(cab);
      expect(kit.scene.getObjectByName('dump-truck-headlights')?.parent).toBe(cab);
      expect(kit.scene.getObjectByName('dump-truck-door-lines')?.parent).toBe(cab);
      expect(kit.scene.getObjectByName('dump-truck-front-bumper')?.parent).toBe(cab);
      expect(kit.scene.getObjectByName('dump-bed-hinge-pin')?.parent).toBe(chassis);
      expect(kit.scene.getObjectByName('dump-hydraulic-sleeve')?.parent).toBe(chassis);
      expect(kit.scene.getObjectByName('dump-hydraulic-rod')?.parent).toBe(chassis);
      // Both side windows and the windscreen lie on the cab's skin; tank and mudguards by the rails.
      for (const name of ['dump-truck-side-windows', 'dump-truck-dark-glass']) {
        const box = new THREE.Box3().setFromObject(kit.scene.getObjectByName(name) ?? kit.scene);
        expect(box.intersectsBox(cabBox), name).toBe(true);
        expect(cabBox.clone().expandByScalar(0.03).containsBox(box), name).toBe(true);
      }
      const railsBox = new THREE.Box3()
        .setFromObject(kit.scene.getObjectByName('dump-chassis-rail-left') ?? kit.scene)
        .union(
          new THREE.Box3().setFromObject(
            kit.scene.getObjectByName('dump-chassis-rail-right') ?? kit.scene,
          ),
        );
      for (const name of ['dump-truck-tank', 'dump-truck-mudguards']) {
        const box = new THREE.Box3().setFromObject(kit.scene.getObjectByName(name) ?? kit.scene);
        expect(box.intersectsBox(railsBox), name).toBe(true);
        expect(box.min.y, name).toBeGreaterThan(0);
      }
      // A name stands beside the arrow it names, and θ in its angle.
      const at = (name: string) =>
        (kit.scene.getObjectByName(name) as THREE.Object3D).getWorldPosition(new THREE.Vector3());
      const middle = crate.localToWorld(new THREE.Vector3(0, 0.3, 0));
      expect(at('dump-weight-label').x).toBeCloseTo(middle.x + 0.2, 6);
      expect(at('dump-weight-label').y).toBeLessThan(middle.y);
      expect(at('dump-normal-label').y).toBeGreaterThan(middle.y);
      expect(at('dump-protractor-label').x).toBeLessThan(DUMP_TRUCK_LAYOUT.cab.startX);
      expect(
        (kit.scene.getObjectByName('dump-truck-headlights') as THREE.InstancedMesh | undefined)
          ?.count,
      ).toBe(2);
      expect(kit.scene.getObjectByName('dump-truck-door-lines')).toBeDefined();
      expect(kit.scene.getObjectByName('dump-truck-front-bumper')).toBeDefined();

      for (let index = 0; index < tyres.count; index++) {
        const matrix = new THREE.Matrix4();
        const center = new THREE.Vector3();
        const scale = new THREE.Vector3();
        tyres.getMatrixAt(index, matrix);
        matrix.decompose(center, new THREE.Quaternion(), scale);
        expect(center.y - scale.x).toBeCloseTo(0, 12);
      }
      expect(
        dumpLabelObjectOverlaps(
          scene,
          [
            'dump-protractor-label',
            'dump-weight-label',
            'dump-normal-label',
            'dump-friction-label',
          ],
          ['dump-crate', 'dump-truck-tyres'],
        ),
      ).toEqual([]);
      const cylinderLength = Math.hypot(
        (shape.cylinderAttach[0] ?? 0) - (shape.cylinderFoot[0] ?? 0),
        (shape.cylinderAttach[1] ?? 0) - (shape.cylinderFoot[1] ?? 0),
        (shape.cylinderAttach[2] ?? 0) - (shape.cylinderFoot[2] ?? 0),
      );
      expect(shape.cylinderOuterLength + shape.cylinderInnerLength).toBeCloseTo(cylinderLength, 12);
      expectAllFreed(kit, track, start);
    },
  );

  it('frames the long bag run to its stopping point and clears its timer on rewind', () => {
    const params = { ...bagSlide.defaults, v0: 5, mu: 0.2, L: 6 };
    const state = bagSlide.exactState?.(params, 0) ?? new Float64Array(6);
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'bagSlide',
      params,
      place: testPlace('court'),
      read: () => state,
      locale: 'vi',
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value.toFixed(2)} s`,
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
    const bagState = scene.state?.() as { timerStandX: number };
    expect(scene.bounds.points?.[2]?.[0]).toBeCloseTo(
      Math.max(params.L + 0.1, bagStopDistance(params) + 0.1, bagState.timerStandX + 0.175),
      12,
    );
    expect(bagCourtLength(params)).toBeGreaterThan(bagStopDistance(params));
    expect(frame.fits).toBe(true);
    const bag = kit.scene.getObjectByName('bag-slide-bag');
    kit.scene.updateMatrixWorld(true);
    const bagBounds = new THREE.Box3().setFromObject(bag ?? kit.scene);
    const bagSize = bagBounds.getSize(new THREE.Vector3());
    expect(bagBounds.min.y).toBeCloseTo(0, 12);
    expect(bagSize.x).toBeCloseTo(BAG_SIZE.length, 2);
    expect(bagSize.y).toBeCloseTo(BAG_SIZE.height, 2);
    expect(bagSize.z).toBeCloseTo(BAG_SIZE.width, 2);
    expect((kit.scene.getObjectByName('bag-stop-marker') as THREE.Mesh).position.x).toBeCloseTo(
      bagStopDistance(params),
      12,
    );
    const target = kit.scene.getObjectByName('bag-target-distance') as THREE.Object3D & {
      element?: HTMLElement;
    };
    expect(target.element?.textContent).toBe('6 m');

    const stop = bagStopTime(params);
    const exact = bagSlide.exactState;
    if (!exact) throw new Error('missing bag exact state');
    let current = exact(params, stop - 1e-6);
    const timerScene = buildDynamicsScene(kit, {
      mode: 'bagSlide',
      params,
      place: null,
      read: () => current,
      locale: 'vi',
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value.toFixed(2)} s`,
    });
    timerScene.setTime?.(stop - 1e-6);
    expect((timerScene.state?.() as { timer: string }).timer).toBe('');
    current = exact(params, stop);
    timerScene.setTime?.(stop);
    expect((timerScene.state?.() as { timer: string }).timer).toBe('2.55 s');
    current = exact(params, stop - 1e-6);
    timerScene.setTime?.(stop - 1e-6);
    expect((timerScene.state?.() as { timer: string }).timer).toBe('');
    expectAllFreed(kit, track, start);
  });

  it('places the bag at the shown moment on every drawn frame, not only when the panels update', () => {
    const params = { ...bagSlide.defaults };
    let time = 0;
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'bagSlide',
      params,
      place: null,
      read: () => bagSlide.exactState?.(params, time) ?? null,
      readTime: () => time,
      formatDistance: String,
      formatTime: String,
    });
    scene.setTime?.(0);
    time = 0.2;
    scene.tick?.(1 / 60);
    const x = bagSlide.exactState?.(params, time)[0] ?? NaN;
    expect(x).toBeGreaterThan(0.5);
    expect(kit.scene.getObjectByName('bag-slide-bag')?.position.x).toBeCloseTo(x, 9);
    expectAllFreed(kit, track, start);
  });

  it('shows the bag at rest once its timer has stopped, whatever the blended state still says', () => {
    const params = { ...bagSlide.defaults, v0: 0.05, mu: 1, g: 25 };
    // Between the engine's first two samples: half way through a step in which the bag stops.
    const blend = new Float64Array(6);
    blend[IS.s] = 2.5e-5;
    blend[IS.v] = 0.02;
    blend[IS.friction] = -10;
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'bagSlide',
      params,
      place: null,
      read: () => blend,
      formatDistance: String,
      formatTime: String,
    });
    scene.setTime?.(0.0025);
    expect(kit.scene.getObjectByName('bag-stop-marker')?.visible).toBe(true);
    for (const name of ['bag-velocity-arrow', 'bag-friction-arrow'])
      expect(kit.scene.getObjectByName(name)?.visible, name).toBe(false);
    expect(kit.scene.getObjectByName('bag-slide-bag')?.position.x).toBe(bagStopDistance(params));
    expectAllFreed(kit, track, start);
  });

  it('shows both bag labels and keeps the true-size bag readable with start, target and stop in view', () => {
    const params = { ...bagSlide.defaults };
    let state = bagSlide.exactState?.(params, 0) ?? new Float64Array(6);
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'bagSlide',
      params,
      place: testPlace('court'),
      read: () => state,
      locale: 'vi',
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value} s`,
    });
    scene.setTime?.(0);
    for (const [name, expected] of [
      ['bag-release-distance', '0 m'],
      ['bag-target-distance', '3 m'],
    ] as const) {
      const label = kit.scene.getObjectByName(name) as
        (THREE.Object3D & { element?: HTMLElement }) | null;
      expect(label?.element?.textContent, name).toBe(expected);
    }
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
    const visible = [0, params.L ?? 3, bagStopDistance(params)].map((x) =>
      new THREE.Vector3(x, 0.05, 0).project(frame.camera),
    );
    expect(
      visible.every((point) => point.x > -1 && point.x < 1 && point.y > -1 && point.y < 1),
    ).toBe(true);
    const atStartPx = projectedLength(scene, 'bagSlide');
    state = bagSlide.exactState?.(params, bagStopTime(params)) ?? state;
    scene.setTime?.(bagStopTime(params));
    const atStopPx = projectedLength(scene, 'bagSlide');
    expect(atStartPx).toBeGreaterThanOrEqual(40);
    expect(atStopPx).toBeGreaterThanOrEqual(40);
    expectAllFreed(kit, track, start);
  });

  it('hides zero arrows for the level stationary crate and a bag released at rest', () => {
    const cases = [
      {
        mode: 'dumpBed' as const,
        params: { ...dumpBed.defaults, theta: 0 },
        names: ['dump-weight-arrow', 'dump-normal-arrow', 'dump-friction-arrow'],
        hidden: ['dump-friction-arrow'],
      },
      {
        mode: 'bagSlide' as const,
        params: { ...bagSlide.defaults, v0: 0 },
        names: ['bag-velocity-arrow', 'bag-friction-arrow'],
        hidden: ['bag-velocity-arrow', 'bag-friction-arrow'],
      },
    ];
    for (const { mode, params, names, hidden } of cases) {
      const { kit, track, start } = testKit('low');
      const state =
        mode === 'dumpBed'
          ? stateAtTime(mode, params, 0)
          : (bagSlide.exactState?.(params, 0) ?? new Float64Array(6));
      const scene = buildDynamicsScene(kit, {
        mode,
        params,
        place: null,
        read: () => state,
        locale: 'vi',
        formatDistance: (value) => `${value} m`,
        formatTime: (value) => `${value} s`,
      });
      scene.setTime?.(0);
      for (const name of names) {
        const arrow = kit.scene.getObjectByName(name);
        expect(arrow, name).toBeDefined();
        expect(arrow?.visible, name).toBe(!hidden.includes(name));
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('has a plain-stage fallback when place assets are unavailable', () => {
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'coastingCart',
      params: coastingCart.defaults,
      place: null,
      read: () => stateAtTime('coastingCart', coastingCart.defaults, 0),
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value} s`,
    });
    expect(kit.scene.getObjectByName('dynamics-ground')).toBeDefined();
    expect(kit.scene.getObjectByName('place-ground')).toBeUndefined();
    for (const name of ['trolley-balls', 'trolley-ball-seams'])
      expect(kit.scene.getObjectByName(name)?.parent?.name, 'rides with the cart').toBe(
        'coasting-cart',
      );
    scene.setTime?.(0);
    expectAllFreed(kit, track, start);
  });

  it.each([
    ['coastingCart', [2, 8]],
    ['cargoTow', [2, 6]],
  ] as const)('%s keeps both slider ends close and the ground below the horizon', (mode, ends) => {
    const measuredDistances: number[] = [];
    const measuredGround: number[] = [];
    for (const length of ends) {
      const params = { ...paramsFor(mode), length };
      const { kit, track, start } = testKit('low');
      const scene = buildDynamicsScene(kit, {
        mode,
        params,
        place: testPlace(mode === 'coastingCart' ? 'court' : 'workshop'),
        read: () => new Float64Array(10),
        formatDistance: (value) => `${value.toFixed(1)} m`,
        formatTime: (value) => `${value.toFixed(2)} s`,
      });
      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
      measuredDistances.push(Number(frame.cameraDistance.toFixed(3)));
      expect(frame.cameraDistance, `${mode} L=${length} camera`).toBeLessThanOrEqual(9);
      for (const x of [0, length]) {
        const ground = groundBelowHorizonPx(
          scene.bounds,
          [0, 0, 1],
          x,
          NEWTON_VIEW_INSETS,
          VIEWPORT,
        );
        measuredGround.push(Number(ground.toFixed(1)));
        expect(ground, `${mode} L=${length} floor at x=${x}`).toBeGreaterThanOrEqual(30);
      }
      expectAllFreed(kit, track, start);
    }
    const measuredExpected =
      mode === 'coastingCart'
        ? { measuredDistances: [3.076, 6.265], measuredGround: [213, 213, 105.1, 105.1] }
        : { measuredDistances: [3.31, 5.434], measuredGround: [197.9, 197.9, 121.1, 121.1] };
    expect({ measuredDistances, measuredGround }).toEqual(measuredExpected);
  });

  it('keeps the box cargo on the deck and aligns the trolley front edge with the course', () => {
    const [baseA, baseB, upper] = CARTON_LAYOUT;
    const extentX = (box: (typeof CARTON_LAYOUT)[number]) =>
      (Math.abs(Math.cos(box.angle)) * box.length + Math.abs(Math.sin(box.angle) * box.width)) / 2;
    expect(baseA.y).toBe(DYNAMICS_CART.deckTop);
    expect(baseB.y).toBe(DYNAMICS_CART.deckTop);
    expect(upper.y).toBeCloseTo(baseA.y + baseA.height, 12);
    expect(baseA.x + extentX(baseA)).toBeLessThan(baseB.x - extentX(baseB));
    expect(Math.max(Math.abs(baseA.z) + 0.17, Math.abs(baseB.z) + 0.15)).toBeLessThan(
      DYNAMICS_CART.width / 2,
    );

    const params = cargoTow.defaults;
    const state = new Float64Array(10);
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'cargoTow',
      params,
      place: testPlace('workshop'),
      read: () => state,
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value} s`,
    });
    scene.setTime?.(0);
    expect((scene.state?.() as { cartFrontX: number }).cartFrontX).toBeCloseTo(0, 12);
    expect((scene.state?.() as { cartRearX: number }).cartRearX).toBeCloseTo(-0.9, 12);
    const tyreMesh = kit.scene.getObjectByName('cargo-cart-tyres') as THREE.InstancedMesh;
    const hubs = kit.scene.getObjectByName('cargo-cart-hubs') as THREE.InstancedMesh;
    const bolts = kit.scene.getObjectByName('cargo-cart-hub-bolts') as THREE.InstancedMesh;
    expect(tyreMesh.count).toBe(4);
    expect(hubs.count).toBe(8);
    expect(bolts.count).toBe(40);
    const rope = kit.scene.getObjectByName('cargo-tow-rope') as THREE.Mesh;
    const thick = new THREE.Box3().setFromObject(rope).getSize(new THREE.Vector3());
    expect(thick.z, 'a rope, not a pipe').toBeLessThan(0.03);
    const ropeAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(rope.quaternion);
    expect(ropeAxis.y).toBeCloseTo(0, 12);
    expect(kit.scene.getObjectByName('cargo-winch-motor')).toBeDefined();
    kit.scene.updateMatrixWorld(true);
    for (let index = 1; index <= 4; index++) {
      const wheel = kit.scene.getObjectByName(`cargo-cart-wheel-${index}`);
      expect(wheel).toBeDefined();
      const center = wheel?.getWorldPosition(new THREE.Vector3());
      expect((center?.y ?? Number.NaN) - DYNAMICS_CART.wheelRadius).toBeCloseTo(0, 12);
    }
    expect((scene.state?.() as { winchX: number }).winchX - 0.25).toBeGreaterThan(0);
    state[0] = params.length ?? 0;
    scene.setTime?.(3);
    expect((scene.state?.() as { cartFrontX: number }).cartFrontX).toBe(params.length);
    expect((scene.state?.() as { winchAngle: number }).winchAngle).toBeCloseTo(
      -(params.length ?? 0) / 0.06,
      10,
    );
    expect((scene.state?.() as { ropeLength: number }).ropeLength).toBeGreaterThan(0.6);
    expect((scene.state?.() as { winchX: number }).winchX - 0.25).toBeGreaterThan(
      (scene.state?.() as { cartFrontX: number }).cartFrontX,
    );
    expect(kit.scene.getObjectByName('cargo-tow-rope')?.visible).toBe(true);
    expect(Object.values(SURFACES).every(({ token }) => !token.startsWith('--chart-'))).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it.each([springLauncher.defaults, { ...springLauncher.defaults, m1: 0.5, m2: 12, k: 2000 }])(
    'launcher m₁ = $m1 kg, m₂ = $m2 kg: the names and colours of 2D, the timer never behind a cart',
    (params) => {
      const { kit, track, start } = testKit('low');
      let state = stateAtTime('springLauncher', params, 0);
      const scene = buildDynamicsScene(kit, {
        mode: 'springLauncher',
        params,
        place: testPlace('workshop'),
        read: () => state,
        locale: 'vi',
        formatDistance: String,
        formatTime: String,
      });
      const { camera } = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
      const named = (name: string) => kit.scene.getObjectByName(name) as THREE.Object3D;
      const written = (id: string) =>
        (named(`spring-launcher-${id}-label`) as CSS2DObject).element.textContent;
      expect(written('platform')).toBe(`Bệ phóng: ${fmtQty('vi', params.m1 ?? 0, 'kg', 3)}`);
      expect(written('toy')).toBe(`Xe đồ chơi: ${fmtQty('vi', params.m2 ?? 0, 'kg', 3)}`);
      for (const [id, token] of [
        ['platform', '--chart-2'],
        ['toy', '--chart-5'],
      ] as const) {
        const colours: string[] = [];
        named(`spring-launcher-${id}`).traverse((o) => {
          const material = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (material?.color) colours.push(material.color.getHexString());
        });
        expect(colours).toContain(new THREE.Color(kit.color(token)).getHexString());
      }
      const { contactTime } = scene.state?.() as { contactTime: number };
      // The timer stands on the bench with all of its foot, clear of the ruler.
      kit.scene.updateMatrixWorld(true);
      const stand = named('timer-screen').parent as THREE.Object3D;
      const foot = new THREE.Vector3();
      for (const x of [-0.13, 0.13])
        for (const z of [-0.08, 0.08]) {
          stand.localToWorld(foot.set(x, -0.01, z));
          expect(insideFixedPart(kit.scene, foot.x, foot.y, foot.z)).toBe(true);
          expect(foot.z).toBeGreaterThan(0.064);
        }
      const screen = named('timer-screen').getWorldPosition(new THREE.Vector3());
      for (const t of [0, 0.5 * contactTime, 0.95 * contactTime, contactTime + 0.2]) {
        state = stateAtTime('springLauncher', params, t);
        scene.setTime?.(t);
        kit.scene.updateMatrixWorld(true);
        const ray = new THREE.Raycaster(
          camera.position,
          screen.clone().sub(camera.position).normalize(),
          0,
          camera.position.distanceTo(screen) - 0.01,
        );
        for (const id of ['platform', 'toy'])
          expect(ray.intersectObject(named(`spring-launcher-${id}`), true)).toEqual([]);
        expect(placeLabelOverlaps(scene, [0, 0, 1], VIEWPORT, NEWTON_VIEW_INSETS)).toEqual([]);
        expect(named('launcher-speed-toy').visible).toBe(t > 0);
      }
      expectAllFreed(kit, track, start);
    },
  );

  it('uses time rather than a stale force sample at separation and after scrubbing', () => {
    const params = springLauncher.defaults;
    let state = stateAtTime('springLauncher', params, 0);
    const { kit, track, start } = testKit('low');
    const scene = buildDynamicsScene(kit, {
      mode: 'springLauncher',
      params,
      place: testPlace('workshop'),
      read: () => state,
      formatDistance: (value) => `${value} m`,
      formatTime: (value) => `${value} s`,
    });
    scene.setTime?.(0);
    const before = scene.state?.() as {
      springLength: number;
      naturalLength: number;
      trackTop: number;
    };
    expect(before.springLength).toBeCloseTo(before.naturalLength - 0.1, 8);
    const contactTime = (scene.state?.() as { contactTime: number }).contactTime;
    const dt = new ThirdLawEngine().dt;
    state = stateAtTime('springLauncher', params, contactTime - 2 * dt);
    scene.setTime?.(contactTime - dt);
    const sampledBefore = scene.state?.() as { springLength: number; forceLength: number };
    expect(sampledBefore.springLength).toBeLessThan(before.naturalLength);
    expect(sampledBefore.forceLength).toBeGreaterThan(0);
    const visual = springVisualState(
      contactTime + dt / 2,
      contactTime,
      before.naturalLength,
      sampledBefore.springLength,
      10,
    );
    expect(visual).toEqual({ springLength: before.naturalLength, force: 0 });
    scene.setTime?.(contactTime + dt / 2);
    const after = scene.state?.() as {
      springLength: number;
      naturalLength: number;
      forceLength: number;
      force1Visible: boolean;
      force2Visible: boolean;
      latchOpen: boolean;
      trackTop: number;
      benchWidth: number;
    };
    expect(after.springLength).toBeCloseTo(after.naturalLength, 7);
    expect(after.forceLength).toBe(0);
    expect(after.force1Visible).toBe(false);
    expect(after.force2Visible).toBe(false);
    expect(after.latchOpen).toBe(true);
    expect(after.benchWidth).toBeGreaterThanOrEqual(1.8);
    const platform = kit.scene.getObjectByName('spring-launcher-platform');
    const wheel = kit.scene.getObjectByName('spring-launcher-platform-wheel-1');
    expect(platform?.position.y).toBe(after.trackTop);
    expect((wheel?.getWorldPosition(new THREE.Vector3()).y ?? 0) - 0.016).toBeCloseTo(
      after.trackTop,
      12,
    );
    scene.setTime?.(contactTime - dt);
    const scrubbed = scene.state?.() as { springLength: number; forceLength: number };
    expect(scrubbed.springLength).toBeLessThan(before.naturalLength);
    expect(scrubbed.forceLength).toBeGreaterThan(0);
    expectAllFreed(kit, track, start);
  });

  it('keeps the balls resting on each other and on the trolley deck', () => {
    const lower = BASKET_BALL_CENTERS.slice(0, 4);
    const upper = BASKET_BALL_CENTERS.slice(4);
    for (const center of lower) expect(center[1] - 0.12).toBeCloseTo(DYNAMICS_CART.deckTop, 12);
    for (const center of upper) {
      const nearest = lower.reduce(
        (best, candidate) => {
          const distance = Math.hypot(center[0] - candidate[0], center[2] - candidate[2]);
          return distance < best.distance ? { candidate, distance } : best;
        },
        { candidate: lower[0]!, distance: Number.POSITIVE_INFINITY },
      );
      expect(Math.hypot(nearest.distance, center[1] - nearest.candidate[1])).toBeCloseTo(0.24, 5);
      expect(center[1] + 0.12).toBeGreaterThan(DYNAMICS_CART.deckTop + 0.38);
    }
  });
});
