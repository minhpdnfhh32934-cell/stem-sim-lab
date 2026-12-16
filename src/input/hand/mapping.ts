import { createOneEuro } from './oneEuro';
import { POSE, type PoseFrame } from './types';

/** The part of the camera's picture (fractions of it) that stands for the whole stage. */
export interface ReachBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** Width of the box in shoulder widths: a comfortable reach, without leaning. */
const REACH = 1.6;
const WIDTH = { min: 0.3, max: 0.7, unknown: 0.6 } as const;
/**
 * Where the middle of a palm can be with the whole hand still in the picture. At a laptop the
 * shoulders are at the very bottom of it: a box around them let a hand reach only the upper part of
 * the stage.
 */
const SEEN = { left: 0.12, right: 0.88, top: 0.2, bottom: 0.82 } as const;
/** The stage is about this much wider than high: equal moves of the hand look equal on it. */
const STAGE = 1.6;
/** As `armOf`: below this the tracker only guesses where the joint is. */
const MIN_VISIBILITY = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A box of width `w` around (cx, cy), moved and cut so that a hand in it is seen. */
function fit(cx: number, cy: number, width: number, aspect: number): ReachBox {
  const w = Math.min(width, SEEN.right - SEEN.left);
  const h = Math.min((w * aspect) / STAGE, SEEN.bottom - SEEN.top);
  return {
    cx: clamp(cx, SEEN.left + w / 2, SEEN.right - w / 2),
    cy: clamp(cy, SEEN.top + h / 2, SEEN.bottom - h / 2),
    w,
    h,
  };
}

/** The box of reach of a person seen at the shoulders, or null when they are not seen. */
export function boxFromShoulders(
  pose: PoseFrame,
  aspect: number,
  sensitivity = 1,
): ReachBox | null {
  const left = pose.image[POSE.LEFT_SHOULDER];
  const right = pose.image[POSE.RIGHT_SHOULDER];
  if (!left || !right) return null;
  if (Math.min(left.visibility ?? 1, right.visibility ?? 1) < MIN_VISIBILITY) return null;
  const shoulders = Math.abs(left.x - right.x);
  if (!(shoulders > 0)) return null;
  const w = clamp(REACH * shoulders, WIDTH.min, WIDTH.max) / sensitivity;
  return fit((left.x + right.x) / 2, (left.y + right.y) / 2, w, aspect);
}

/**
 * The box of reach from frame to frame. It belongs to the body, so both hands share it and a hand
 * missed for a moment does not move it. It follows the body slowly, not each reading of the
 * shoulders, and never under a hand that `holds` something: that hand has not moved.
 */
export function createReachBox(sensitivity = 1): {
  update(pose: PoseFrame | null, tSeconds: number, aspect: number, holds: boolean): ReachBox;
} {
  const filter = () => createOneEuro({ minCutoff: 0.1, beta: 0 });
  const filters = { cx: filter(), cy: filter(), w: filter(), h: filter() };
  let box: ReachBox | null = null;
  return {
    update(pose, t, aspect, holds) {
      const now = box ?? fit(0.5, 0.5, WIDTH.unknown / sensitivity, aspect);
      // Fed with its own place meanwhile, the box glides on from there after the release.
      const next = holds ? now : pose && boxFromShoulders(pose, aspect, sensitivity);
      if (!next) return now;
      const smooth = (key: keyof ReachBox) => filters[key].filter(next[key], t);
      return (box = { cx: smooth('cx'), cy: smooth('cy'), w: smooth('w'), h: smooth('h') });
    },
  };
}

/** Maps a point of the picture inside `box` to 0..1 of the stage, mirrored and clamped. */
export function toCanvas(p: { x: number; y: number }, box: ReachBox): { x: number; y: number } {
  return {
    x: clamp(0.5 - (p.x - box.cx) / box.w, 0, 1),
    y: clamp(0.5 + (p.y - box.cy) / box.h, 0, 1),
  };
}
