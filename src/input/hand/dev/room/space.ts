import * as THREE from 'three';
import { createOneEuro } from '../../oneEuro';
import { HAND, type HandFrame, type HandPose } from '../../types';

/** The test room in metres: the bench top is y = 0, the person sits on the +z side. */
export const ROOM = {
  eye: [0, 0.52, 0.86],
  lookAt: [0, 0.1, -0.12],
  fov: 45,
  bench: { width: 1.7, depth: 0.95, z: -0.12 },
} as const;

/** Where a hand can go. */
export const REACH = { x: 0.72, top: 0.6, bottom: 0.02, near: 0.22, far: -0.42 } as const;
/** Where a hand held as at the start is over the bench. */
const MIDDLE_Z = -0.08;
/** Metres over the bench for each metre towards the camera. */
const DEPTH_GAIN = 1.5;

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

/** How many readings the resting distance is taken from. */
export const CALIBRATION = 12;

/**
 * Turns the distance to the camera into a place over the bench: towards the camera is away from
 * the person. The distance at which each hand first appears is its middle, until `recentre()`.
 */
export function createDepth(): {
  /** The z of hand `i` at `t` seconds; null for `d` keeps the last one. */
  z(i: 0 | 1, d: number | null, t: number): number;
  /** Hand `i` is out of view: it comes back without gliding from its old place. */
  lost(i: 0 | 1): void;
  recentre(): void;
} {
  const filter = () => createOneEuro({ minCutoff: 1.5, beta: 6 });
  const filters = [filter(), filter()] as const;
  const last: [number, number] = [MIDDLE_Z, MIDDLE_Z];
  const first: [number[], number[]] = [[], []];
  return {
    z(i, d, t) {
      if (d === null) return last[i];
      const own = first[i];
      if (own.length < CALIBRATION) own.push(d);
      const rest = [...own].sort((a, b) => a - b)[own.length >> 1] ?? d;
      const smooth = filters[i].filter(d, t);
      const z = MIDDLE_Z + (smooth - rest) * DEPTH_GAIN;
      return (last[i] = Math.min(REACH.near, Math.max(REACH.far, z)));
    },
    lost(i) {
      filters[i].reset();
      last[i] = MIDDLE_Z;
      if (first[i].length < CALIBRATION) first[i] = [];
    },
    recentre() {
      first[0] = [];
      first[1] = [];
    },
  };
}

/** The point at depth `z` that is seen at (u, v), 0..1 from the top-left corner, within reach. */
export function pointAt(
  camera: THREE.Camera,
  u: number,
  v: number,
  z: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  out.set(u * 2 - 1, 1 - v * 2, 0.5).unproject(camera);
  const eye = camera.position;
  const k = (z - eye.z) / (out.z - eye.z);
  return out.set(
    THREE.MathUtils.clamp(eye.x + (out.x - eye.x) * k, -REACH.x, REACH.x),
    THREE.MathUtils.clamp(eye.y + (out.y - eye.y) * k, REACH.bottom, REACH.top),
    z,
  );
}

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

/** Frames a fist must be seen to take hold, and not seen to let go. */
const FIST_FRAMES = 2;

/** `opening`: perhaps letting go. A thing in the hand waits there, or the fingers would throw it. */
export type Grip = 'open' | 'closed' | 'opening';

/** A pinch holds as in the lessons; here a closed fist does too, once it is sure whose it is. */
export function createGrip(): {
  update(pressed: boolean, pose: HandPose, sure: boolean): Grip;
  reset(): void;
} {
  let fists = 0;
  let misses = 0;
  let on = false;
  return {
    update(pressed, pose, sure) {
      const fist = pose === 'grab';
      fists = fist && sure ? fists + 1 : 0;
      misses = pressed || fist ? 0 : misses + 1;
      if (pressed || fists >= FIST_FRAMES) on = true;
      else if (misses >= FIST_FRAMES) on = false;
      if (!on) return 'open';
      return misses > 0 ? 'opening' : 'closed';
    },
    reset() {
      fists = 0;
      misses = 0;
      on = false;
    },
  };
}
