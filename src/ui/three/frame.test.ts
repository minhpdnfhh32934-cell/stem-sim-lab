import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  NO_INSETS,
  clampInsets,
  fitPoints,
  fitPointsDistance,
  fitStanding,
  pointsInView,
  viewWindow,
  type Insets,
} from './frame';

const FOV = 38;
const W = 1000;
const H = 600;

type V3 = [number, number, number];

/** Canvas pixels of `points` seen by a camera at `target + dir·distance` in the safe area. */
function pixels(points: readonly V3[], target: V3, dir: V3, distance: number, insets: Insets) {
  const win = viewWindow(W, H, insets);
  const cam = new THREE.PerspectiveCamera(FOV, win.fullWidth / win.fullHeight, 0.01, 1e4);
  cam.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
  const d = new THREE.Vector3(...dir).normalize();
  cam.position.set(...target).addScaledVector(d, distance);
  cam.lookAt(...target);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return points.map((p) => {
    const v = new THREE.Vector3(...p).project(cam);
    return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
  });
}

/** A tall tower on a small ground, off to one side of its `center` (the free-fall picture). */
const TOWER: V3[] = [
  [0, 0, 0],
  [0, 45, 0],
  [-5, 0, -2],
  [5, 0, -2],
  [-5, 0, 2],
  [5, 0, 2],
  [12, -3, 0],
];
const CENTER: V3 = [0, 10, 0];

const INSETS: Insets[] = [
  NO_INSETS,
  { top: 80, right: 0, bottom: 120, left: 0 },
  { top: 60, right: 300, bottom: 100, left: 20 },
];
const DIRS: V3[] = [
  [0.45, 0.5, 1],
  [0, 0, 1],
  [-1, 0.3, 0.2],
];

describe('fitPoints', () => {
  it('puts every point inside the safe area and touches two opposite edges', () => {
    for (const insets of INSETS)
      for (const dir of DIRS) {
        const i = clampInsets(W, H, insets);
        const { target, distance } = fitPoints(TOWER, CENTER, dir, FOV, W, H, insets, 1);
        const px = pixels(TOWER, target, dir, distance, insets);
        const xs = px.map((p) => p.x);
        const ys = px.map((p) => p.y);
        const tol = 0.5;
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(i.left - tol);
        expect(Math.max(...xs)).toBeLessThanOrEqual(W - i.right + tol);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(i.top - tol);
        expect(Math.max(...ys)).toBeLessThanOrEqual(H - i.bottom + tol);
        const fillsWidth =
          Math.abs(Math.min(...xs) - i.left) < 1 && Math.abs(Math.max(...xs) - (W - i.right)) < 1;
        const fillsHeight =
          Math.abs(Math.min(...ys) - i.top) < 1 && Math.abs(Math.max(...ys) - (H - i.bottom)) < 1;
        expect(fillsWidth || fillsHeight).toBe(true);
      }
  });

  it('draws a lopsided subject larger than a fit about its centre', () => {
    for (const dir of DIRS) {
      const sym = fitPointsDistance(TOWER, CENTER, dir, FOV, W, H, NO_INSETS, 1);
      const { distance } = fitPoints(TOWER, CENTER, dir, FOV, W, H, NO_INSETS, 1);
      expect(distance).toBeLessThanOrEqual(sym + 1e-9);
    }
  });

  it('keeps the centre for a symmetric subject', () => {
    const box: V3[] = [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) => [-1, 1].map((z): V3 => [x, y, z])),
    );
    const { target } = fitPoints(box, [0, 0, 0], [0, 0, 1], FOV, W, H, NO_INSETS);
    for (const c of target) expect(Math.abs(c)).toBeLessThan(1e-9);
  });
});

describe('fitStanding', () => {
  const tower = (h: number): V3[] =>
    [0, h].flatMap((y): V3[] => [
      [-h / 8, y, 0],
      [h / 8, y, 0],
    ]);

  it.each([1, 2, 8, 45, 200])('%i m high: the camera stays at eye height with all in view', (h) => {
    const points = tower(h);
    const eye = 1.6;
    const fit = fitStanding(points, [0, h / 2, 0], [0.3, 5, 1], eye, 50, W, H, NO_INSETS);
    expect(Math.hypot(...fit.back)).toBeCloseTo(1, 9);
    const height = fit.target[1] + fit.back[1] * fit.distance;
    expect(Math.abs(height - eye)).toBeLessThan(0.02 * Math.max(1, fit.distance));
    expect(height).toBeGreaterThan(0);
    // The side asked for, whatever its height.
    expect(fit.back[0] / fit.back[2]).toBeCloseTo(0.3, 9);
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.01, 1e5);
    camera.position
      .set(...fit.target)
      .addScaledVector(new THREE.Vector3(...fit.back), fit.distance);
    camera.lookAt(...fit.target);
    camera.updateMatrixWorld();
    for (const p of points) {
      const q = new THREE.Vector3(...p).project(camera);
      expect(Math.abs(q.x)).toBeLessThanOrEqual(1.001);
      expect(Math.abs(q.y)).toBeLessThanOrEqual(1.001);
    }
  });
});

describe('fitStanding over a flat subject', () => {
  it('looks down no more steeply than it is told, whatever the height of the eyes', () => {
    const plate: V3[] = [-1, 1].flatMap((x): V3[] => [
      [x, 0, -1],
      [x, 0, 1],
    ]);
    for (const down of [undefined, 0.5, 0.72]) {
      const at = (eye: number) =>
        fitStanding(plate, [0, 0, 0], [0.1, 0, 1], eye, 50, W, H, NO_INSETS, 1, down);
      expect(at(50).back[1]).toBeCloseTo(down ?? 0.6, 12);
      expect(at(0.2).back[1]).toBeLessThan(0.3);
    }
  });
});

describe('pointsInView', () => {
  it('agrees with the camera: a fit is in view, a point past its edge is not', () => {
    for (const insets of INSETS)
      for (const dir of DIRS) {
        const { target, distance } = fitPoints(TOWER, CENTER, dir, FOV, W, H, insets, 1);
        const d = new THREE.Vector3(...dir).normalize().multiplyScalar(distance);
        const position: V3 = [target[0] + d.x, target[1] + d.y, target[2] + d.z];
        expect(pointsInView(TOWER, target, position, FOV, W, H, insets)).toBe(true);
        // The same subject one and a half times as big no longer fits that camera.
        const big = TOWER.map((p): V3 => [
          target[0] + 1.5 * (p[0] - target[0]),
          target[1] + 1.5 * (p[1] - target[1]),
          target[2] + 1.5 * (p[2] - target[2]),
        ]);
        expect(pointsInView(big, target, position, FOV, W, H, insets)).toBe(false);
        // A point behind the camera is never in view.
        const behind: V3 = [position[0] + d.x, position[1] + d.y, position[2] + d.z];
        expect(pointsInView([behind], target, position, FOV, W, H, insets)).toBe(false);
      }
  });
});
