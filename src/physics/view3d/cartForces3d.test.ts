import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { plain, sym } from '../common/symbols';
import { cargoArrival } from '../incline/cargoTow/variants';
import { cargoTow } from '../incline/cargoTow/scenes';
import { coastingArrival } from '../incline/coastingCart/variants';
import { coastingCart } from '../incline/coastingCart/scenes';
import { InclineEngine, IS } from '../incline/engine';
import {
  PLACE_BUDGET,
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  placeLabelOverlaps,
  testPlace,
} from './placeTesting';
import { buildDynamicsScene, type DynamicsMode } from './dynamicsScene';

const ARROWS = {
  pull: 'cart-pull-arrow',
  weight: 'cart-weight-arrow',
  normal: 'cart-normal-arrow',
  velocity: 'cart-velocity-arrow',
} as const;

function at(mode: DynamicsMode, params: Record<string, number>, t: number): Float64Array {
  const lesson = mode === 'cargoTow' ? cargoTow : coastingCart;
  const engine = new InclineEngine();
  engine.reset(lesson.engineParams?.(params) ?? params);
  for (let index = 0; index < Math.ceil(t / engine.dt); index++) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return state;
}

function arrow(scene: THREE.Scene, name: string): THREE.Group | undefined {
  return scene.getObjectByName(name) as THREE.Group | undefined;
}

function length(scene: THREE.Scene, name: string): number {
  const group = arrow(scene, name);
  return group?.children.reduce((value, part) => value + part.scale.y, 0) ?? 0;
}

function symbolLabel(scene: THREE.Scene, name: string): string | undefined {
  const label = scene.getObjectByName(name) as
    (THREE.Object3D & { element?: HTMLElement }) | undefined;
  return label?.element?.textContent ?? undefined;
}

function renderedSymbol(source: string): string {
  return source.replaceAll('_', '');
}

function direction(scene: THREE.Scene, name: string): THREE.Vector3 {
  const group = arrow(scene, name);
  return new THREE.Vector3(0, 1, 0).applyQuaternion(group?.quaternion ?? new THREE.Quaternion());
}

/** Where the arrow starts, from the middle of the cart. */
function startOnCart(scene: THREE.Scene, name: string, mode: DynamicsMode): THREE.Vector3 {
  const cart = scene.getObjectByName(mode === 'cargoTow' ? 'cargo-cart' : 'coasting-cart');
  const from = arrow(scene, name)?.position.clone() ?? new THREE.Vector3(Number.NaN);
  return from.sub(new THREE.Vector3(cart?.position.x ?? Number.NaN, 0, 0));
}

describe('cart force arrows in 3D places', () => {
  it.each([
    ['coastingCart', { ...coastingCart.defaults, m: 5, v0: 0, length: 2, g: 1 }],
    ['coastingCart', { ...coastingCart.defaults, m: 60, v0: 5, length: 8, g: 25 }],
    ['cargoTow', { ...cargoTow.defaults, m: 12, F: 0, length: 2, g: 1 }],
    ['cargoTow', { ...cargoTow.defaults, m: 100, F: 200, length: 6, g: 25 }],
  ] as const)('%s uses engine values at run points and slider ends', (mode, params) => {
    for (const locale of ['vi', 'en'] as const) {
      const { kit, track, start } = testKit();
      let state = at(mode, params, 0);
      const placeId = mode === 'coastingCart' ? 'court' : 'workshop';
      const scene = buildDynamicsScene(kit, {
        mode,
        params,
        place: testPlace(placeId),
        locale,
        read: () => state,
        formatDistance: String,
        formatTime: String,
      });
      const arrival = mode === 'cargoTow' ? cargoArrival(params) : coastingArrival(params);
      const end = arrival ?? 1;
      const runTimes = [0, end / 2, end];
      const mass = params.m;
      const weight = mass * params.g;
      for (const time of runTimes) {
        state = at(mode, params, time);
        scene.setTime?.(time);
        const pull = mode === 'cargoTow' ? params.F : 0;
        const normal = state[IS.N] ?? 0;
        const velocity = state[IS.v] ?? 0;
        const top =
          mode === 'cargoTow' ? Math.sqrt((2 * params.F * params.length) / mass) : params.v0;
        const forces = 0.5 / Math.max(weight, pull);
        const expected = new Map([
          [ARROWS.pull, pull * forces],
          [ARROWS.weight, weight * forces],
          [ARROWS.normal, normal * forces],
          [ARROWS.velocity, (velocity * 0.5) / Math.max(4, top)],
        ]);
        for (const [name, value] of expected) {
          expect(arrow(kit.scene, name)?.visible, `${name} at ${time}`).toBe(value > 1e-9);
          if (value > 1e-9)
            expect(length(kit.scene, name), `${name} length at ${time}`).toBeCloseTo(value, 8);
        }
        for (const name of [ARROWS.pull, ARROWS.weight, ARROWS.normal]) {
          const group = arrow(kit.scene, name);
          const material = (group?.children[0] as THREE.Mesh | undefined)?.material as
            THREE.MeshStandardMaterial | undefined;
          expect(material?.color.getHex(), name).toBe(
            new THREE.Color(kit.color('--chart-3')).getHex(),
          );
        }
        const velocityMaterial = (
          arrow(kit.scene, ARROWS.velocity)?.children[0] as THREE.Mesh | undefined
        )?.material as THREE.MeshStandardMaterial | undefined;
        expect(velocityMaterial?.color.getHex()).toBe(
          new THREE.Color(kit.color('--chart-1')).getHex(),
        );
        expect(direction(kit.scene, ARROWS.weight).y).toBeLessThan(0);
        expect(direction(kit.scene, ARROWS.normal).y).toBeGreaterThan(0);
        if (pull !== 0) expect(direction(kit.scene, ARROWS.pull).x).toBeGreaterThan(0);
        // On the cart, not beside it: the forces of the balance from its middle, the others from its front.
        for (const name of [ARROWS.weight, ARROWS.normal]) {
          const from = startOnCart(kit.scene, name, mode);
          expect(from.x).toBeCloseTo(0, 9);
          expect(from.y).toBeCloseTo(0.45, 9);
        }
        for (const name of [ARROWS.pull, ARROWS.velocity])
          if (arrow(kit.scene, name)?.visible)
            expect(startOnCart(kit.scene, name, mode).x).toBeCloseTo(0.45, 9);
        for (const [name, arrowName] of [
          ['cart-pull-label', ARROWS.pull],
          ['cart-weight-label', ARROWS.weight],
          ['cart-normal-label', ARROWS.normal],
          ['cart-velocity-label', ARROWS.velocity],
        ] as const) {
          const label = kit.scene.getObjectByName(name);
          expect(label?.visible).toBe(arrow(kit.scene, arrowName)?.visible);
        }
        expect(symbolLabel(kit.scene, 'cart-weight-label')).toBe(
          renderedSymbol(plain(sym(locale).weight)),
        );
        expect(symbolLabel(kit.scene, 'cart-normal-label')).toBe('N');
        expect(symbolLabel(kit.scene, 'cart-pull-label')).toBe(
          renderedSymbol(plain(sym(locale).drive)),
        );
        expect(symbolLabel(kit.scene, 'cart-velocity-label')).toBe('v');
        expect(
          placeLabelOverlaps(scene, [0, 0, 1], NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
        ).toEqual([]);
      }
      expect(drawStats(kit.scene).calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(
        (kit.scene.getObjectByName('place-contact-shadows') as THREE.InstancedMesh).count,
      ).toBe(1);
      expectAllFreed(kit, track, start);
    }
  });

  it('shows the whole weight on the plain stage, whose floor is above its tip', () => {
    const { kit, track, start } = testKit();
    buildDynamicsScene(kit, {
      mode: 'cargoTow',
      params: cargoTow.defaults,
      place: null,
      locale: 'vi',
      read: () => at('cargoTow', cargoTow.defaults, 0),
      formatDistance: String,
      formatTime: String,
    });
    const head = arrow(kit.scene, ARROWS.weight)?.children.at(-1) as THREE.Mesh;
    kit.scene.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(head).min.y).toBeLessThan(0);
    expect((head.material as THREE.Material).depthTest).toBe(false);
    expectAllFreed(kit, track, start);
  });
});
