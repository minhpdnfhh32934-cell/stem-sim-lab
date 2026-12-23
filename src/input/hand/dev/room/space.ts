import * as THREE from 'three';
import { HAND, type HandFrame } from '../../types';

/** The test room in metres: the bench top is y = 0, the person sits on the +z side. */
export const ROOM = {
  eye: [0, 0.85, 0.95],
  lookAt: [0, 0.12, -0.14],
  fov: 46,
  bench: { width: 1.7, depth: 0.95, z: -0.12 },
} as const;

/** Where hands and things can go: the part of the bench that is seen on every screen. */
export const REACH = { x: 0.56, top: 0.5, near: 0.15, far: -0.42 } as const;
/** A thing in the front corner can be this far to the side (m). */
const CORNER = REACH.x + 0.06;

/** The camera's field of view (°, up and down) that shows the bench in reach from side to side. */
export function fovOf(aspect: number): number {
  const [, y, z] = ROOM.eye;
  const ahead = new THREE.Vector3(...ROOM.lookAt).sub({ x: 0, y, z }).normalize();
  const depth = ahead.dot({ x: 0, y: -y, z: REACH.near - z });
  const least = 2 * Math.atan(CORNER / depth / aspect);
  return Math.max(ROOM.fov, THREE.MathUtils.radToDeg(least));
}

/** How high an empty hand is over the bench, about half a thing. */
const HOVER = 0.04;

/** Metres over the bench for each metre towards the camera. */
export const DEPTH_GAIN = 1.5;

/**
 * Focal length in picture widths of a camera that sees 60° across, as laptop cameras roughly do.
 * shortcut: another camera scales all distances alike, calibrate it when a distance is ever shown.
 */
const FOCAL = 0.87;

/**
 * How far the hand is from the camera (m, about), or null. The joints' size in the picture is
 * compared with their size in metres seen from the same side, so turning or closing the hand
 * changes little.
 */
export function distanceOf(hand: HandFrame, aspect: number): number | null {
  const spread = (points: readonly { x: number; y: number }[], height: number) => {
    const n = points.length;
    const mx = points.reduce((s, p) => s + p.x, 0) / n;
    const my = points.reduce((s, p) => s + p.y, 0) / n;
    return Math.sqrt(
      points.reduce((s, p) => s + (p.x - mx) ** 2 + ((p.y - my) * height) ** 2, 0) / n,
    );
  };
  const d = (FOCAL * spread(hand.world, 1)) / spread(hand.image, 1 / aspect);
  return Number.isFinite(d) && d > 0 ? d : null;
}

/** The line of sight through (u, v) of the view, 0..1 from the top-left corner. */
export function rayAt(camera: THREE.Camera, u: number, v: number, out: THREE.Ray): THREE.Ray {
  out.origin.copy(camera.position);
  out.direction
    .set(u * 2 - 1, 1 - v * 2, 0.5)
    .unproject(camera)
    .sub(out.origin)
    .normalize();
  return out;
}

/** The point where `ray` is at `value` along `axis`. */
function meet(ray: THREE.Ray, axis: 'y' | 'z', value: number, out: THREE.Vector3): THREE.Vector3 {
  return ray.at((value - ray.origin[axis]) / ray.direction[axis], out);
}

/**
 * The point on the line of sight at depth `z`. Where that is lower than `floor` it comes along the
 * bench towards the person, so that a thing held low still follows the hand. So does a line of
 * sight that points back at the person (the lowest ones of a very narrow window).
 */
export function atDepth(
  ray: THREE.Ray,
  z: number,
  floor: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  meet(ray, 'z', z, out);
  if (ray.direction.z >= 0 || out.y < floor) meet(ray, 'y', floor, out);
  return out.set(
    THREE.MathUtils.clamp(out.x, -REACH.x, REACH.x),
    THREE.MathUtils.clamp(out.y, floor, Math.max(floor, REACH.top)),
    THREE.MathUtils.clamp(out.z, REACH.far, REACH.near),
  );
}

/** Where an empty hand is: just over the bench where the person looks, or above its far edge. */
export const overBench = (ray: THREE.Ray, out: THREE.Vector3): THREE.Vector3 =>
  atDepth(ray, REACH.far, HOVER, out);

/** A hand held up to the camera reaches over the bench, its fingers a little down. */
const TILT = new THREE.Matrix4().makeRotationX(THREE.MathUtils.degToRad(-105));

/** The joints around the grip (between thumb and index tip), as the person sees their own hand. */
export function jointsAround(hand: HandFrame, out: THREE.Vector3[]): void {
  const thumb = hand.world[HAND.THUMB_TIP];
  const index = hand.world[HAND.INDEX_TIP];
  if (!thumb || !index) return;
  hand.world.forEach((p, k) => {
    out[k]
      ?.set(
        (thumb.x + index.x) / 2 - p.x,
        (thumb.y + index.y) / 2 - p.y,
        p.z - (thumb.z + index.z) / 2,
      )
      .applyMatrix4(TILT);
  });
}
