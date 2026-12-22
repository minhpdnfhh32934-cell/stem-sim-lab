import { clamp, directionFromYawPitch, type Vec3 } from './math';

/**
 * Onshape-like navigation of a close-up (owner's request 2026-12-07): the wheel zooms towards the
 * point under the pointer, a drag turns the view round the point under the pointer at the press,
 * a pan slides the view. Pure math on a camera that never rolls: its eye and its heading (`yaw`
 * round world up, `pitch` up from level: three's 'YXZ' Euler, looking down −z at 0, 0). Nothing is
 * allocated: the results go into the pose and `out` arguments.
 */
export interface OrbitPose {
  readonly eye: Vec3;
  yaw: number;
  pitch: number;
}

const v: Vec3 = [0, 0, 0];
const f: Vec3 = [0, 0, 0];

function dot(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** The view's forward (unit) into `out`. */
export function forwardOf(pose: OrbitPose, out: Vec3): Vec3 {
  return directionFromYawPitch(pose.yaw, pose.pitch, out);
}

/** The view's right (unit, level: no roll) into `out`. */
export function rightOf(pose: OrbitPose, out: Vec3): Vec3 {
  out[0] = Math.cos(pose.yaw);
  out[1] = 0;
  out[2] = -Math.sin(pose.yaw);
  return out;
}

/** The view's up (unit) into `out`. */
export function upOf(pose: OrbitPose, out: Vec3): Vec3 {
  const s = Math.sin(pose.pitch);
  out[0] = s * Math.sin(pose.yaw);
  out[1] = Math.cos(pose.pitch);
  out[2] = s * Math.cos(pose.yaw);
  return out;
}

/** Sets the heading of `pose` to look along `dir` (any length, not straight up or down). */
export function lookAlong(pose: OrbitPose, dir: Readonly<Vec3>): void {
  const length = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  pose.yaw = Math.atan2(-dir[0], -dir[2]);
  pose.pitch = Math.asin(clamp(dir[1] / length, -1, 1));
}

/** `p` in the view's frame (right, up, forward) into `out`: its screen place is (x / z, y / z). */
export function viewOf(pose: OrbitPose, p: Readonly<Vec3>, out: Vec3): Vec3 {
  v[0] = p[0] - pose.eye[0];
  v[1] = p[1] - pose.eye[1];
  v[2] = p[2] - pose.eye[2];
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const sp = Math.sin(pose.pitch);
  const x = v[0] * cy - v[2] * sy;
  const y = v[0] * sp * sy + v[1] * Math.cos(pose.pitch) + v[2] * sp * cy;
  forwardOf(pose, f);
  out[0] = x;
  out[1] = y;
  out[2] = dot(v, f);
  return out;
}

/** Turns `w` round world up by `a` (in place). */
function turnY(w: Vec3, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const x = w[0] * c + w[2] * s;
  w[2] = -w[0] * s + w[2] * c;
  w[0] = x;
}

/** Turns `w` round the x axis by `a` (in place). */
function turnX(w: Vec3, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const y = w[1] * c - w[2] * s;
  w[2] = w[1] * s + w[2] * c;
  w[1] = y;
}

/**
 * Turns the view round `pivot` by `dYaw` round world up and `dPitch` round the view's level right
 * axis, the pitch kept in [`minPitch`, `maxPitch`] (a pose already outside never goes farther out
 * and never jumps in). Eye and heading turn together (one rigid turn), so `pivot` stays at its
 * place on the screen and the view never rolls. Returns the pitch turn applied.
 */
export function orbitAbout(
  pose: OrbitPose,
  pivot: Readonly<Vec3>,
  dYaw: number,
  dPitch: number,
  minPitch: number,
  maxPitch: number,
): number {
  const pitch = clamp(
    pose.pitch + dPitch,
    Math.min(minPitch, pose.pitch),
    Math.max(maxPitch, pose.pitch),
  );
  const dp = pitch - pose.pitch;
  // Q = Ry(yaw + dYaw) · Rx(dp) · Ry(−yaw), applied to the eye round the pivot.
  v[0] = pose.eye[0] - pivot[0];
  v[1] = pose.eye[1] - pivot[1];
  v[2] = pose.eye[2] - pivot[2];
  turnY(v, -pose.yaw);
  turnX(v, dp);
  turnY(v, pose.yaw + dYaw);
  pose.eye[0] = pivot[0] + v[0];
  pose.eye[1] = pivot[1] + v[1];
  pose.eye[2] = pivot[2] + v[2];
  pose.yaw += dYaw;
  pose.pitch = pitch;
  return dp;
}

/** A wheel's `deltaY` as a factor of the distance to the zoom point (down: farther). */
export function zoomFactor(deltaY: number, rate: number): number {
  return Math.exp(deltaY * rate);
}

/**
 * Moves the eye along its line to `point` (the heading kept), its distance to `point` × `factor`,
 * so `point` stays at its place on the screen. Never nearer `point` than `minToPoint`, never
 * farther from `center` than `maxToCenter` (a pose already past a limit is not moved past it).
 * Returns the factor applied.
 */
export function dollyToward(
  pose: OrbitPose,
  point: Readonly<Vec3>,
  factor: number,
  minToPoint: number,
  center: Readonly<Vec3>,
  maxToCenter: number,
): number {
  const ax = pose.eye[0] - point[0];
  const ay = pose.eye[1] - point[1];
  const az = pose.eye[2] - point[2];
  const a2 = ax * ax + ay * ay + az * az;
  if (a2 <= 1e-18) return 1;
  let k = Math.max(factor, Math.min(1, minToPoint / Math.sqrt(a2)));
  if (k > 1) {
    // |b + a·k| ≤ M with b = point − center: the largest k ≥ 1 within (none: not out at all).
    const bx = point[0] - center[0];
    const by = point[1] - center[1];
    const bz = point[2] - center[2];
    const b = ax * bx + ay * by + az * bz;
    const c = bx * bx + by * by + bz * bz - maxToCenter * maxToCenter;
    const disc = b * b - a2 * c;
    const most = disc < 0 ? 1 : Math.max(1, (-b + Math.sqrt(disc)) / a2);
    k = Math.min(k, most);
  }
  pose.eye[0] = point[0] + ax * k;
  pose.eye[1] = point[1] + ay * k;
  pose.eye[2] = point[2] + az * k;
  return k;
}

/**
 * The point the wheel zooms to along the pointer's ray (`origin`, unit `dir`): the model's point
 * under the pointer (`hit`), else where the ray meets the plane through `target` facing the view
 * (`forward`), else (that plane behind or edge-on) as far along the ray as `target` is. Into `out`.
 */
export function zoomPoint(
  hit: Readonly<Vec3> | null,
  origin: Readonly<Vec3>,
  dir: Readonly<Vec3>,
  target: Readonly<Vec3>,
  forward: Readonly<Vec3>,
  out: Vec3,
): Vec3 {
  if (hit) {
    out[0] = hit[0];
    out[1] = hit[1];
    out[2] = hit[2];
    return out;
  }
  v[0] = target[0] - origin[0];
  v[1] = target[1] - origin[1];
  v[2] = target[2] - origin[2];
  const facing = dot(dir, forward);
  let t = facing > 1e-6 ? dot(v, forward) / facing : -1;
  if (!(t > 1e-6)) t = Math.hypot(v[0], v[1], v[2]);
  out[0] = origin[0] + dir[0] * t;
  out[1] = origin[1] + dir[1] * t;
  out[2] = origin[2] + dir[2] * t;
  return out;
}

/** What a drag turns round: the model's point under the press (`hit`), else `target`. Into `out`. */
export function orbitPivot(hit: Readonly<Vec3> | null, target: Readonly<Vec3>, out: Vec3): Vec3 {
  const p = hit ?? target;
  out[0] = p[0];
  out[1] = p[1];
  out[2] = p[2];
  return out;
}

/**
 * Slides the view (and `target` with it) by a drag of `dx`, `dy` CSS px on a view `heightPx` tall
 * under a vertical field of view `fovY` (rad): what lies at `target`'s depth follows the pointer.
 */
export function pan(
  pose: OrbitPose,
  target: Vec3,
  dx: number,
  dy: number,
  fovY: number,
  heightPx: number,
): void {
  if (heightPx <= 0) return;
  forwardOf(pose, f);
  v[0] = target[0] - pose.eye[0];
  v[1] = target[1] - pose.eye[1];
  v[2] = target[2] - pose.eye[2];
  const k = (2 * Math.max(dot(v, f), 1e-3) * Math.tan(fovY / 2)) / heightPx;
  const cy = Math.cos(pose.yaw);
  const sy = Math.sin(pose.yaw);
  const sp = Math.sin(pose.pitch);
  // −right · dx + up · dy (the model follows the pointer: the eye goes the other way).
  const mx = (-cy * dx + sp * sy * dy) * k;
  const my = Math.cos(pose.pitch) * dy * k;
  const mz = (sy * dx + sp * cy * dy) * k;
  pose.eye[0] += mx;
  pose.eye[1] += my;
  pose.eye[2] += mz;
  target[0] += mx;
  target[1] += my;
  target[2] += mz;
}
