import { createOneEuro } from './oneEuro';
import { MISSED } from './times';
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
 * MediaPipe put both of them on one arm, and be sure of it. On a drawn person 98 % of the right
 * readings are over 1.9 palm lengths wide, 90 % of the wrong ones under 1.6.
 */
const SHOULDERS_IN_PALMS = 1.8;
/**
 * A hand missed for longer than this (s) tells nothing about the shoulders any more, yet it may still
 * be in the picture: then they are believed only when they are not suddenly much narrower.
 */
const PALM_KEPT = 1;
const NARROWER = 0.7;
/**
 * Two hands that point at things side by side would cover each other in the picture, and MediaPipe
 * then sees one of them or none. So with two hands in view each has a box of its own, moved to its
 * side by this much (picture widths): pointing at the same place they are twice as far apart.
 */
const ASIDE = 0.1;
/** Time (s) a box takes to glide there, and back once a hand has been alone for `ALONE`. */
const GLIDE = 0.2;
/** Hands that change places for longer than this (s) change sides too: not when they only cross. */
const ALONE = 1;
/** A second hand that MediaPipe sees for less than this (s) in a row is not one, and moves no box. */
const REAL = 0.2;
/**
 * A hand out of view for no longer than this (s) is taken as still there: the tracker misses a
 * turned or quick hand for a few frames, and each time the body it held fell.
 */
export const GRACE = MISSED;
/** The stage is about this much wider than high: equal moves of the hand look equal on it. */
const STAGE = 1.6;
/** As `armOf`: below this the tracker only guesses where the joint is. */
const MIN_VISIBILITY = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * A box of width `w` around (cx, cy), moved and cut so that a hand in it is seen; `aside`: how far
 * it then lies beside its middle, with as much room for the other hand's box on the other side.
 */
function fit(cx: number, cy: number, width: number, aspect: number, aside: number): ReachBox {
  const [left, right] = [SEEN.left + Math.abs(aside), SEEN.right - Math.abs(aside)];
  const w = Math.min(width, right - left);
  const h = Math.min((w * aspect) / STAGE, SEEN.bottom - SEEN.top);
  return {
    cx: clamp(cx, left + w / 2, right - w / 2) + aside,
    cy: clamp(cy, SEEN.top + h / 2, SEEN.bottom - h / 2),
    w,
    h,
  };
}

/** Wrist to the middle finger's knuckle, in picture widths. */
function palmLength(hand: HandFrame, aspect: number): number {
  const [p, q] = [hand.image[HAND.WRIST], hand.image[HAND.MIDDLE_MCP]];
  return p && q ? Math.hypot(p.x - q.x, (p.y - q.y) / aspect) : 0;
}

/** The middle of the shoulders and their distance, in the picture. */
interface Shoulders {
  cx: number;
  cy: number;
  w: number;
}

/** The shoulders, or null when they are not seen or nearer to each other than `least`. */
function shouldersOf(pose: PoseFrame, least: number): Shoulders | null {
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
  return at.w >= least ? at : null;
}

/** The box of reach around the shoulders, or in the middle of the picture before they are seen. */
function boxAround(
  body: Shoulders | null,
  aspect: number,
  sensitivity: number,
  aside: number,
): ReachBox {
  const width = body ? clamp(REACH * body.w, WIDTH.min, WIDTH.max) : WIDTH.unknown;
  return fit(body?.cx ?? 0.5, body?.cy ?? 0.5, width / sensitivity, aspect, aside);
}

/**
 * The box of reach of one pointer, from frame to frame. It belongs to the body, so a hand missed for
 * a moment does not move it. It follows the body slowly, not each reading of the shoulders, and
 * never while the hand `holds` something: that hand has not moved.
 */
function createBox() {
  const filter = () => createOneEuro({ minCutoff: 0.1, beta: 0 });
  const filters = { cx: filter(), cy: filter(), w: filter() };
  let body: Shoulders | null = null;
  let aside = 0;
  let seenAt = -Infinity;
  let before = 0;
  let box: ReachBox | null = null;
  return (
    t: number,
    by: {
      pose: PoseFrame | null;
      /** The longest palm lately in view, in picture widths; 0: none. */
      palm: number;
      aspect: number;
      sensitivity: number;
      seen: boolean;
      holds: boolean;
      /** How far aside it belongs. */
      to: number;
    },
  ): ReachBox => {
    const least =
      by.palm > 0 ? SHOULDERS_IN_PALMS * by.palm : NARROWER * (body?.w ?? WIDTH.unknown / REACH);
    // Fed with their own place meanwhile, the shoulders glide on from there after the release,
    // or once they are believed again.
    const next = by.holds ? body : ((by.pose && shouldersOf(by.pose, least)) ?? body);
    const smooth = (key: keyof Shoulders, at: Shoulders) => filters[key].filter(at[key], t);
    if (next) body = { cx: smooth('cx', next), cy: smooth('cy', next), w: smooth('w', next) };

    const step = 1 - Math.exp(-Math.max(0, t - before) / GLIDE);
    const anew = t - seenAt > GRACE;
    before = t;
    if (by.seen) seenAt = t;
    if (by.holds && box) return box;
    // A hand that comes into view starts in its place; one that points somewhere glides there.
    aside = anew ? by.to : aside + (by.to - aside) * step;
    box = boxAround(body, by.aspect, by.sensitivity, aside);
    return box;
  };
}

/** The box of reach of each pointer: the same for a hand alone, each on its side for two. */
export function createReachBox(): {
  update(
    pose: PoseFrame | null,
    tSeconds: number,
    aspect: number,
    by: {
      /** The hand of each pointer, and whether it holds. */
      hands: readonly [HandFrame | null, HandFrame | null];
      holds: readonly [boolean, boolean];
      sensitivity: number;
    },
  ): [ReachBox, ReachBox];
} {
  const boxes = [createBox(), createBox()] as const;
  /** The side of the first pointer in the picture (-1: left), the other one has the other; 0: none. */
  let side = 0;
  /** How long (s) both hands have been seen the other way round, since one was last lost. */
  let against = 0;
  /** When both were last in view, and the frames since. */
  let both = { at: -Infinity, missed: Infinity };
  let before = 0;
  let last = { palm: 0, t: 0 };
  return {
    update(pose, t, aspect, { hands, holds, sensitivity }) {
      const palm = Math.max(...hands.map((hand) => (hand ? palmLength(hand, aspect) : 0)));
      if (palm > 0 || t - last.t > PALM_KEPT) last = { palm, t };

      const x = (hand: HandFrame | null) => hand?.image[HAND.MIDDLE_MCP]?.x ?? NaN;
      const order = Math.sign(x(hands[0]) - x(hands[1]));
      if (order) {
        const lost = t - both.at > GRACE || (!side && both.missed > 1);
        if (order === side || lost) against = 0;
        // What one hand drags may well pass the other one.
        else if (!side || !holds.some(Boolean)) against += Math.max(0, t - before);
        if (against >= (side ? ALONE : REAL)) {
          side = order;
          against = 0;
        }
        both = { at: t, missed: 0 };
      } else {
        both.missed++;
        if (t - both.at > ALONE) side = 0;
      }
      before = t;

      const boxOf = (i: 0 | 1) =>
        boxes[i](t, {
          pose,
          palm: last.palm,
          aspect,
          sensitivity,
          seen: hands[i] !== null,
          holds: holds[i],
          to: ASIDE * (i === 0 ? side : -side),
        });
      return [boxOf(0), boxOf(1)];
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
