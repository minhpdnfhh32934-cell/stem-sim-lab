import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_VIEW_INSETS,
  PLACE_BUDGET,
  groundBelowHorizonPx,
  placeFrameMetrics,
  placeLabelAreaShare,
  placeLabelOverlaps,
  testPlace,
} from './placeTesting';
import { InclineEngine } from '../incline/engine';
import { cargoTow } from '../incline/cargoTow/scenes';
import { coastingCart } from '../incline/coastingCart/scenes';
import { springLauncher } from '../thirdlaw/springLauncher/scenes';
import { TL, ThirdLawEngine } from '../thirdlaw/engine';
import { cartWidth } from '../thirdlaw/model';
import { buildDynamicsScene, type DynamicsMode } from './dynamicsScene';
import { BASKET_BALL_CENTERS, CARTON_LAYOUT, DYNAMICS_CART, SURFACES } from './dynamicsProps';
import { setTimerOnce, springVisualState, timerReading, towRopeEndpoints } from './dynamicsProps';

const VIEWPORT = NEWTON_STAGE_VIEWPORT;

function paramsFor(mode: DynamicsMode): Record<string, number> {
  if (mode === 'coastingCart') return coastingCart.defaults;
  if (mode === 'cargoTow') return cargoTow.defaults;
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
  const scene = mode === 'cargoTow' ? cargoTow : coastingCart;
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
      });
      scene.setTime?.(mode === 'springLauncher' ? 0.1 : 1.1);

      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], NEWTON_VIEW_INSETS, VIEWPORT);
      const measuredFrame = {
        camera: Number(frame.cameraDistance.toFixed(3)),
        cart: Number(projectedLength(scene, mode).toFixed(2)),
      };
      const measuredExpected = {
        coastingCart: { camera: 5.121, cart: 72.01 },
        cargoTow: { camera: 4.358, cart: 84.31 },
        springLauncher: { camera: 1.616, cart: 64.76 },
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
        coastingCart: { calls: 20, triangles: 23_640, lines: 0 },
        cargoTow: { calls: 27, triangles: 5_440, lines: 0 },
        springLauncher: { calls: 28, triangles: 5_908, lines: 0 },
      }[mode];
      expect(budget).toEqual(measuredBudgets);
      expect(budget.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(budget.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    },
  );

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
        ? { measuredDistances: [3, 6.194], measuredGround: [220, 220, 106.3, 106.3] }
        : { measuredDistances: [3.3, 5.426], measuredGround: [199.4, 199.4, 121.3, 121.3] };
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
