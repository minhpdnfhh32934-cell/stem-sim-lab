/** Shared, static-geometry Newton apparatus and allocation-free time updates. */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addMovingArrow } from './arrow';
import { addMovingLine } from './movingLine';
import { enterPlace, type Place } from './place';
import { Parts } from './props';
import {
  addCourseTimer,
  addMarks,
  addTrack,
  boundsPoints,
  DYNAMICS_CART,
  makeCart,
  setTimerOnce,
  surface,
  type CartDimensions,
} from './dynamicsProps';
import { cartWidth, contactTime, stateAt, thirdLawInput } from '../thirdlaw/model';
import { TL, runLength } from '../thirdlaw/engine';
import { cargoArrival } from '../incline/cargoTow/variants';
import { coastingArrival } from '../incline/coastingCart/variants';

export type DynamicsMode = 'coastingCart' | 'cargoTow' | 'springLauncher';

export interface DynamicsBuildOptions {
  mode: DynamicsMode;
  params: Record<string, number>;
  place: Place | null;
  read: () => Float64Array | null;
  formatDistance: (value: number) => string;
  formatTime: (value: number) => string;
}

function fallbackGround(kit: SceneKit, xMin: number, xMax: number): void {
  const ground = kit.mesh(
    kit.shared('dynamics-ground-box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--border'), { roughness: 0.9 }),
  );
  ground.name = 'dynamics-ground';
  ground.scale.set(xMax - xMin, 0.02, 2.3);
  ground.position.set((xMin + xMax) / 2, -0.012, 0);
  ground.receiveShadow = true;
}

function sceneBounds(points: Vec3[], centerX: number, xSpan: number): Bio3DScene['bounds'] {
  return {
    center: [centerX, 0.72, 0],
    radius: Math.max(1.2, xSpan / 2),
    points,
  };
}

function smallCartDimensions(mass: number): CartDimensions {
  const length = cartWidth(mass);
  return {
    length,
    width: length * 0.72,
    bodyHeight: length * 0.3,
    wheelRadius: length * 0.15,
    wheelWidth: length * 0.11,
    wheelBase: length * 0.64,
  };
}

function buildCartCourse(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  const p = o.params;
  const length = p.length ?? 20;
  const cargo = o.mode === 'cargoTow';
  const arrival = cargo ? cargoArrival(p) : coastingArrival(p);
  const xMin = -0.5;
  const finishX = length + DYNAMICS_CART.length / 2;
  const xMax = length + (cargo ? 1.8 : 1.25);
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(20, xMax - xMin + 4),
      shadow: {
        center: [(xMin + xMax) / 2, 0.7, 0],
        radius: Math.max(4, (xMax - xMin) / 2),
      },
    });
  } else fallbackGround(kit, xMin, xMax);
  addTrack(kit, { length: finishX, width: 1.25 });
  const distanceMarks = addMarks(kit, length, o.formatDistance);
  const cart = makeCart(kit, { name: cargo ? 'cargo-cart' : 'coasting-cart', load: cargo });
  const timer = addCourseTimer(kit, [length / 2, 0.92, 0.65]);
  const timerMemo = { shown: false };
  let cable: ReturnType<typeof addMovingLine> | null = null;
  if (cargo) {
    const winchX = length + 1.45;
    const parts = new Parts(kit, kit.scene);
    const winchMaterial = surface(kit, 'paintedSteel');
    parts.box(winchMaterial, [0.54, 0.34, 0.42], [winchX, 0.38, 0]);
    parts.box(surface(kit, 'wood'), [0.68, 0.12, 0.54], [winchX, 0.2, 0]);
    parts.done();
    const drum = kit.mesh(kit.cylinder(20), surface(kit, 'rail'));
    drum.name = 'cargo-winch-drum';
    drum.scale.set(0.14, 0.32, 0.14);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(winchX, 0.52, 0);
    cable = addMovingLine(kit, 2, kit.color('--chart-4'), { name: 'cargo-tow-line' });
  }
  const points = boundsPoints(xMin, xMax, cargo ? 1.8 : 1.5, 0.72);
  const bounds = sceneBounds(points, (xMin + xMax) / 2, xMax - xMin);
  return {
    kit,
    bounds,
    setTime(t) {
      const state = o.read();
      const s = state?.[0] ?? 0;
      cart.place(s + DYNAMICS_CART.length / 2, 0, s);
      if (cable) {
        const winchX = length + 1.45;
        cable.set(0, s + DYNAMICS_CART.length, 0.56, 0);
        cable.set(1, winchX - 0.25, 0.56, 0);
        cable.commit();
      }
      setTimerOnce(timer, t, arrival, o.formatTime, timerMemo);
    },
    state: () => ({
      distanceMarks,
      cartX: cart.group.position.x,
      cableVisible: cable?.line.visible ?? false,
    }),
  };
}

function buildSpringCourse(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  const q = thirdLawInput({ ...o.params, mu: 0 });
  const tEnd = runLength(q);
  const tSpring = contactTime(q);
  const start = stateAt(q, 0);
  const end = stateAt(q, tEnd);
  const xMin = Math.min(start.x1, end.x1) - cartWidth(q.m1) / 2 - 0.15;
  const xMax = Math.max(start.x2, end.x2) + cartWidth(q.m2) / 2 + 0.15;
  if (o.place) {
    enterPlace(kit, o.place, {
      ground: Math.max(8, xMax - xMin + 4),
      shadow: { center: [(xMin + xMax) / 2, 0.45, 0], radius: Math.max(2, (xMax - xMin) / 2) },
    });
  } else fallbackGround(kit, xMin, xMax);
  const track = new Parts(kit, kit.scene);
  const rail = surface(kit, 'rail');
  const sleeper = surface(kit, 'wood');
  track.box(rail, [xMax - xMin, 0.035, 0.055], [(xMin + xMax) / 2, 0.02, -0.22]);
  track.box(rail, [xMax - xMin, 0.035, 0.055], [(xMin + xMax) / 2, 0.02, 0.22]);
  const sleepers = Math.max(3, Math.ceil((xMax - xMin) / 0.18));
  for (let i = 0; i <= sleepers; i++) {
    const x = xMin + ((xMax - xMin) * i) / sleepers;
    track.box(sleeper, [0.035, 0.025, 0.62], [x, 0.012, 0]);
  }
  const latch = surface(kit, 'load');
  track.box(latch, [0.035, 0.12, 0.035], [(start.x1 + start.x2) / 2, 0.09, 0.3]);
  track.box(latch, [0.12, 0.025, 0.035], [(start.x1 + start.x2) / 2 + 0.04, 0.15, 0.3]);
  track.done();

  const dimensions1 = smallCartDimensions(q.m1);
  const dimensions2 = smallCartDimensions(q.m2);
  const platform = makeCart(kit, {
    name: 'spring-launcher-platform',
    dimensions: dimensions1,
    z: 0,
  });
  const toy = makeCart(kit, { name: 'spring-launcher-toy', dimensions: dimensions2, z: 0 });
  const spring = addMovingLine(kit, 19, kit.color('--chart-4'), { name: 'launcher-spring' });
  const force1 = addMovingArrow(kit, {
    radius: 0.008,
    color: kit.color('--chart-3'),
    name: 'launcher-force-platform',
    overlay: o.place !== null,
  });
  const force2 = addMovingArrow(kit, {
    radius: 0.008,
    color: kit.color('--chart-3'),
    name: 'launcher-force-toy',
    overlay: o.place !== null,
  });
  const timer = addCourseTimer(kit, [(xMin + xMax) / 2, 0.92, 0.55]);
  const timerMemo = { shown: false };
  const points = boundsPoints(xMin, xMax, 1.2, 0.42);
  const bounds = sceneBounds(points, (xMin + xMax) / 2, xMax - xMin);
  return {
    kit,
    bounds,
    setTime(t) {
      const state = o.read();
      const x1 = state?.[TL.x1] ?? start.x1;
      const x2 = state?.[TL.x2] ?? start.x2;
      const f = Math.abs(state?.[TL.F12] ?? (t < tSpring ? q.k * q.d : 0));
      platform.place(x1, 0, x1 - start.x1);
      toy.place(x2, 0, x2 - start.x2);
      const from = x1 + dimensions1.length / 2;
      const to = x2 - dimensions2.length / 2;
      for (let i = 0; i < 19; i++) {
        const ratio = i / 18;
        const z = Math.sin(ratio * Math.PI * 14) * 0.022;
        spring.set(i, from + (to - from) * ratio, 0.15 + z, 0);
      }
      spring.commit();
      const arrowScale = 0.22 / Math.max(q.k * q.d, 1e-9);
      force1.set(from, 0.16, 0, -f * arrowScale, 0, 0);
      force2.set(to, 0.16, 0, f * arrowScale, 0, 0);
      setTimerOnce(timer, t, tSpring, o.formatTime, timerMemo);
    },
    state: () => ({
      launcherX: platform.group.position.x,
      toyX: toy.group.position.x,
      springFrom: start.x1 + dimensions1.length / 2,
      springTo: end.x2 - dimensions2.length / 2,
    }),
  };
}

export function buildDynamicsScene(kit: SceneKit, o: DynamicsBuildOptions): Bio3DScene {
  return o.mode === 'springLauncher' ? buildSpringCourse(kit, o) : buildCartCourse(kit, o);
}
