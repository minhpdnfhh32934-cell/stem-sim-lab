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
} from './placeTesting';
import { InclineEngine } from '../incline/engine';
import { cargoTow } from '../incline/cargoTow/scenes';
import { coastingCart } from '../incline/coastingCart/scenes';
import { springLauncher } from '../thirdlaw/springLauncher/scenes';
import { TL, ThirdLawEngine } from '../thirdlaw/engine';
import { cartWidth } from '../thirdlaw/model';
import { buildDynamicsScene, type DynamicsMode } from './dynamicsScene';
import { DYNAMICS_CART } from './dynamicsProps';

const VIEWPORT = { width: 808, height: 385, fov: 50 } as const;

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

describe('Newton apparatus in real places', () => {
  it.each([
    ['coastingCart', 'court'],
    ['cargoTow', 'workshop'],
    ['springLauncher', 'workshop'],
  ] as const)(
    '%s fits 808×385, keeps labels clear, stays within budget, and disposes',
    (mode, placeId) => {
      const { kit, track, start } = testKit('low');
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

      const frame = placeFrameMetrics(scene.bounds, [0, 0, 1], PLACE_VIEW_INSETS, VIEWPORT);
      expect(frame.fits).toBe(true);
      const bodyName =
        mode === 'springLauncher'
          ? 'spring-launcher-platform'
          : mode === 'cargoTow'
            ? 'cargo-cart'
            : 'coasting-cart';
      const body = kit.scene.getObjectByName(bodyName);
      expect(body).toBeDefined();
      const world = body?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
      const length =
        mode === 'springLauncher' ? cartWidth(paramsFor(mode).m1 ?? 1) : DYNAMICS_CART.length;
      const left = new THREE.Vector3(world.x - length / 2, world.y + 0.25, world.z).project(
        frame.camera,
      );
      const right = new THREE.Vector3(world.x + length / 2, world.y + 0.25, world.z).project(
        frame.camera,
      );
      const projectedLength = (Math.abs(right.x - left.x) * VIEWPORT.width) / 2;
      expect(projectedLength, `${mode}: body length at 808×385`).toBeGreaterThanOrEqual(30);

      const marks: string[] = [];
      kit.scene.traverse((object) => {
        if (object.name.startsWith('dynamics-distance-mark-')) marks.push(object.name);
      });
      expect(marks.length).toBe(mode === 'springLauncher' ? 0 : 3);
      expect(placeLabelOverlaps(scene, [0, 0, 1], VIEWPORT, PLACE_VIEW_INSETS)).toEqual([]);
      expect(
        placeLabelAreaShare(scene, [0, 0, 1], [], VIEWPORT, PLACE_VIEW_INSETS),
      ).toBeLessThanOrEqual(0.15);

      const wheel = kit.scene.getObjectByName(`${bodyName}-wheel-1`);
      expect(wheel).toBeDefined();
      const distance = mode === 'springLauncher' ? (state[TL.x1] ?? 0) : (state[0] ?? 0);
      const initial =
        mode === 'springLauncher' ? (stateAtTime(mode, paramsFor(mode), 0)[TL.x1] ?? 0) : 0;
      const radius =
        mode === 'springLauncher'
          ? cartWidth(paramsFor(mode).m1 ?? 1) * 0.15
          : DYNAMICS_CART.wheelRadius;
      expect(wheel?.rotation.z).toBeCloseTo(-(distance - initial) / radius, 8);
      const wheelMesh = wheel?.children.find((child) => child instanceof THREE.Mesh) as
        THREE.Mesh | undefined;
      expect(wheelMesh?.castShadow).toBe(true);
      expect(wheelMesh?.receiveShadow).toBe(true);

      const beforeObjects = objectCount(kit.scene);
      const beforeGeometry = geometryCount(kit.scene);
      for (let frame = 0; frame < 30; frame++) {
        const t = mode === 'springLauncher' ? 0.1 + frame / 240 : 1.1 + frame / 240;
        state = stateAtTime(mode, paramsFor(mode), t);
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
    scene.setTime?.(0);
    expectAllFreed(kit, track, start);
  });
});
