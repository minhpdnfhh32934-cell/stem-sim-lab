import * as THREE from 'three';
import type { Bio3DScene, Bounds, SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Params } from '@/physics/types';
import type { Carrier } from './carrier';
import { CARRIER_DIMENSIONS } from './carrierDimensions';
import { surface } from './dynamicsProps';
import { enterPlace, type Place } from './place';

export interface CarrierSceneOptions {
  params: Params;
  place: Place | null;
  read: () => Float64Array | null;
  formatDistance: (value: number) => string;
}

export type CarrierSceneBuilder = (kit: SceneKit, options: CarrierSceneOptions) => Bio3DScene;

/**
 * The course: a dark mat on the floor. It covers the feet of the photo's machines, so these stand
 * behind the course, and the robots and the light tape stand out from it.
 */
export function carrierMat(
  kit: SceneKit,
  xMin: number,
  xMax: number,
  zFar: number,
  zNear: number,
): void {
  const mat = kit.mesh(
    kit.shared('carrier-box', () => new THREE.BoxGeometry(1, 1, 1)),
    surface(kit, 'tyre'),
  );
  mat.name = 'carrier-mat';
  mat.scale.set(xMax - xMin, 0.01, zNear - zFar);
  mat.position.set((xMin + xMax) / 2, -0.0045, (zNear + zFar) / 2);
  mat.receiveShadow = true;
}

/** Paints the upper body in the robot's own colour, the one of its curve and its 2D picture. */
export function paintCarrier(kit: SceneKit, carrier: Carrier, token: string): void {
  const { length, width, height, wheelWidth } = CARRIER_DIMENSIONS;
  const cover = kit.mesh(
    kit.shared('carrier-box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color(token), { roughness: 0.55 }),
    carrier.group,
  );
  cover.name = `${carrier.group.name}-cover`;
  cover.scale.set(length - 0.01, 0.134, width - 2 * wheelWidth + 0.005);
  cover.position.y = height - 0.063;
  cover.castShadow = cover.receiveShadow = true;
}

/** The floor of the place, or a plain slab under the course without one. */
export function carrierFloor(
  kit: SceneKit,
  place: Place | null,
  xMin: number,
  xMax: number,
  depth: number,
): void {
  const span = xMax - xMin;
  const middle = (xMin + xMax) / 2;
  if (place) {
    enterPlace(kit, place, {
      ground: Math.max(12, span + 4),
      shadow: { center: [middle, 0.45, 0], radius: Math.max(3, span / 2) },
    });
    return;
  }
  const slab = kit.mesh(
    kit.shared('carrier-stage-ground', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--border'), { roughness: 0.9 }),
  );
  slab.name = 'carrier-stage-ground';
  slab.scale.set(span, 0.02, depth);
  slab.position.set(middle, -0.011, 0);
  slab.receiveShadow = true;
}

/** Seen from the side at eye height; depends on the parameters only, so the camera stays still. */
export function carrierBounds(xMin: number, xMax: number, halfDepth: number): Bounds {
  const points: Vec3[] = [
    [xMin, 0, -halfDepth],
    [xMin, 1.2, halfDepth],
    [xMax, 0, -halfDepth],
    [xMax, 1.2, halfDepth],
  ];
  return {
    center: [(xMin + xMax) / 2, 0.6, 0],
    radius: Math.hypot(xMax - xMin, 1.2, 2 * halfDepth) / 2,
    points,
    // As near as the course allows: the farther the camera, the higher the course lies in the photo.
    fitMargin: 1,
    fitEye: 1.6,
  };
}
