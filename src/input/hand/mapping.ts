import { POSE, type PoseFrame } from './types';

export interface ReachBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export const DEFAULT_BOX: ReachBox = { cx: 0.5, cy: 0.5, w: 0.6, h: 0.6 };
export const BOX_SCALE = 2.5; // box width = BOX_SCALE * shoulder width; initial value, tuned later

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Builds a square-in-pixels interaction box centred on the midpoint of the shoulders.
 */
export function boxFromShoulders(
  pose: PoseFrame,
  aspect: number,
  scale = BOX_SCALE,
): ReachBox | null {
  const left = pose.image[POSE.LEFT_SHOULDER];
  const right = pose.image[POSE.RIGHT_SHOULDER];
  if (!left || !right) {
    return null;
  }

  const w = scale * Math.abs(left.x - right.x);
  if (w <= 0) {
    return null;
  }

  return {
    cx: (left.x + right.x) / 2,
    cy: (left.y + right.y) / 2,
    w,
    h: w * aspect,
  };
}

/**
 * Maps an image-normalised point inside `box` to clamped 0..1 canvas coordinates.
 */
export function toCanvas(
  p: { x: number; y: number },
  box: ReachBox,
  mirror = true,
): { x: number; y: number } {
  let u = (p.x - (box.cx - box.w / 2)) / box.w;
  const v = (p.y - (box.cy - box.h / 2)) / box.h;
  if (mirror) {
    u = 1 - u;
  }
  return {
    x: clamp01(u),
    y: clamp01(v),
  };
}
