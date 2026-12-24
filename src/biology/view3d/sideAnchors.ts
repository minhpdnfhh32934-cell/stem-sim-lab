/**
 * Where a side name (`Bio3DScene.callouts`) points on a crowded picture (pure maths): a spot of
 * its own part that, seen as the view opens, no other part covers or crowds.
 */
import { DEFAULT_VIEW } from '@/ui/three/frame';
import type { Vec3 } from './numbers';

/** A ball standing for (a piece of) a part. */
export interface Ball {
  at: Vec3;
  r: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const BACK = unit(DEFAULT_VIEW);
/** The screen's axes in the scene when a view opens. */
export const SCREEN_RIGHT = unit(cross([0, 1, 0], BACK));
export const SCREEN_UP = cross(BACK, SCREEN_RIGHT);

/** `from` moved by x to the right and y up on the opening screen. */
export const onScreen = (from: Vec3, x: number, y: number): Vec3 => [
  from[0] + x * SCREEN_RIGHT[0] + y * SCREEN_UP[0],
  from[1] + x * SCREEN_RIGHT[1] + y * SCREEN_UP[1],
  from[2] + x * SCREEN_RIGHT[2] + y * SCREEN_UP[2],
];

/**
 * Free room on the opening screen between point p and the nearest of `others`; `inFront`: only
 * what stands before it counts (< 0: p is covered).
 */
export function screenGap(p: Vec3, others: readonly Ball[], inFront = false): number {
  const [x, y, z] = [dot(p, SCREEN_RIGHT), dot(p, SCREEN_UP), dot(p, BACK)];
  return others.reduce(
    (gap, o) =>
      inFront && dot(o.at, BACK) + o.r <= z
        ? gap
        : Math.min(gap, Math.hypot(x - dot(o.at, SCREEN_RIGHT), y - dot(o.at, SCREEN_UP)) - o.r),
    Infinity,
  );
}

/** The one of `spots` least covered by `others`, then with the most free room around it. */
export function clearestSpot(spots: readonly Vec3[], others: readonly Ball[]): Vec3 | null {
  let best: Vec3 | null = null;
  let top = -Infinity;
  for (const p of spots) {
    const score = 100 * Math.min(0.1, screenGap(p, others, true)) + screenGap(p, others);
    if (score > top) {
      best = p;
      top = score;
    }
  }
  return best;
}
