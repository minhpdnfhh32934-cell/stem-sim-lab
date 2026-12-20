/** Shared, metre-scaled apparatus for the Newton lesson scenes. */
import * as THREE from 'three';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import { Parts, addTimer } from './props';

/** Rendering surfaces. Their appearance is illustrative; the physics scenes do not use these values. */
export const SURFACES = {
  paintedSteel: { token: '--chart-1', roughness: 0.42, metalness: 0.56 },
  wheel: { token: '--chart-4', roughness: 0.76, metalness: 0.04 },
  wood: { token: '--chart-2', roughness: 0.72, metalness: 0.02 },
  spring: { token: '--place-steel', roughness: 0.3, metalness: 0.74 },
  rail: { token: '--place-steel', roughness: 0.48, metalness: 0.52 },
  load: { token: '--chart-3', roughness: 0.7, metalness: 0.02 },
} as const;

export type DynamicsSurface = keyof typeof SURFACES;

export function surface(kit: SceneKit, name: DynamicsSurface): THREE.MeshStandardMaterial {
  const spec = SURFACES[name];
  return kit.solid(kit.color(spec.token), {
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
}

/** Assumed illustration dimensions (m), pending source/teacher review in DATA_REVIEW.md. */
export const DYNAMICS_CART = {
  length: 1.2,
  width: 0.72,
  bodyHeight: 0.3,
  wheelRadius: 0.16,
  wheelWidth: 0.09,
  wheelBase: 0.82,
} as const;

export interface CartDimensions {
  length: number;
  width: number;
  bodyHeight: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelBase: number;
}

export interface DynamicsCart {
  group: THREE.Group;
  /** Set the cart centre and its accumulated rolling distance; no objects are allocated. */
  place(x: number, z: number, distance: number): void;
}

export function makeCart(
  kit: SceneKit,
  o: { dimensions?: CartDimensions; load?: boolean; name: string; z?: number },
): DynamicsCart {
  const d = o.dimensions ?? DYNAMICS_CART;
  const root = new THREE.Group();
  root.name = o.name;
  root.position.z = o.z ?? 0;
  kit.scene.add(root);

  const parts = new Parts(kit, root);
  const body = surface(kit, 'paintedSteel');
  const finish = surface(kit, 'wood');
  const bodyY = d.wheelRadius + d.bodyHeight * 0.43;
  parts.box(body, [d.length, d.bodyHeight, d.width], [0, bodyY, 0]);
  parts.box(finish, [d.length * 0.42, d.bodyHeight * 0.16, d.width * 0.7], [0, bodyY, 0]);
  if (o.load) {
    const cargo = surface(kit, 'load');
    const cargoLength = d.length * 0.52;
    const cargoHeight = d.bodyHeight * 0.72;
    parts.box(
      cargo,
      [cargoLength, cargoHeight, d.width * 0.72],
      [0, bodyY + d.bodyHeight / 2 + cargoHeight / 2, 0],
    );
  }
  parts.done();

  const wheelMaterial = surface(kit, 'wheel');
  const wheels: THREE.Group[] = [];
  const axle = d.wheelBase / 2;
  const side = Math.max(0, d.width / 2 - d.wheelWidth / 2);
  let wheelIndex = 0;
  for (const x of [-axle, axle])
    for (const z of [-side, side]) {
      const spin = new THREE.Group();
      spin.name = `${o.name}-wheel-${++wheelIndex}`;
      spin.position.set(x, d.wheelRadius, z);
      root.add(spin);
      const wheel = kit.mesh(kit.cylinder(20), wheelMaterial, spin);
      wheel.scale.set(d.wheelRadius, d.wheelWidth, d.wheelRadius);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = wheel.receiveShadow = true;
      wheels.push(spin);
    }
  return {
    group: root,
    place(x, z, distance) {
      root.position.set(x, 0, z);
      const angle = -distance / d.wheelRadius;
      for (const wheel of wheels) wheel.rotation.z = angle;
    },
  };
}

/** Statically batched rail, sleepers and a finish stripe, all in SI world coordinates. */
export function addTrack(kit: SceneKit, o: { length: number; width?: number }): void {
  const width = o.width ?? 1.2;
  const half = width / 2;
  const parts = new Parts(kit, kit.scene);
  const rail = surface(kit, 'rail');
  const tie = surface(kit, 'wood');
  parts.box(rail, [o.length + 1.1, 0.035, 0.055], [o.length / 2, 0.02, -half * 0.56]);
  parts.box(rail, [o.length + 1.1, 0.035, 0.055], [o.length / 2, 0.02, half * 0.56]);
  const count = Math.max(3, Math.min(19, Math.ceil(o.length / 1.2)));
  for (let i = 0; i <= count; i++) {
    const x = (o.length * i) / count;
    parts.box(tie, [0.1, 0.025, width], [x, 0.012, 0]);
  }
  parts.done();

  const lineMaterial = kit.solid(kit.color('--place-ruler'), { roughness: 0.62 });
  const finish = kit.mesh(
    kit.shared('dynamics-finish-box', () => new THREE.BoxGeometry(1, 1, 1)),
    lineMaterial,
  );
  finish.name = 'dynamics-finish-line';
  finish.scale.set(0.035, 0.006, width * 1.25);
  finish.position.set(o.length, 0.043, 0);
  finish.receiveShadow = true;
}

export function addMarks(kit: SceneKit, length: number, fmt: (value: number) => string): number {
  const count = 3;
  for (let i = 1; i <= count; i++) {
    const x = (length * i) / (count + 1);
    const mark = kit.mesh(
      kit.shared('dynamics-mark-box', () => new THREE.BoxGeometry(1, 1, 1)),
      kit.solid(kit.color('--place-ruler')),
    );
    mark.name = `dynamics-distance-mark-${i}`;
    mark.scale.set(0.018, 0.004, 1.05);
    mark.position.set(x, 0.045, 0);
    const label = kit.label(fmt(x), [x, 0.06, 0.72], 'muted');
    label.name = `dynamics-distance-label-${i}`;
  }
  return count;
}

export function addCourseTimer(kit: SceneKit, at: Vec3) {
  return addTimer(kit, kit.scene, at);
}

export function setTimerOnce(
  timer: { show: (text: string) => void },
  time: number,
  finishAt: number | null,
  format: (value: number) => string,
  memo: { shown: boolean },
): void {
  if (finishAt !== null && Number.isFinite(finishAt) && time >= finishAt && !memo.shown) {
    timer.show(format(finishAt));
    memo.shown = true;
  } else if (time <= 0 && memo.shown) {
    timer.show('');
    memo.shown = false;
  }
}

export function boundsPoints(xMin: number, xMax: number, yMax = 1.6, zHalf = 0.65): Vec3[] {
  return [
    [xMin, 0, -zHalf],
    [xMin, yMax, zHalf],
    [xMax, 0, -zHalf],
    [xMax, yMax, zHalf],
  ];
}
