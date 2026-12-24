import * as THREE from 'three';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { vectorScale } from '../render/draw';
import {
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelAreaShare,
  placeLabelOverlaps,
  PLACE_VIEW_INSETS,
  THROW_STAGE_VIEWPORT,
  testPlace,
} from '../view3d/placeTesting';
import { projectile, projectileAt, type ProjectileInput } from './analytic';
import {
  isThrowBallEnlarged,
  throwDotCoverage,
  throwDeliveryIllustrationScale,
  THROW_DELIVERY_SET_HEIGHT_SHARE,
  FREE_FALL_BALL_RADIUS,
  type ThrowDrawingState,
} from './drawing';
import { PS } from './engine';
import { PATH_SEGMENTS, throw3d, visibleDistanceMarks } from './projectile3d';
import { buildThrowScene, SHOT_PUT_DISTANCE_LABEL_LIMIT } from './scene3d';
import { basketRun } from './basketPhysics';
import { LOOK } from '../view3d/place';
import { towerWidth } from '../view3d/tower';
import { throwPlaceCaptionParts } from '../view3d/placeCaptions';
import {
  DELIVERY_DRONE_WIDTH,
  DRONE_BOX,
  DRONE_DROP_DEFAULTS,
  DRONE_LANDING_MAT,
  DRONE_LANDING_MAT_DISTANCE,
  DRONE_LANDING_TOLERANCE,
  BASKET_COURT,
  BASKET_SHOT_DISTANCE,
  BASKETBALL,
  GLASS_MARBLE,
  SHOT_PUT,
  SHOT_PUT_DEFAULTS,
  TABLE_BENCH,
} from './variants';

const oblique: ProjectileInput = { v0: 15, angle: Math.PI / 4, h0: 0, g: 9.8 };
const horizontal: ProjectileInput = { v0: 10, angle: 0, h0: 45, g: 9.8 };
const drop: ProjectileInput = { v0: 0, angle: -Math.PI / 2, h0: 45, g: 9.8 };

const up = (v0: number, h0: number): ProjectileInput => ({ v0, angle: Math.PI / 2, h0, g: 9.8 });

const texts = { H: 'H', L: 'L', v: 'v', a: 'a' };

function state(x: number, y: number, vx: number, vy: number, g: number, landed = 0) {
  const s = new Float64Array(7);
  s[PS.x] = x;
  s[PS.y] = y;
  s[PS.vx] = vx;
  s[PS.vy] = vy;
  s[PS.ay] = -g;
  s[PS.landed] = landed;
  return s;
}

function arrowLength(scene: THREE.Scene, name: string): number {
  const arrow = scene.getObjectByName(name);
  return arrow?.children.reduce((length, part) => length + part.scale.y, 0) ?? NaN;
}

function projectedPixelSize(
  object: THREE.Object3D,
  camera: THREE.Camera,
  width: number,
  height: number,
) {
  const box = projectedScreenBox(object, camera, width, height);
  return { width: box.right - box.left, height: box.bottom - box.top };
}

type ScreenBox = { left: number; top: number; right: number; bottom: number };

function projectedScreenBox(
  object: THREE.Object3D,
  camera: THREE.Camera,
  width: number,
  height: number,
): ScreenBox {
  object.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const point = new THREE.Vector3();
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y])
      for (const z of [bounds.min.z, bounds.max.z]) {
        point.set(x, y, z).project(camera);
        const screenX = ((point.x + 1) / 2) * width;
        const screenY = ((1 - point.y) / 2) * height;
        rect.left = Math.min(rect.left, screenX);
        rect.right = Math.max(rect.right, screenX);
        rect.top = Math.min(rect.top, screenY);
        rect.bottom = Math.max(rect.bottom, screenY);
      }
  return rect;
}

function projectedLabelBox(
  object: THREE.Object3D,
  camera: THREE.Camera,
  width: number,
  height: number,
): ScreenBox {
  const label = object as THREE.Object3D & { element?: HTMLElement; center?: THREE.Vector2 };
  const point = label.getWorldPosition(new THREE.Vector3()).project(camera);
  const text = label.element?.textContent ?? '';
  const tag = label.element?.classList.contains('three-tag') ?? false;
  const labelWidth = text.length * 9 + (tag ? 8 : 18);
  const labelHeight = tag ? 18 : 26;
  const x = ((point.x + 1) / 2) * width;
  const y = ((1 - point.y) / 2) * height;
  const centerX = label.center?.x ?? 0.5;
  const centerY = label.center?.y ?? 0.5;
  return {
    left: x - labelWidth * centerX,
    top: y - labelHeight * centerY,
    right: x + labelWidth * (1 - centerX),
    bottom: y + labelHeight * (1 - centerY),
  };
}

function expectInFreeArea(box: ScreenBox, label: string): void {
  expect(box.left, `${label} left`).toBeGreaterThanOrEqual(PLACE_VIEW_INSETS.left);
  expect(box.right, `${label} right`).toBeLessThanOrEqual(
    THROW_STAGE_VIEWPORT.width - PLACE_VIEW_INSETS.right,
  );
  expect(box.top, `${label} top`).toBeGreaterThanOrEqual(PLACE_VIEW_INSETS.top);
  expect(box.bottom, `${label} bottom`).toBeLessThanOrEqual(
    THROW_STAGE_VIEWPORT.height - PLACE_VIEW_INSETS.bottom,
  );
}

function projectedPointBox(point: [number, number, number], camera: THREE.Camera): ScreenBox {
  const projected = new THREE.Vector3(...point).project(camera);
  const x = ((projected.x + 1) / 2) * THROW_STAGE_VIEWPORT.width;
  const y = ((1 - projected.y) / 2) * THROW_STAGE_VIEWPORT.height;
  const radius = 6;
  return { left: x - radius, top: y - radius, right: x + radius, bottom: y + radius };
}

function lineSegments(line: THREE.Object3D): [THREE.Vector3, THREE.Vector3][] {
  const geometry = (line as THREE.Object3D & { geometry: THREE.BufferGeometry }).geometry;
  const start = geometry.getAttribute('instanceStart');
  const end = geometry.getAttribute('instanceEnd');
  return Array.from({ length: Math.min(start.count, end.count) }, (_, i) => [
    new THREE.Vector3(start.getX(i), start.getY(i), start.getZ(i)),
    new THREE.Vector3(end.getX(i), end.getY(i), end.getZ(i)),
  ]);
}

function expectLightGroundLine(line: THREE.Object3D, color: number): void {
  const material = (
    line as THREE.Object3D & {
      material: THREE.Material & { color: THREE.Color; linewidth: number };
    }
  ).material;
  expect(material.linewidth).toBeGreaterThan(0);
  expect(material.opacity).toBeGreaterThan(0);
  expect(material.color.getHex()).toBe(color);
}

function expectThrowLabelsAndLandingInFreeArea(
  scene: ReturnType<typeof buildThrowScene>,
  camera: THREE.Camera,
  range: number,
): void {
  for (const name of ['throw-label-L', 'throw-label-a', 'throw-label-v', 'throw-label-H']) {
    const label = scene.kit.scene.getObjectByName(name);
    expect(label, `${name} is present`).toBeDefined();
    if (label) expectInFreeArea(projectedLabelBox(label, camera, 808, 425), name);
  }
  const landing: [number, number, number] = [range, 0, 0];
  expectInFreeArea(projectedPointBox(landing, camera), 'landing point');
}

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

describe('throw 3D (pure)', () => {
  it('limits distance labels to three marks spread across the range', () => {
    expect(visibleDistanceMarks([0, 1, 2, 3, 4, 5, 6], 6)).toEqual([1, 3, 5]);
    expect(visibleDistanceMarks([0, 1, 2], 2)).toEqual([1]);
    expect(visibleDistanceMarks([1, 2], 3, 0)).toEqual([]);
    expect(visibleDistanceMarks([0, 1, 2, 3, 4, 5, 6], 6, 3, true)).toEqual([0, 1, 3, 5]);
  });

  it('frames the oblique trajectory across open grass with the production side projection', () => {
    const { kit, track, start } = testKit();
    const inp = { v0: 15, angle: Math.PI / 4, h0: 0, g: 9.8 };
    const scene = buildThrowScene(kit, {
      inp,
      sceneId: 'obliqueProjectile',
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => state(0, 0, inp.v0 * Math.cos(inp.angle), inp.v0 * Math.sin(inp.angle), inp.g),
    });
    const frame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    const path = throw3d(inp).path.map(([x, y]) =>
      new THREE.Vector3(x, y, 0).project(frame.camera),
    );
    const pathLeft = Math.min(...path.map((point) => point.x));
    const pathRight = Math.max(...path.map((point) => point.x));
    expect(frame.fits).toBe(true);
    expect(((pathRight - pathLeft) / 2) * THROW_STAGE_VIEWPORT.width).toBeGreaterThanOrEqual(404);
    expectThrowLabelsAndLandingInFreeArea(scene, frame.camera, projectile(inp).range);
    expect(placeLabelOverlaps(scene, [0, 0, 1], THROW_STAGE_VIEWPORT, PLACE_VIEW_INSETS)).toEqual(
      [],
    );
    for (const point of path) {
      const x = ((point.x + 1) / 2) * THROW_STAGE_VIEWPORT.width;
      const y = ((1 - point.y) / 2) * THROW_STAGE_VIEWPORT.height;
      expectInFreeArea({ left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 }, 'oblique path');
    }
    const photoU = (x: number) => {
      const ray = new THREE.Vector3(x, 0, 0)
        .sub(frame.camera.position)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), LOOK.field);
      const u = Math.atan2(ray.z, ray.x) / (2 * Math.PI) + 0.5;
      return (u + 1) % 1;
    };
    // Read on screenshots of the field photo: the café tables end at u = 0.745, the blue bins and
    // the trees begin at u = 0.892; between them is open grass under an open sky.
    for (const x of [0, ...throw3d(inp).path.map(([px]) => px), projectile(inp).range]) {
      expect(photoU(x), `photo ground at x = ${x}`).toBeGreaterThanOrEqual(0.745);
      expect(photoU(x), `photo ground at x = ${x}`).toBeLessThanOrEqual(0.892);
    }
    const launchLabel = scene.kit.scene.getObjectByName('throw-distance-label-0') as
      (THREE.Object3D & { element?: HTMLElement }) | undefined;
    const landingLabel = scene.kit.scene.getObjectByName('throw-label-L') as
      (THREE.Object3D & { element?: HTMLElement }) | undefined;
    expect(launchLabel?.element?.textContent).toBe('0');
    expect(launchLabel?.element?.classList.contains('three-tag--value')).toBe(true);
    expect(landingLabel?.element?.classList.contains('three-tag--value')).toBe(true);
    const ball = kit.scene.getObjectByName('throw-ball') as THREE.Mesh;
    const ballPixels = projectedPixelSize(ball, frame.camera, 808, 425);
    expect(Math.max(ballPixels.width, ballPixels.height)).toBeGreaterThanOrEqual(10);
    expectAllFreed(kit, track, start);
  });

  it('the dotted path is the closed form, launch to landing', () => {
    for (const inp of [oblique, horizontal, drop]) {
      const T = throw3d(inp);
      const r = projectile(inp);
      expect(T.path).toHaveLength(PATH_SEGMENTS + 1);
      T.path.forEach(([x, y], i) => {
        const p = projectileAt(inp, (r.flightTime * i) / PATH_SEGMENTS);
        expect(x).toBe(p.x);
        expect(y).toBe(p.y);
      });
      const [lx, ly] = T.path.at(-1) ?? [NaN, NaN];
      expect(lx).toBeCloseTo(r.range, 9);
      expect(ly).toBeCloseTo(0, 9);
    }
  });

  it('the 2D picture’s size and arrow scales', () => {
    const T = throw3d(oblique);
    const r = projectile(oblique);
    expect(T.s).toBe(Math.max(Math.abs(r.range), r.maxHeight, 1));
    const vref = Math.max(oblique.v0, Math.sqrt(2 * oblique.g * Math.max(r.maxHeight, 0.1)));
    expect(T.kv).toBe(vectorScale(vref, T.s, 0.22));
    expect(T.ka).toBe(vectorScale(oblique.g, T.s, 0.1));
  });

  it('ground marks: evenly spaced inside the ground, including 0', () => {
    for (const inp of [oblique, horizontal, drop]) {
      const T = throw3d(inp);
      expect(T.ticks).toContain(0);
      for (const x of T.ticks) {
        expect(x).toBeGreaterThanOrEqual(T.xMin - 1e-9);
        expect(x).toBeLessThanOrEqual(T.xMax + 1e-9);
        expect(Math.abs(x / T.tick - Math.round(x / T.tick))).toBeLessThan(1e-9);
      }
    }
  });

  it('ground: past launch and landing, and at least 60 % of the scene wide', () => {
    for (const inp of [oblique, horizontal, drop]) {
      const T = throw3d(inp);
      expect(T.xMin).toBeLessThanOrEqual(Math.min(0, T.r.range) - 0.12 * T.s + 1e-9);
      expect(T.xMax).toBeGreaterThanOrEqual(Math.max(0, T.r.range) + 0.12 * T.s - 1e-9);
      expect(T.xMax - T.xMin).toBeGreaterThanOrEqual(0.6 * T.s - 1e-9);
    }
    // A long throw keeps the old 12 % margins (its picture does not shrink).
    const T = throw3d(oblique);
    expect(T.xMax - T.xMin).toBeCloseTo(Math.abs(T.r.range) + 0.24 * T.s);
  });
});

describe('throw 3D scene', () => {
  it('draws the target mat at the true size that counts, with a flag to find it by', () => {
    const { kit, track, start } = testKit();
    const inp = { ...DRONE_DROP_DEFAULTS, angle: 0 };
    buildThrowScene(kit, {
      inp,
      object: 'parcel',
      sceneId: 'droneDrop',
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => state(0, inp.h0, inp.v0, 0, inp.g),
    });
    const mat = kit.scene.getObjectByName('drone-landing-mat');
    mat?.updateMatrixWorld(true);
    const matBounds = new THREE.Box3().setFromObject(mat!);
    const tolerance = DRONE_LANDING_TOLERANCE;
    expect(matBounds.min.x).toBeCloseTo(DRONE_LANDING_MAT_DISTANCE - tolerance, 8);
    expect(matBounds.max.x).toBeCloseTo(DRONE_LANDING_MAT_DISTANCE + tolerance, 8);
    expectAllFreed(kit, track, start);
  });

  it('keeps the parcel above the drone at release and puts its bottom at the reported y', () => {
    const { kit, track, start } = testKit();
    const inp = { ...DRONE_DROP_DEFAULTS, angle: 0 };
    const result = projectile(inp);
    let current = state(0, inp.h0, inp.v0, 0, inp.g);
    const scene = buildThrowScene(kit, {
      inp,
      object: 'parcel',
      sceneId: 'droneDrop',
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => current,
    });
    const parcel = kit.scene.getObjectByName('throw-parcel');
    const drone = kit.scene.getObjectByName('delivery-drone');
    const mat = kit.scene.getObjectByName('drone-landing-mat');
    scene.setTime?.(0);
    kit.scene.updateMatrixWorld(true);
    expect(
      new THREE.Box3().setFromObject(parcel!).intersectsBox(new THREE.Box3().setFromObject(drone!)),
    ).toBe(false);

    const releaseX = drone!.position.x;
    scene.tick?.(1);
    expect(drone!.position.x).toBe(releaseX);
    scene.setTime?.(0.5);
    expect(drone!.position.x).toBeCloseTo(inp.v0 * 0.5, 12);

    current = state(result.range, 0, 0, -result.impactSpeed, inp.g, 1);
    scene.setTime?.(result.flightTime);
    kit.scene.updateMatrixWorld(true);
    const parcelBounds = new THREE.Box3().setFromObject(parcel!);
    expect(scene.state().y).toBe(0);
    expect(parcelBounds.min.y).toBeCloseTo(scene.state().y, 12);
    expect(mat).toBeInstanceOf(THREE.Mesh);
    expectAllFreed(kit, track, start);
  });

  it('keeps the drone at the interpolated parcel time on each playing frame', () => {
    const { kit, track, start } = testKit();
    const inp = { ...DRONE_DROP_DEFAULTS, angle: 0 };
    let renderTime = 0.0125;
    let current = state(inp.v0 * renderTime, inp.h0, inp.v0, 0, inp.g);
    const readTime = () => renderTime;
    const scene = buildThrowScene(kit, {
      inp,
      object: 'parcel',
      sceneId: 'droneDrop',
      showPath: true,
      texts,
      fmtX: String,
      place: null,
      read: () => current,
      readTime,
    });
    const drone = kit.scene.getObjectByName('delivery-drone');
    const parcel = kit.scene.getObjectByName('throw-parcel');
    // The engine time is 1/60 s, while this frame shows the interpolated state at 0.0125 s.
    scene.setTime?.(1 / 60);
    scene.tick?.(1 / 60);
    expect(parcel?.position.x).toBeCloseTo(inp.v0 * renderTime, 12);
    expect(drone?.position.x).toBeCloseTo(parcel?.position.x ?? NaN, 12);

    // A second animation frame reads the next interpolated state and moves both objects together.
    renderTime = 0.025;
    current = state(inp.v0 * renderTime, inp.h0, inp.v0, 0, inp.g);
    scene.tick?.(1 / 60);
    expect(parcel?.position.x).toBeCloseTo(inp.v0 * renderTime, 12);
    expect(drone?.position.x).toBeCloseTo(parcel?.position.x ?? NaN, 12);
    expectAllFreed(kit, track, start);
  });

  it('frames the free-fall tower at 1366×768 with compact labels', () => {
    const { kit, track, start } = testKit();
    const scene = buildThrowScene(kit, {
      inp: drop,
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => null,
    });
    const frame = placeFrameMetrics(scene.bounds, [0, 0, 1]);
    const labelArea = placeLabelAreaShare(
      scene,
      [0, 0, 1],
      ['v₀ = … m/s, h₀ = … m, g = … m/s²', 't = … s'],
    );
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    expect(scene.kit.scene.getObjectByName('throw-ball')?.receiveShadow).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('frames a readable side-on drone drop without a tower and restores true size up close', () => {
    const { kit, track, start } = testKit();
    const inp = { ...DRONE_DROP_DEFAULTS, angle: 0 };
    let current = state(0, inp.h0, inp.v0, 0, inp.g);
    const scene = buildThrowScene(kit, {
      inp,
      object: 'parcel',
      sceneId: 'droneDrop',
      showPath: true,
      texts: { H: 'h₀ = 15 m', L: 'L = 10,5 m', v: 'v', a: 'a', target: 'Đích' },
      fmtX: String,
      place: testPlace('field'),
      read: () => current,
    });
    const drone = kit.scene.getObjectByName('delivery-drone') as THREE.Group;
    const parcel = kit.scene.getObjectByName('throw-parcel') as THREE.Mesh;
    const mat = kit.scene.getObjectByName('drone-landing-mat') as THREE.Mesh;
    const arms = drone.children.filter((part) => part.name.startsWith('drone-arm-'));
    const rotors = drone.children.filter((part) => part.name.startsWith('drone-rotor-'));
    expect(kit.scene.getObjectByName('place-tower')).toBeUndefined();
    expect(kit.scene.getObjectByName('drone-body')).toBeDefined();
    expect(arms).toHaveLength(4);
    expect(rotors).toHaveLength(4);
    drone.updateMatrixWorld(true);
    const overview = scene.drawingState();
    const droneSize = new THREE.Box3().setFromObject(drone).getSize(new THREE.Vector3());
    expect(droneSize.x).toBeCloseTo(DELIVERY_DRONE_WIDTH * overview.deliverySetScale, 1);
    expect(droneSize.z).toBeCloseTo(DELIVERY_DRONE_WIDTH * overview.deliverySetScale, 1);
    expect(drone.scale.toArray()).toEqual([
      overview.deliverySetScale,
      overview.deliverySetScale,
      overview.deliverySetScale,
    ]);
    expect(parcel.scale.toArray()).toEqual([
      DRONE_BOX.width * overview.deliverySetScale,
      DRONE_BOX.height * overview.deliverySetScale,
      DRONE_BOX.depth * overview.deliverySetScale,
    ]);
    // Only the drone and the parcel are drawn larger: the mat's width decides a hit.
    expect(mat.scale.toArray()).toEqual([
      DRONE_LANDING_MAT.width,
      DRONE_LANDING_MAT.thickness,
      DRONE_LANDING_MAT.depth,
    ]);
    expect(overview).toMatchObject({ cameraMode: 'overview' });
    expect(overview.deliverySetScale).toBeGreaterThan(1);
    expect(overview.deliverySetScale).toBeCloseTo(
      throwDeliveryIllustrationScale(DRONE_BOX.height, throw3d(inp).s, 'overview', 0),
    );
    expect(overview.deliverySetScale).toBeCloseTo(
      Math.max(1, (throw3d(inp).s * THROW_DELIVERY_SET_HEIGHT_SHARE) / DRONE_BOX.height),
    );
    expect(mat.position.x).toBeCloseTo(DRONE_LANDING_MAT_DISTANCE, 12);
    expect(scene.bounds.points).toContainEqual([0, inp.h0, 0]);
    expect(scene.bounds.points).toContainEqual([scene.state().x + projectile(inp).range, 0, 0]);
    const frame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expect(frame.fits).toBe(true);
    expectThrowLabelsAndLandingInFreeArea(scene, frame.camera, projectile(inp).range);
    const dronePixels = projectedPixelSize(drone, frame.camera, 808, 425);
    const parcelPixels = projectedPixelSize(parcel, frame.camera, 808, 425);
    const matPixels = projectedPixelSize(mat, frame.camera, 808, 425);
    expect(Math.max(dronePixels.width, dronePixels.height)).toBeGreaterThanOrEqual(12);
    expect(parcelPixels.height).toBeGreaterThanOrEqual(14);
    // At its true 1 m the mat is small; the flag beside it is what is found first.
    expect(matPixels.width).toBeGreaterThanOrEqual(8);
    const cameraForward = frame.camera.getWorldDirection(new THREE.Vector3());
    expect(cameraForward.x).toBeCloseTo(0, 9);

    const captionParts = throwPlaceCaptionParts({
      tower: kit.scene.getObjectByName('place-tower') !== undefined,
      enlargedBall: false,
      enlargedDeliverySet: overview.deliverySetScale > 1,
      velocityArrow: kit.scene.getObjectByName('throw-v')?.visible ?? false,
      accelerationArrow: kit.scene.getObjectByName('throw-a')?.visible ?? false,
      drone: kit.scene.getObjectByName('delivery-drone') !== undefined,
      parcel: kit.scene.getObjectByName('throw-parcel') !== undefined,
      landingMat: kit.scene.getObjectByName('drone-landing-mat') !== undefined,
    });
    expect(captionParts).toEqual([
      'enlargedDeliverySet',
      'velocityArrow',
      'accelerationArrow',
      'drone',
      'parcel',
      'landingMat',
    ]);
    expect(captionParts).not.toContain('tower');
    expect(captionParts.filter((part) => part === 'enlargedDeliverySet')).toHaveLength(1);
    for (const [part, name] of [
      ['tower', 'place-tower'],
      ['drone', 'delivery-drone'],
      ['parcel', 'throw-parcel'],
      ['landingMat', 'drone-landing-mat'],
    ] as const)
      expect(captionParts.includes(part)).toBe(kit.scene.getObjectByName(name) !== undefined);

    const landing = projectile(inp);
    current = state(landing.range, 0, inp.v0, -Math.sqrt(2 * inp.g * inp.h0), inp.g, 1);
    scene.setTime?.(landing.flightTime);
    const endFrame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expectThrowLabelsAndLandingInFreeArea(scene, endFrame.camera, landing.range);
    const rangeTag = kit.scene.getObjectByName('throw-label-L');
    expect(rangeTag?.position.y).toBeLessThan(0);
    expect(
      overlaps(
        projectedLabelBox(rangeTag!, endFrame.camera, 808, 425),
        projectedScreenBox(mat, endFrame.camera, 808, 425),
      ),
    ).toBe(false);
    expect(
      overlaps(
        projectedLabelBox(rangeTag!, endFrame.camera, 808, 425),
        projectedScreenBox(parcel, endFrame.camera, 808, 425),
      ),
    ).toBe(false);
    scene.setTime?.(1.5);
    expect(drone.position.x).toBeCloseTo(inp.v0 * 1.5, 10);
    expect(drone.position.y).toBeCloseTo(
      inp.h0 + (DRONE_BOX.height + 0.055) * overview.deliverySetScale,
      10,
    );
    scene.setCameraMode?.('follow', 8);
    expect(scene.drawingState()).toMatchObject({
      cameraMode: 'follow',
      deliverySetScale: 1,
    });
    expect(parcel.scale.toArray()).toEqual([DRONE_BOX.width, DRONE_BOX.height, DRONE_BOX.depth]);
    expect(drone.position.y).toBeCloseTo(inp.h0 + DRONE_BOX.height + 0.055, 10);
    expect(mat.scale.toArray()).toEqual([
      DRONE_LANDING_MAT.width,
      DRONE_LANDING_MAT.thickness,
      DRONE_LANDING_MAT.depth,
    ]);
    drone.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(drone).getSize(new THREE.Vector3()).x).toBeCloseTo(
      DELIVERY_DRONE_WIDTH,
      1,
    );
    const closeCaptionParts = throwPlaceCaptionParts({
      tower: false,
      enlargedBall: false,
      enlargedDeliverySet: scene.drawingState().deliverySetScale > 1,
      velocityArrow: true,
      accelerationArrow: true,
      drone: true,
      parcel: true,
      landingMat: true,
    });
    expect(closeCaptionParts).not.toContain('enlargedDeliverySet');
    expectAllFreed(kit, track, start);
  });

  it('frames a readable side-on marble, table edge, path and ruler at 808×425', () => {
    const { kit, track, start } = testKit();
    const inp = { v0: 2, angle: 0, h0: 0.8, g: 9.8 };
    let current = state(0, inp.h0, inp.v0, 0, inp.g);
    const scene = buildThrowScene(kit, {
      inp,
      object: 'marble',
      sceneId: 'tableEdge',
      showPath: true,
      texts: { ...texts, L: 'L = 0,8081 m' },
      fmtX: String,
      place: testPlace('workshop'),
      read: () => current,
    });
    const ruler = kit.scene.getObjectByName('ruler');
    const marble = kit.scene.getObjectByName('throw-ball') as THREE.Mesh;
    const frame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expect(frame.fits).toBe(true);
    expectThrowLabelsAndLandingInFreeArea(scene, frame.camera, projectile(inp).range);
    expect(ruler?.position.toArray()).toEqual([0.75, 0.006, 0]);
    expect(marble.scale.x).toBeCloseTo(0.008 * scene.drawingState().ballScale, 10);
    expect(scene.drawingState().ballScale).toBeGreaterThan(1);
    expect(projectedPixelSize(marble, frame.camera, 808, 425).width).toBeGreaterThanOrEqual(12);
    ruler?.updateWorldMatrix(true, true);
    const rulerBounds = ruler ? new THREE.Box3().setFromObject(ruler) : new THREE.Box3();
    expect(rulerBounds.min.x).toBeCloseTo(0, 6);
    expect(rulerBounds.max.x).toBeCloseTo(1.5, 6);
    expect(projectedPixelSize(ruler!, frame.camera, 808, 425).width).toBeGreaterThanOrEqual(100);
    const landing = new THREE.Vector3(projectile(inp).range, 0, 0).project(frame.camera);
    const rulerStart = new THREE.Vector3(0, 0.006, 0).project(frame.camera);
    const rulerEnd = new THREE.Vector3(1.5, 0.006, 0).project(frame.camera);
    expect(landing.x).toBeGreaterThanOrEqual(Math.min(rulerStart.x, rulerEnd.x));
    expect(landing.x).toBeLessThanOrEqual(Math.max(rulerStart.x, rulerEnd.x));
    expect(Math.abs(landing.y - rulerStart.y)).toBeLessThan(0.01);
    expect(scene.bounds.points).toContainEqual([
      -TABLE_BENCH.width,
      inp.h0 - GLASS_MARBLE.diameter / 2,
      TABLE_BENCH.depth / 2,
    ]);
    expect(scene.bounds.points).toContainEqual([0, inp.h0, 0]);
    expect(scene.bounds.points).toContainEqual([projectile(inp).range, 0, 0]);
    const marbleCaptionParts = throwPlaceCaptionParts({
      tower: kit.scene.getObjectByName('place-tower') !== undefined,
      enlargedBall: false,
      enlargedMarble: scene.drawingState().ballScale > 1,
      velocityArrow: kit.scene.getObjectByName('throw-v')?.visible ?? false,
      accelerationArrow: kit.scene.getObjectByName('throw-a')?.visible ?? false,
      bench: kit.scene.getObjectByName('workshop-bench') !== undefined,
      floorRuler: ruler !== undefined,
    });
    expect(marbleCaptionParts).toContain('enlargedMarble');
    expect(marbleCaptionParts).not.toContain('enlargedBall');
    expect(marbleCaptionParts).not.toContain('tower');

    current = state(projectile(inp).range, 0, inp.v0, -Math.sqrt(2 * inp.g * inp.h0), inp.g, 1);
    scene.setTime?.(projectile(inp).flightTime);
    const labelOverlaps = placeLabelOverlaps(
      scene,
      [0, 0, 1],
      THROW_STAGE_VIEWPORT,
      PLACE_VIEW_INSETS,
    );
    expect(
      labelOverlaps.filter(([a, b]) =>
        [a, b].every((name) => ['throw-label-a', 'throw-label-v', 'throw-label-L'].includes(name)),
      ),
    ).toEqual([]);
    const endFrame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expectThrowLabelsAndLandingInFreeArea(scene, endFrame.camera, projectile(inp).range);
    const lTag = kit.scene.getObjectByName('throw-label-L');
    const aTag = kit.scene.getObjectByName('throw-label-a');
    const vTag = kit.scene.getObjectByName('throw-label-v');
    const lBox = projectedLabelBox(lTag!, endFrame.camera, 808, 425);
    const marbleBox = projectedScreenBox(marble, endFrame.camera, 808, 425);
    const aBox = projectedLabelBox(aTag!, endFrame.camera, 808, 425);
    const vBox = projectedLabelBox(vTag!, endFrame.camera, 808, 425);
    expect(lTag?.position.y).toBeLessThan(0);
    expect(overlaps(lBox, marbleBox)).toBe(false);
    expect(overlaps(aBox, vBox)).toBe(false);
    expect(overlaps(aBox, lBox)).toBe(false);
    expect(overlaps(vBox, lBox)).toBe(false);
    expect(overlaps(aBox, marbleBox)).toBe(false);
    expect(overlaps(vBox, marbleBox)).toBe(false);
    const scale = throw3d(inp);
    const currentX = current[PS.x] ?? 0;
    const currentVx = current[PS.vx] ?? 0;
    const currentVy = current[PS.vy] ?? 0;
    const currentAx = current[PS.ax] ?? 0;
    const currentAy = current[PS.ay] ?? 0;
    expect(vTag?.position.x).toBeCloseTo(currentX + currentVx * scale.kv, 10);
    expect(vTag?.position.y).toBeCloseTo(marble.position.y + currentVy * scale.kv, 10);
    expect(aTag?.position.x).toBeCloseTo(currentX - 0.05 * scale.s + currentAx * scale.ka, 10);
    expect(aTag?.position.y).toBeCloseTo(marble.position.y + currentAy * scale.ka, 10);
    scene.setCameraMode?.('follow', 8);
    expect(marble.scale.x).toBeCloseTo(0.008, 10);
    expect(scene.drawingState().ballScale).toBe(1);
    expect(
      throwPlaceCaptionParts({
        tower: false,
        enlargedBall: false,
        enlargedMarble: scene.drawingState().ballScale > 1,
        velocityArrow: true,
        accelerationArrow: true,
        bench: true,
        floorRuler: true,
      }),
    ).not.toContain('enlargedMarble');
    expectAllFreed(kit, track, start);
  });

  it('puts the ball where the engine is and frees everything', () => {
    const { kit, track, start } = testKit();
    let s = state(5, 3, 10.6, 2, 9.8);
    const sc = buildThrowScene(kit, {
      inp: oblique,
      showPath: true,
      texts,
      fmtX: String,
      place: null,
      read: () => s,
    });
    expect(sc.state()).toEqual({
      x: 5,
      y: 3,
      vx: 10.6,
      vy: 2,
      landed: false,
      path: PATH_SEGMENTS + 1,
    });
    expect(kit.scene.getObjectByName('throw-ball')?.position.toArray()).toEqual([5, 3, 0]);
    s = state(22.96, 0, 10.6, -10.6, 9.8, 1);
    sc.setTime?.(0);
    expect(sc.state()).toMatchObject({ x: 22.96, y: 0, landed: true });
    expect(kit.scene.getObjectByName('throw-ball')?.position.toArray()).toEqual([22.96, 0, 0]);
    expectAllFreed(kit, track, start);
  });

  it('no predicted path once the learner intervened (as in 2D)', () => {
    const { kit, track, start } = testKit();
    const sc = buildThrowScene(kit, {
      inp: horizontal,
      showPath: false,
      texts,
      fmtX: String,
      place: null,
      read: () => state(0, 45, 10, 0, 9.8),
    });
    expect(sc.state().path).toBe(0);
    expect(kit.scene.getObjectByName('throw-path')).toBeUndefined();
    expectAllFreed(kit, track, start);
  });

  it('a velocity of zero hides its arrow (dropped from rest)', () => {
    const { kit, track, start } = testKit();
    buildThrowScene(kit, {
      inp: drop,
      showPath: true,
      texts: { ...texts, L: null },
      fmtX: String,
      place: null,
      read: () => state(0, 45, 0, 0, 9.8),
    });
    expect(kit.scene.getObjectByName('throw-v')?.visible).toBe(false);
    expect(kit.scene.getObjectByName('throw-a')?.visible).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('sizes only the follow drawing to its window and preserves the vector ratio', () => {
    const { kit, track, start } = testKit();
    const renderState = state(0, 45, 12, -20, 9.8);
    const sc = buildThrowScene(kit, {
      inp: drop,
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => renderState,
    });
    const ball = kit.scene.getObjectByName('throw-ball');
    const dots = kit.scene.getObjectByName('throw-path') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const dotScale = () => {
      dots.getMatrixAt(0, matrix);
      return new THREE.Vector3().setFromMatrixScale(matrix).x;
    };
    const vArrow = kit.scene.getObjectByName('throw-v');
    const overview = {
      ballRadius: ball?.scale.x ?? NaN,
      dotScale: dotScale(),
      velocity: arrowLength(kit.scene, 'throw-v'),
      acceleration: arrowLength(kit.scene, 'throw-a'),
      shaftRadius: vArrow?.children[0]?.scale.x ?? NaN,
    };
    const overviewRatio = overview.velocity / overview.acceleration;
    const viewHeight = 8;

    sc.setCameraMode?.('follow', viewHeight);
    const follow = {
      ballRadius: ball?.scale.x ?? NaN,
      dotScale: dotScale(),
      velocity: arrowLength(kit.scene, 'throw-v'),
      acceleration: arrowLength(kit.scene, 'throw-a'),
      shaftRadius: vArrow?.children[0]?.scale.x ?? NaN,
    };
    expect(follow.ballRadius).toBeLessThan(overview.ballRadius);
    expect(follow.ballRadius).toBeCloseTo(Math.min(overview.ballRadius, viewHeight * 0.02));
    expect(follow.dotScale).toBeLessThan(overview.dotScale);
    expect(follow.dotScale).toBeCloseTo(Math.min(overview.dotScale, viewHeight * 0.005));
    expect((2 * follow.ballRadius) / follow.dotScale).toBeGreaterThanOrEqual(6);
    expect(Math.max(follow.velocity, follow.acceleration)).toBeLessThanOrEqual(viewHeight / 3);
    expect(follow.shaftRadius).toBeLessThan(overview.shaftRadius);
    expect(follow.shaftRadius).toBeLessThanOrEqual(viewHeight * 0.0025);
    expect(follow.velocity / follow.acceleration).toBeCloseTo(overviewRatio, 9);
    expect(sc.state()).toMatchObject({ x: 0, y: 45, vx: 12, vy: -20 });

    sc.setCameraMode?.('overview');
    expect(ball?.scale.x).toBe(overview.ballRadius);
    expect(dotScale()).toBe(overview.dotScale);
    expect(arrowLength(kit.scene, 'throw-v')).toBe(overview.velocity);
    expect(arrowLength(kit.scene, 'throw-a')).toBe(overview.acceleration);
    expectAllFreed(kit, track, start);
  });

  it('keeps one arrow scale for a whole fall in the close view', () => {
    const { kit, track, start } = testKit();
    let renderState = state(0, 45, 0, 0, 9.8);
    const sc = buildThrowScene(kit, {
      inp: drop,
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => renderState,
    });
    sc.setCameraMode?.('follow', 8);
    const at = (speed: number) => {
      renderState = state(0, 45 - (speed * speed) / 19.6, 0, -speed, 9.8);
      sc.tick?.(1 / 60);
      return [arrowLength(kit.scene, 'throw-v'), arrowLength(kit.scene, 'throw-a')] as const;
    };
    const [slowV, slowA] = at(10);
    const [fastV, fastA] = at(28);
    // g is constant, and the speed's arrow grows as the speed does.
    expect(fastA).toBeCloseTo(slowA, 9);
    expect(fastV / slowV).toBeCloseTo(2.8, 6);
    expect(fastV).toBeLessThanOrEqual(8 / 3);
    expectAllFreed(kit, track, start);
  });

  it.each([
    ['a fall', drop, {}],
    ['a throw straight up', up(20, 5), {}],
    ['a horizontal throw', horizontal, {}],
    ['a fast horizontal throw', { v0: 30, angle: 0, h0: 20, g: 9.81 }, {}],
    ['the drone drop', { angle: 0, ...DRONE_DROP_DEFAULTS }, { sceneId: 'droneDrop' }],
    ['the marble', { v0: 2, angle: 0, h0: 0.8, g: 9.81 }, { sceneId: 'tableEdge' }],
    ['an oblique throw', oblique, {}],
    ['a steep throw', { v0: 15, angle: 1.2, h0: 0, g: 9.81 }, {}],
    ['the shot', { ...SHOT_PUT_DEFAULTS }, { sceneId: 'shotPut' }],
  ] as const)('keeps the names of v, a, H and L apart during %s', (_name, inp, variant) => {
    const sceneId = 'sceneId' in variant ? variant.sceneId : undefined;
    const { kit } = testKit();
    const r = projectile(inp);
    const now = new Float64Array(7);
    const scene = buildThrowScene(kit, {
      inp,
      ...(sceneId === undefined ? {} : { sceneId }),
      object:
        sceneId === 'droneDrop'
          ? 'parcel'
          : sceneId === 'tableEdge'
            ? 'marble'
            : sceneId === 'shotPut'
              ? 'shot'
              : 'sphere',
      showPath: true,
      texts: { H: 'H = 12,3 m', L: Math.abs(r.vx0) > 1e-9 ? 'L = 12,3 m' : null, v: 'v', a: 'a' },
      fmtX: String,
      place: testPlace(sceneId === 'tableEdge' ? 'workshop' : 'field'),
      read: () => now,
    });
    const names = ['throw-label-v', 'throw-label-a', 'throw-label-H', 'throw-label-L'];
    for (let i = 0; i <= 40; i++) {
      const t = (r.flightTime * i) / 40;
      const at = projectileAt(inp, t);
      now.set(state(at.x, at.y, r.vx0, r.vy0 - inp.g * t, inp.g));
      scene.tick?.(1 / 60);
      expect(
        placeLabelOverlaps(scene, [0, 0, 1], THROW_STAGE_VIEWPORT, PLACE_VIEW_INSETS).filter(
          ([a, b]) => names.includes(a) && names.includes(b),
        ),
        `t = ${i}/40`,
      ).toEqual([]);
    }
  });

  it('writes a clear of the tower at the start of a throw, and of L where the parcel lands', () => {
    // The real chips on the stage: 'a' about 22 px wide, 'L = 10,5 m' 68 px, both 24 px high.
    const px = (scene: ReturnType<typeof buildThrowScene>, p: THREE.Vector3) => {
      const { width, height } = THROW_STAGE_VIEWPORT;
      const { camera } = placeFrameMetrics(
        scene.bounds,
        [0, 0, 1],
        PLACE_VIEW_INSETS,
        THROW_STAGE_VIEWPORT,
      );
      const { x, y } = p.clone().project(camera);
      return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
    };
    const at = (inp: ProjectileInput, t: number, sceneId?: string) => {
      const { kit } = testKit();
      const { x, y } = projectileAt(inp, t);
      const { vx0, vy0 } = projectile(inp);
      const now = state(x, y, vx0, vy0 - inp.g * t, inp.g);
      const scene = buildThrowScene(kit, {
        inp,
        ...(sceneId ? { sceneId, object: 'parcel' as const } : {}),
        showPath: true,
        texts,
        fmtX: String,
        place: testPlace('field'),
        read: () => now,
      });
      const tag = (name: string) => kit.scene.getObjectByName(name) as CSS2DObject;
      return { scene, tag, a: px(scene, tag('throw-label-a').position) };
    };
    for (let t = 0; t <= 1; t += 0.05) {
      const { scene, tag, a } = at(horizontal, t);
      const ball = scene.kit.scene.getObjectByName('throw-ball')?.scale.x ?? NaN;
      const reach = Math.max(0.7 * towerWidth(horizontal.h0), 1.2 * ball);
      const edge = px(scene, new THREE.Vector3(-reach, 40, 0)).x;
      expect(a.x - 22 * tag('throw-label-a').center.x, `t = ${String(t)}`).toBeGreaterThan(
        edge - 3,
      );
    }
    const drone: ProjectileInput = { angle: 0, ...DRONE_DROP_DEFAULTS };
    const { scene, tag, a } = at(drone, projectile(drone).flightTime, 'droneDrop');
    const L = tag('throw-label-L');
    const right = px(scene, L.position).x + 68 * (1 - L.center.x);
    expect(a.x - 22 * tag('throw-label-a').center.x - right).toBeGreaterThan(4);
  });

  it('writes L and H beside the ball, and hides a ground mark the ball comes down on', () => {
    for (const inp of [oblique, horizontal]) {
      const { kit, track, start } = testKit();
      const { r, s } = throw3d(inp);
      let renderState = state(0, inp.h0, 5, 0, inp.g);
      const sc = buildThrowScene(kit, {
        inp,
        showPath: true,
        texts,
        fmtX: String,
        place: null,
        read: () => renderState,
      });
      const L = kit.scene.getObjectByName('throw-label-L') as CSS2DObject;
      expect(L.position.y).toBeLessThan(-0.05 * s);
      expect(L.center.x).toBeGreaterThan(1);
      const marks = kit.scene.children.filter((part) =>
        part.name.startsWith('throw-distance-label-'),
      );
      expect(marks.length).toBeGreaterThan(0);
      const [mark] = marks;
      const x = mark?.position.x ?? NaN;
      renderState = state(x, 0, 5, -5, inp.g);
      sc.tick?.(1 / 60);
      expect(mark?.visible).toBe(false);
      renderState = state(x, r.maxHeight, 5, 0, inp.g);
      sc.tick?.(1 / 60);
      expect(mark?.visible).toBe(true);
      expectAllFreed(kit, track, start);
    }
  });

  it('reports the applied follow radius and arrow visibility for the caption', () => {
    const { kit, track, start } = testKit();
    const threeMetreDrop = { ...drop, h0: 3 };
    let current = state(0, 3, 0, 0, 9.8);
    const reports: ThrowDrawingState[] = [];
    const sc = buildThrowScene(kit, {
      inp: threeMetreDrop,
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => current,
      onDrawingState: (value) => reports.push({ ...value }),
    });
    const ball = kit.scene.getObjectByName('throw-ball');
    expect(ball).toBeDefined();
    expect(reports).toEqual([sc.drawingState()]);
    reports.length = 0;
    sc.setCameraMode?.('follow', 8);
    expect(sc.drawingState().ballRadius).toBe(ball?.scale.x);
    expect(isThrowBallEnlarged(sc.drawingState().ballRadius)).toBe(true);
    expect(
      throwPlaceCaptionParts({
        tower: true,
        enlargedBall: isThrowBallEnlarged(sc.drawingState().ballRadius),
        velocityArrow: false,
        accelerationArrow: sc.drawingState().accelerationArrow,
      }),
    ).toContain('enlargedBall');
    expect(sc.drawingState().accelerationArrow).toBe(true);

    sc.setCameraMode?.('follow', 5);
    expect(sc.drawingState().ballRadius).toBeCloseTo(0.1);
    expect(isThrowBallEnlarged(sc.drawingState().ballRadius)).toBe(true);
    expect(reports).toEqual([sc.drawingState()]);

    current = state(0, 3, 0, 0, 0);
    sc.setTime?.(0);
    expect(sc.drawingState().accelerationArrow).toBe(false);
    expect(
      throwPlaceCaptionParts({
        tower: true,
        enlargedBall: isThrowBallEnlarged(sc.drawingState().ballRadius),
        velocityArrow: false,
        accelerationArrow: sc.drawingState().accelerationArrow,
      }),
    ).not.toContain('accelerationArrow');

    sc.setCameraMode?.('follow', 0.5);
    expect(sc.drawingState().ballRadius).toBeCloseTo(0.01);
    expect(sc.drawingState().ballRadius).toBeLessThan(FREE_FALL_BALL_RADIUS);
    expect(isThrowBallEnlarged(sc.drawingState().ballRadius)).toBe(false);
    expect(reports.at(-1)).toEqual(sc.drawingState());
    expectAllFreed(kit, track, start);
  });

  it('uses the up-and-down caption coverage when the plain stage draws both halves', () => {
    const inp = up(12, 45);
    const coverage = throwDotCoverage({
      showPath: true,
      place: false,
      vertical: true,
      upward: true,
    });
    expect(coverage).toBe('up-and-down');
    expect(throwDotCoverage({ showPath: true, place: true, vertical: true, upward: true })).toBe(
      'down',
    );

    const { kit, track, start } = testKit();
    const sc = buildThrowScene(kit, {
      inp,
      showPath: true,
      pathCoverage: coverage,
      texts,
      fmtX: String,
      place: null,
      read: () => null,
    });
    const dots = kit.scene.getObjectByName('throw-path') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const heights = Array.from({ length: dots.count }, (_, i) => {
      dots.getMatrixAt(i, matrix);
      return matrix.elements[13];
    });
    const changes = heights.slice(1).map((height, i) => height - (heights[i] ?? height));
    expect(dots.count).toBe(PATH_SEGMENTS + 1);
    expect(changes.some((change) => change > 0)).toBe(true);
    expect(changes.some((change) => change < 0)).toBe(true);
    expect(sc.state().path).toBe(dots.count);
    expectAllFreed(kit, track, start);
  });

  it('in a place: equal times between the dots, the ball clear of the tower, within budget', () => {
    const far = { ...horizontal, v0: 25, h0: 10 };
    for (const inp of [
      drop,
      horizontal,
      oblique,
      { ...drop, h0: 200 },
      far,
      up(50, 1),
      up(12, 45),
    ]) {
      const { kit, track, start } = testKit();
      const sc = buildThrowScene(kit, {
        inp,
        showPath: true,
        texts,
        fmtX: String,
        place: testPlace('field'),
        read: () => null,
      });
      const dots = kit.scene.getObjectByName('throw-path') as THREE.InstancedMesh;
      const m = new THREE.Matrix4();
      const heights = Array.from({ length: dots.count }, (_, i) => {
        dots.getMatrixAt(i, m);
        return m.elements[13];
      });
      if (inp.angle < Math.PI / 2) expect(sc.state().path).toBe(PATH_SEGMENTS / 4 + 1);
      // On one vertical line only the way down: each dot lower, each gap wider.
      else {
        expect(dots.count).toBeGreaterThan(5);
        const gaps = heights.slice(1).map((y, i) => (heights[i] ?? NaN) - y);
        gaps.forEach((gap, i) => {
          expect(gap).toBeGreaterThan(i ? (gaps[i - 1] ?? NaN) : 0);
        });
      }
      const tower = kit.scene.getObjectByName('place-tower');
      if (inp.h0 > 0 && tower) {
        kit.scene.updateMatrixWorld(true);
        const ball = kit.scene.getObjectByName('throw-ball');
        const edge = new THREE.Box3().setFromObject(tower).max.x;
        expect(edge).toBeLessThanOrEqual(-(ball?.scale.x ?? NaN) + 1e-9);
      }
      // The left end of the picture holds the tower and its marks.
      if (inp.h0 > 0 && tower) {
        const left = new THREE.Box3().setFromObject(tower).min.x;
        expect(Math.min(...(sc.bounds.points ?? []).map(([x]) => x))).toBeLessThan(left);
      }
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });

  it('in a place the enlarged ball comes to rest on the grass, not half in it', () => {
    const { kit, track, start } = testKit();
    buildThrowScene(kit, {
      inp: drop,
      showPath: true,
      texts,
      fmtX: String,
      place: testPlace('field'),
      read: () => state(0, 0, 0, 0, 9.8, 1),
    });
    const ball = kit.scene.getObjectByName('throw-ball');
    expect(ball?.position.y).toBe(ball?.scale.y);
    expectAllFreed(kit, track, start);
  });

  it('in a place a low throw is still seen to fall, although its ball is drawn large', () => {
    const flat = { v0: 60, angle: (5 * Math.PI) / 180, h0: 0, g: 9.8 };
    for (const inp of [{ ...drop, h0: 0.1 }, { ...horizontal, v0: 60, h0: 1 }, flat]) {
      const { kit, track, start } = testKit();
      const { maxHeight } = projectile(inp);
      let s = state(0, maxHeight, 0, 0, 9.8);
      const sc = buildThrowScene(kit, {
        inp,
        showPath: true,
        texts,
        fmtX: String,
        place: testPlace('field'),
        read: () => s,
      });
      const ball = kit.scene.getObjectByName('throw-ball');
      for (const share of [1, 0.7, 0.4]) {
        s = state(0, share * maxHeight, 0, 0, 9.8);
        sc.setTime?.(0);
        expect(ball?.position.y).toBe(share * maxHeight);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('draws the shot-put path, throwing circle, sector, ground marks and release-point L in the field', () => {
    const { kit, track, start } = testKit('medium', 4000, (name) =>
      name === '--place-ruler' ? '#f3ead0' : '#656e80',
    );
    const inp: ProjectileInput = SHOT_PUT_DEFAULTS;
    let current = state(
      0,
      inp.h0,
      inp.v0 * Math.cos(inp.angle),
      inp.v0 * Math.sin(inp.angle),
      inp.g,
    );
    const range = projectile(inp).range;
    const scene = buildThrowScene(kit, {
      inp,
      object: 'shot',
      sceneId: 'shotPut',
      showPath: true,
      texts: { ...texts, L: `L = ${range.toFixed(3)} m` },
      fmtX: (distance) => `${distance.toFixed(0)} m`,
      place: testPlace('field'),
      read: () => current,
    });
    const shot = kit.scene.getObjectByName('shot-put-ball') as THREE.Mesh | undefined;
    const groundLines = kit.scene.getObjectByName('shot-put-ground-lines');
    const rangeLabel = kit.scene.getObjectByName('throw-label-L');
    const frame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expect(frame.fits).toBe(true);
    expectThrowLabelsAndLandingInFreeArea(scene, frame.camera, range);
    expect(scene.state().path).toBeGreaterThan(15);
    expect(shot).toBeDefined();
    expect(groundLines).toBeDefined();
    expect(rangeLabel).toBeDefined();
    expect(rangeLabel?.position.y).toBeLessThan(0);
    const groundColor = new THREE.Color('#f3ead0').getHex();
    expectLightGroundLine(groundLines!, groundColor);
    const segments = lineSegments(groundLines!);
    const circleSegments = segments.slice(0, 40);
    const nearSector = segments[40]!;
    const farSector = segments[41]!;
    const firstMark = segments[42]!;
    expect(circleSegments).toHaveLength(40);
    for (const [start, end] of circleSegments)
      for (const point of [start, end])
        expect(Math.hypot(point.x, point.z)).toBeCloseTo(SHOT_PUT.circleInsideDiameter / 2, 6);
    const nearEnds = nearSector;
    const nearBearing = Math.atan2(nearEnds[1].z - nearEnds[0].z, nearEnds[1].x - nearEnds[0].x);
    const farBearing = Math.atan2(farSector[1].z - farSector[0].z, farSector[1].x - farSector[0].x);
    const drawnSectorAngle = Math.abs(nearBearing - farBearing);
    expect(drawnSectorAngle).toBeCloseTo(SHOT_PUT.sectorAngle, 6);
    expect(nearSector[1].x).toBeGreaterThan(range);
    expect(farSector[1].x).toBeGreaterThan(range);
    expect(firstMark[0].x).toBeCloseTo(SHOT_PUT.circleInsideDiameter / 2 + 5, 6);
    expect(scene.drawingState().groundMarkStep).toBe(5);
    expect(kit.scene.getObjectByName('place-tower')).toBeUndefined();
    expect(shot?.scale.x).toBeCloseTo((SHOT_PUT.diameter / 2) * scene.drawingState().ballScale, 10);
    expect(scene.drawingState().ballScale).toBeGreaterThan(1);
    expect(projectedPixelSize(shot!, frame.camera, 808, 425).width).toBeGreaterThanOrEqual(12);
    expect(scene.bounds.points).toContainEqual([range, 0, 0]);
    expect(kit.scene.getObjectByName('throw-label-v')).toBeDefined();
    expect(kit.scene.getObjectByName('throw-label-a')).toBeDefined();
    expect(SHOT_PUT.circleInsideDiameter).toBe(2.135);
    expect(SHOT_PUT.sectorAngle).toBeCloseTo((34.92 * Math.PI) / 180, 12);
    expect(SHOT_PUT_DEFAULTS.h0).toBe(2);

    const landing = projectile(inp);
    current = state(
      range,
      0,
      inp.v0 * Math.cos(inp.angle),
      inp.v0 * Math.sin(inp.angle) - inp.g * landing.flightTime,
      inp.g,
      1,
    );
    scene.setTime?.(landing.flightTime);
    expect(shot?.position.y).toBeCloseTo(shot?.scale.y ?? NaN, 10);
    expect((shot?.position.y ?? NaN) - (shot?.scale.y ?? NaN)).toBeCloseTo(0, 10);
    const endFrame = placeFrameMetrics(
      scene.bounds,
      [0, 0, 1],
      PLACE_VIEW_INSETS,
      THROW_STAGE_VIEWPORT,
    );
    expectThrowLabelsAndLandingInFreeArea(scene, endFrame.camera, range);
    expect(drawStats(kit.scene).calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expectAllFreed(kit, track, start);
  });

  it('keeps shot-put distance labels under the limit at the gravity slider extremes', () => {
    for (const g of [1, 25]) {
      const { kit, track, start } = testKit();
      const inp = { ...SHOT_PUT_DEFAULTS, v0: 15, angle: Math.PI / 4, h0: 2.3, g };
      const scene = buildThrowScene(kit, {
        inp,
        object: 'shot',
        sceneId: 'shotPut',
        showPath: false,
        texts: { ...texts, H: null },
        fmtX: (distance) => `${distance.toFixed(0)} m`,
        place: testPlace('field'),
        read: () => null,
      });
      let labels = 0;
      const labelXs: number[] = [];
      scene.kit.scene.traverse((object) => {
        const label = object as THREE.Object3D & { element?: HTMLElement };
        if (/^\d+ m$/.test(label.element?.textContent ?? '')) {
          labels++;
          if (label.name.startsWith('shot-put-distance-label-')) labelXs.push(label.position.x);
        }
      });
      expect(labels, `distance labels at g = ${g}`).toBeLessThanOrEqual(
        SHOT_PUT_DISTANCE_LABEL_LIMIT,
      );
      const spacing = scene.drawingState().groundMarkStep;
      expect(spacing, `drawn spacing at g = ${g}`).not.toBeNull();
      labelXs.sort((a, b) => a - b);
      expect(labelXs[0]! - SHOT_PUT.circleInsideDiameter / 2).toBeCloseTo(spacing ?? NaN, 6);
      if (labelXs.length > 1) expect(labelXs[1]! - labelXs[0]!).toBeCloseTo(spacing ?? NaN, 6);
      expectAllFreed(kit, track, start);
    }
  });

  it('keeps the basketball and hoop true-size in the court projection and within the place budget', () => {
    const launch = {
      angle: (52 * Math.PI) / 180,
      h0: 2.1,
      g: 9.81,
    };
    for (const [sceneId, drag] of [
      ['basketShot', false],
      ['basketShotDrag', true],
    ] as const) {
      const { kit, track, start } = testKit();
      const inp = { ...launch, v0: 7.2 };
      const scene = buildThrowScene(kit, {
        inp,
        object: 'basketball',
        sceneId,
        showPath: true,
        pathCoverage: 'trajectory',
        path: basketRun(inp, drag ? 1 : 0).path,
        ...(drag ? { comparisonPath: basketRun(inp, 0).path } : {}),
        texts: { H: null, L: null, v: 'v', a: 'a' },
        fmtX: String,
        place: testPlace('court'),
        read: () =>
          state(0, inp.h0, inp.v0 * Math.cos(inp.angle), inp.v0 * Math.sin(inp.angle), inp.g),
      });
      const ball = kit.scene.getObjectByName('basketball-ball');
      const ring = kit.scene.getObjectByName('basket-ring');
      const board = kit.scene.getObjectByName('basket-backboard');
      const dots = kit.scene.getObjectByName('throw-path') as THREE.InstancedMesh | undefined;
      expect(ball).toBeDefined();
      expect(ring).toBeDefined();
      expect(board).toBeDefined();
      expect(dots).toBeDefined();
      const frame = placeFrameMetrics(
        scene.bounds,
        [0, 0, 1],
        PLACE_VIEW_INSETS,
        THROW_STAGE_VIEWPORT,
      );
      expect(frame.fits).toBe(true);
      expect(frame.camera.position.y).toBeLessThan(BASKET_COURT.ringHeight);
      const ballSize = projectedPixelSize(
        ball!,
        frame.camera,
        THROW_STAGE_VIEWPORT.width,
        THROW_STAGE_VIEWPORT.height,
      );
      const ringSize = projectedPixelSize(
        ring!,
        frame.camera,
        THROW_STAGE_VIEWPORT.width,
        THROW_STAGE_VIEWPORT.height,
      );
      expect(ballSize.width).toBeGreaterThanOrEqual(12);
      expect(ringSize.width).toBeGreaterThan(ballSize.width * 1.5);
      expect(scene.drawingState().ballScale).toBeCloseTo(1);
      const instanceMatrix = new THREE.Matrix4();
      dots!.getMatrixAt(0, instanceMatrix);
      const pathDotRadius = new THREE.Vector3().setFromMatrixScale(instanceMatrix).x;
      expect(pathDotRadius).toBeCloseTo(0.008 * throw3d(inp).s, 8);
      expect(pathDotRadius).toBeLessThan(ball!.scale.x);
      expectInFreeArea(projectedPointBox([0, inp.h0, 0], frame.camera), 'release point');
      expectInFreeArea(
        projectedScreenBox(
          ring!,
          frame.camera,
          THROW_STAGE_VIEWPORT.width,
          THROW_STAGE_VIEWPORT.height,
        ),
        'ring',
      );
      expectInFreeArea(
        projectedScreenBox(
          board!,
          frame.camera,
          THROW_STAGE_VIEWPORT.width,
          THROW_STAGE_VIEWPORT.height,
        ),
        'backboard',
      );
      const frameXs = (scene.bounds.points ?? []).map(([x]) => x);
      const frameYs = (scene.bounds.points ?? []).map(([, y]) => y);
      expect(Math.min(...frameXs)).toBeLessThanOrEqual(0);
      expect(Math.max(...frameXs)).toBeLessThan(6);
      expect(Math.min(...frameYs)).toBe(0);
      expect(Math.max(...frameYs)).toBeCloseTo(4.2, 8);
      const removedLabels = [
        'basket-label-rim',
        'basket-label-backboard',
        'basket-label-pole',
        'basket-label-net',
        'basket-label-free-throw-line',
        'basket-label-distance-marks',
        'basket-no-drag-path-label',
      ];
      for (const name of removedLabels)
        expect(kit.scene.getObjectByName(name), name).toBeUndefined();
      const labelBoxes = ['throw-label-a', 'throw-label-v'].map((name) => {
        const label = kit.scene.getObjectByName(name);
        const arrow = kit.scene.getObjectByName(name === 'throw-label-a' ? 'throw-a' : 'throw-v');
        expect(label, `${name} exists at t = 0`).toBeDefined();
        expect(arrow, `${name} arrow exists at t = 0`).toBeDefined();
        const arrowTip = new THREE.Vector3(0, arrowLength(kit.scene, arrow!.name), 0)
          .applyQuaternion(arrow!.getWorldQuaternion(new THREE.Quaternion()))
          .add(arrow!.getWorldPosition(new THREE.Vector3()));
        expect(label!.getWorldPosition(new THREE.Vector3()).distanceTo(arrowTip)).toBeCloseTo(
          0,
          10,
        );
        const box = projectedLabelBox(
          label!,
          frame.camera,
          THROW_STAGE_VIEWPORT.width,
          THROW_STAGE_VIEWPORT.height,
        );
        expect(
          overlaps(
            box,
            projectedScreenBox(
              ball!,
              frame.camera,
              THROW_STAGE_VIEWPORT.width,
              THROW_STAGE_VIEWPORT.height,
            ),
          ),
          `${name} overlaps the ball`,
        ).toBe(false);
        return { name, box };
      });
      const pathMeshes = [
        dots,
        kit.scene.getObjectByName('basket-no-drag-path') as THREE.InstancedMesh | undefined,
      ].filter((mesh): mesh is THREE.InstancedMesh => mesh !== undefined);
      for (const mesh of pathMeshes)
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, instanceMatrix);
          const point = new THREE.Vector3().setFromMatrixPosition(instanceMatrix);
          const projected = point.project(frame.camera);
          const x = ((projected.x + 1) / 2) * THROW_STAGE_VIEWPORT.width;
          const y = ((1 - projected.y) / 2) * THROW_STAGE_VIEWPORT.height;
          const dotBox = { left: x - 5, right: x + 5, top: y - 5, bottom: y + 5 };
          for (const { name, box } of labelBoxes)
            expect(overlaps(box, dotBox), `${name} overlaps ${mesh.name} dot ${i}`).toBe(false);
        }
      if (drag) {
        const comparison = kit.scene.getObjectByName('basket-no-drag-path') as
          THREE.InstancedMesh | undefined;
        expect(comparison?.count).toBeGreaterThan(0);
        comparison?.getMatrixAt(0, instanceMatrix);
        const comparisonRadius = new THREE.Vector3().setFromMatrixScale(instanceMatrix).x;
        expect(comparisonRadius).toBeCloseTo(pathDotRadius * 0.72, 8);
        expect(comparisonRadius).toBeLessThan(ball!.scale.x);
        expect((comparison?.material as THREE.Material & { opacity: number }).opacity).toBeLessThan(
          1,
        );
      }
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expect(kit.scene.getObjectByName('basket-court-lines')).toBeDefined();
      expect(kit.scene.getObjectByName('basket-net')).toBeDefined();
      if (drag) expect(kit.scene.getObjectByName('basket-no-drag-path')).toBeDefined();
      expect(BASKET_COURT.ringInnerDiameter).toBe(0.45);
      expect(BASKET_SHOT_DISTANCE).toBeCloseTo(4.225, 12);
      expect(BASKETBALL.diameter).toBeCloseTo(0.765 / Math.PI, 12);
      expectAllFreed(kit, track, start);
    }
  });
});
