/**
 * Camera framing for the 3D views (pure maths, no renderer, no DOM): the picture is
 * centred in the canvas's safe area — the canvas minus the controls drawn over its edges (chips
 * at the top, buttons and captions at the bottom, a part's card at the right) — and the camera
 * is moved back until the subject fits that area.
 */

/** Pixels covered by controls on each side of the canvas. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Add screen-space room for scene labels to the insets measured from the view controls. */
export function addInsets(insets: Insets, extra: Partial<Insets> = {}): Insets {
  return {
    top: insets.top + Math.max(0, extra.top ?? 0),
    right: insets.right + Math.max(0, extra.right ?? 0),
    bottom: insets.bottom + Math.max(0, extra.bottom ?? 0),
    left: insets.left + Math.max(0, extra.left ?? 0),
  };
}

/** Default viewing direction of a 3D view: slightly from the side and above. */
export const DEFAULT_VIEW: [number, number, number] = [0.45, 0.5, 1];

/** The safe area never shrinks below these shares of the canvas (huge overlays on tiny canvases). */
const MIN_SAFE_W = 0.4;
const MIN_SAFE_H = 0.35;

/**
 * Insets as they will be used: non-negative and, when the controls leave too little room, scaled
 * down so the safe area keeps a minimum share of the canvas (it then overlaps the controls a
 * little rather than shrinking the picture to nothing).
 */
export function clampInsets(width: number, height: number, i: Insets): Insets {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const pos = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);
  let { top, right, bottom, left } = {
    top: pos(i.top),
    right: pos(i.right),
    bottom: pos(i.bottom),
    left: pos(i.left),
  };
  const maxX = w * (1 - MIN_SAFE_W);
  if (left + right > maxX) {
    const k = maxX / (left + right);
    left *= k;
    right *= k;
  }
  const maxY = h * (1 - MIN_SAFE_H);
  if (top + bottom > maxY) {
    const k = maxY / (top + bottom);
    top *= k;
    bottom *= k;
  }
  return { top, right, bottom, left };
}

/**
 * `camera.setViewOffset` arguments that put the projection centre (the orbit target) at the
 * centre of the safe area: a larger virtual image, of which the canvas shows one window.
 */
export interface ViewWindow {
  fullWidth: number;
  fullHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function viewWindow(width: number, height: number, insets: Insets): ViewWindow {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const i = clampInsets(w, h, insets);
  // Shift of the safe area's centre from the canvas centre (px, right / down positive).
  const dx = (i.left - i.right) / 2;
  const dy = (i.top - i.bottom) / 2;
  return {
    fullWidth: w + 2 * Math.abs(dx),
    fullHeight: h + 2 * Math.abs(dy),
    x: Math.abs(dx) - dx,
    y: Math.abs(dy) - dy,
    width: w,
    height: h,
  };
}

/**
 * Tangents of the half-angles of the safe area seen from the camera (horizontal, vertical), for
 * a camera whose vertical field of view `fovDeg` spans the virtual image.
 */
export function safeTangents(
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
): { h: number; v: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const i = clampInsets(w, h, insets);
  const win = viewWindow(w, h, i);
  const perPx = Math.tan(((fovDeg / 2) * Math.PI) / 180) / (win.fullHeight / 2);
  return {
    h: (perPx * Math.max(1, w - i.left - i.right)) / 2,
    v: (perPx * Math.max(1, h - i.top - i.bottom)) / 2,
  };
}

/**
 * Distance from a sphere's centre at which the whole sphere fits the safe area (any viewing
 * direction), times `margin`.
 */
export function fitSphereDistance(
  radius: number,
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
  margin = 1.08,
): number {
  const t = safeTangents(fovDeg, width, height, insets);
  const m = Math.max(1e-6, Math.min(t.h, t.v));
  // A sphere of radius r at distance d spans half-angle asin(r/d): tan = r / √(d² − r²).
  return Math.max(radius * 1.05, radius * Math.sqrt(1 + 1 / (m * m))) * margin;
}

type V3 = [number, number, number];

/** Right and up vectors of a camera looking along −dir (as `Object3D.lookAt` builds them). */
function basis(dir: V3): { z: V3; right: V3; up: V3 } {
  const l = Math.hypot(...dir) || 1;
  const z: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  // right = (0, 1, 0) × z
  let right: V3 = [z[2], 0, -z[0]];
  const rl = Math.hypot(...right);
  right = rl < 1e-9 ? [1, 0, 0] : [right[0] / rl, right[1] / rl, right[2] / rl];
  // up = z × right
  const up: V3 = [
    z[1] * right[2] - z[2] * right[1],
    z[2] * right[0] - z[0] * right[2],
    z[0] * right[1] - z[1] * right[0],
  ];
  return { z, right, up };
}

const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Distance from `center` along `dir` at which every point is inside the safe area (a tighter fit
 * than a bounding sphere for flat subjects such as a habitat seen from above), times `margin`.
 */
export function fitPointsDistance(
  points: readonly V3[],
  center: V3,
  dir: V3,
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
  margin = 1.06,
): number {
  const t = safeTangents(fovDeg, width, height, insets);
  const { z, right, up } = basis(dir);
  let dist = 1e-3;
  for (const p of points) {
    const q: V3 = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
    const need = dot3(q, z) + Math.max(Math.abs(dot3(q, right)) / t.h, Math.abs(dot3(q, up)) / t.v);
    dist = Math.max(dist, need);
  }
  return dist * margin;
}

/**
 * True when every point is inside the safe area of a camera at `position` looking at `target`
 * (as `fitPoints` and `fitPointsDistance` place it). `slack` is a relative tolerance, so a point
 * a fit put right on the edge still counts as inside.
 */
export function pointsInView(
  points: readonly V3[],
  target: V3,
  position: V3,
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
  slack = 1.001,
): boolean {
  const t = safeTangents(fovDeg, width, height, insets);
  const dir: V3 = [position[0] - target[0], position[1] - target[1], position[2] - target[2]];
  const dist = Math.hypot(...dir);
  const { z, right, up } = basis(dir);
  return points.every((p) => {
    const q: V3 = [p[0] - target[0], p[1] - target[1], p[2] - target[2]];
    const depth = dist - dot3(q, z);
    return (
      depth > 0 &&
      Math.abs(dot3(q, right)) <= t.h * depth * slack &&
      Math.abs(dot3(q, up)) <= t.v * depth * slack
    );
  });
}

/**
 * The tightest framing of `points` from `dir`: the orbit target slides in the screen plane so
 * the subject's outline sits in the middle of the safe area, then the camera backs off until every
 * point fits (exact for a perspective camera, `margin` on the distance). `fitPointsDistance`
 * keeps `center` on the safe area's centre, which leaves empty space beside a lopsided subject.
 */
export function fitPoints(
  points: readonly V3[],
  center: V3,
  dir: V3,
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
  margin = 1.06,
): { target: V3; distance: number } {
  if (!points.length) return { target: [...center], distance: 1e-3 };
  const t = safeTangents(fovDeg, width, height, insets);
  const { z, right, up } = basis(dir);
  // A point (r, u) across the screen and z towards the camera fits a camera at distance d from a
  // target shifted by (a, b) when |r − a| ≤ t.h·(d − z) and |u − b| ≤ t.v·(d − z): both sides of
  // each axis give d ≥ max(z ± r/t.h) ∓ a/t.h, balanced by a = t.h·(P − Q)/2.
  let pH = -Infinity;
  let qH = -Infinity;
  let pV = -Infinity;
  let qV = -Infinity;
  for (const p of points) {
    const q: V3 = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
    const zq = dot3(q, z);
    const r = dot3(q, right) / t.h;
    const u = dot3(q, up) / t.v;
    pH = Math.max(pH, zq + r);
    qH = Math.max(qH, zq - r);
    pV = Math.max(pV, zq + u);
    qV = Math.max(qV, zq - u);
  }
  const a = (t.h * (pH - qH)) / 2;
  const b = (t.v * (pV - qV)) / 2;
  const distance = Math.max(1e-3, (pH + qH) / 2, (pV + qV) / 2) * margin;
  return {
    target: [
      center[0] + a * right[0] + b * up[0],
      center[1] + a * right[1] + b * up[1],
      center[2] + a * right[2] + b * up[2],
    ],
    distance,
  };
}

/** How steeply a standing person looks down at a low subject: the sine of the angle (37°). */
const LOOK_DOWN = 0.6;

/**
 * `fitPoints` for a person standing in front of the subject: the camera's height is `eye` (world
 * units) and only its distance changes, so a tall subject is looked up at, as in a real place.
 * `dir` gives the side to stand on (its height is ignored); `back` turns it into a unit vector
 * from the target to the camera. `down`: the steepest look down, for a flat subject to bend over.
 */
export function fitStanding(
  points: readonly V3[],
  center: V3,
  dir: V3,
  eye: number,
  fovDeg: number,
  width: number,
  height: number,
  insets: Insets,
  margin = 1.06,
  down = LOOK_DOWN,
): { target: V3; distance: number; back: V3 } {
  const flat = Math.hypot(dir[0], dir[2]) || 1;
  let back: V3 = [dir[0] / flat, 0, dir[2] / flat];
  let fit = fitPoints(points, center, back, fovDeg, width, height, insets, margin);
  // Where the camera ends depends on how it tilts, and the other way round: a few rounds settle it.
  for (let k = 0; k < 12; k++) {
    const sin = Math.min(down, (eye - fit.target[1]) / fit.distance);
    const cos = Math.sqrt(1 - sin * sin);
    back = [(cos * dir[0]) / flat, sin, (cos * dir[2]) / flat];
    fit = fitPoints(points, center, back, fovDeg, width, height, insets, margin);
  }
  // A low subject: a step back, instead of bending over it.
  const distance = Math.max(fit.distance, (eye - fit.target[1]) / down);
  return { target: fit.target, distance, back };
}
