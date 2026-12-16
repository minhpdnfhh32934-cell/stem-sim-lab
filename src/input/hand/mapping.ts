import { createOneEuro } from './oneEuro';
import { HAND, type HandFrame, POSE, type PoseFrame } from './types';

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
/**
 * Shoulders nearer to each other than this many palm lengths are misread: a raised hand can make
 * MediaPipe put both of them on one arm, and be sure of it. On the drawn person they are 1.9 to 2.7
 * palm lengths apart, and at most 1.4 when misread so.
 */
const SHOULDERS_IN_PALMS = 1.6;
/** A hand missed for up to so long (s) may still be in the picture, and misplace the shoulders. */
const PALM_KEPT = 1;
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

/** Wrist to the middle finger's knuckle, in picture widths. */
export function palmLength(hand: HandFrame, aspect: number): number {
  const [p, q] = [hand.image[HAND.WRIST], hand.image[HAND.MIDDLE_MCP]];
  return p && q ? Math.hypot(p.x - q.x, (p.y - q.y) / aspect) : 0;
}

/** The middle of the shoulders and their distance, in the picture. */
interface Shoulders {
  cx: number;
  cy: number;
  w: number;
}

/** The shoulders, or null when they are not seen; `palm`: the longest palm in view. */
function shouldersOf(pose: PoseFrame, palm: number): Shoulders | null {
  const left = pose.image[POSE.LEFT_SHOULDER];
  const right = pose.image[POSE.RIGHT_SHOULDER];
  if (!left || !right) return null;
  if (Math.min(left.visibility ?? 1, right.visibility ?? 1) < MIN_VISIBILITY) return null;
  const at = {
    cx: (left.x + right.x) / 2,
    cy: (left.y + right.y) / 2,
    w: Math.abs(left.x - right.x),
  };
  if (!Number.isFinite(at.cx + at.cy + at.w)) return null;
  return at.w > 0 && at.w >= SHOULDERS_IN_PALMS * palm ? at : null;
}

/** The box of reach around the shoulders, or in the middle of the picture before they are seen. */
function boxAround(body: Shoulders | null, aspect: number, sensitivity: number): ReachBox {
  if (!body) return fit(0.5, 0.5, WIDTH.unknown / sensitivity, aspect);
  return fit(body.cx, body.cy, clamp(REACH * body.w, WIDTH.min, WIDTH.max) / sensitivity, aspect);
}

/**
 * The box of reach from frame to frame. It belongs to the body, so both hands share it and a hand
 * missed for a moment does not move it. It follows the body slowly, not each reading of the
 * shoulders, and never under a hand that `holds` something: that hand has not moved.
 */
export function createReachBox(): {
  update(
    pose: PoseFrame | null,
    tSeconds: number,
    aspect: number,
    by: {
      holds: boolean;
      /** The longest palm in view, in picture widths (0: none). */
      palm: number;
      sensitivity: number;
    },
  ): ReachBox;
} {
  const filter = () => createOneEuro({ minCutoff: 0.1, beta: 0 });
  const filters = { cx: filter(), cy: filter(), w: filter() };
  let body: Shoulders | null = null;
  let box: ReachBox | null = null;
  let last = { palm: 0, t: 0 };
  return {
    update(pose, t, aspect, { holds, palm, sensitivity }) {
      if (palm > 0 || t - last.t > PALM_KEPT) last = { palm, t };
      // Fed with their own place meanwhile, the shoulders glide on from there after the release,
      // or once they are believed again.
      const next = holds ? body : ((pose && shouldersOf(pose, last.palm)) ?? body);
      const smooth = (key: keyof Shoulders, at: Shoulders) => filters[key].filter(at[key], t);
      if (next) body = { cx: smooth('cx', next), cy: smooth('cy', next), w: smooth('w', next) };
      if (!holds || !box) box = boxAround(body, aspect, sensitivity);
      return box;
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
