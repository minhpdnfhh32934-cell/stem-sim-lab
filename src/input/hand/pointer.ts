import { classifyHand } from './gestures';
import { closureOf, createGrasp } from './grasp';
import { type ReachBox, toCanvas } from './mapping';
import { createOneEuro, type OneEuroOptions } from './oneEuro';
import { HAND, type HandFrame, type HandPointer, type HandPose } from './types';

/**
 * Smooth at rest, quick on the move: about 10 ms behind a reach of half the stage in half a
 * second. Without `beta` the filter stays at 1 Hz and the pointer trails by 150 ms.
 */
const FILTER: OneEuroOptions = { minCutoff: 1, beta: 33 };

/**
 * The pointer looks ahead by the age of its picture, but never further (s): a guess runs past a
 * stop.
 */
const MAX_LEAD = 0.06;

/**
 * A hand out of view for no longer than this (s) is taken as still there: the tracker misses a
 * turned or quick hand for a few frames, and each time the body it held fell.
 */
export const GRACE = 0.35;
/** Found again farther from its place than this (picture widths), it may be another hand. */
const FAR = 0.25;

/** The palm: it stays where it is while the fingers close and open. */
const PALM = [HAND.WRIST, HAND.INDEX_MCP, HAND.MIDDLE_MCP, HAND.RING_MCP, HAND.PINKY_MCP] as const;

function palmOf(hand: HandFrame): { x: number; y: number } | null {
  let [x, y] = [0, 0];
  for (const joint of PALM) {
    x += (hand.image[joint]?.x ?? Number.NaN) / PALM.length;
    y += (hand.image[joint]?.y ?? Number.NaN) / PALM.length;
  }
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

export interface PointerReading {
  pointer: HandPointer | null;
  pose: HandPose;
  /** Not seen now, only not given up yet: it may go on holding, but nothing new starts from it. */
  kept?: true;
}
const NONE: PointerReading = { pointer: null, pose: 'none' };

/** One hand from frame to frame: where it points on the stage (0..1), and whether it holds. */
export function createHandPointer(): {
  update(
    hand: HandFrame | null,
    /** The part of the picture that stands for the stage. */
    box: ReachBox,
    tSeconds: number,
    mayPress?: boolean,
    /** How old the picture of `tSeconds` is by now (s). */
    age?: number,
  ): PointerReading;
  /** The next hand is another one: it inherits neither the hold nor the place. */
  reset(): void;
} {
  const filters = { x: createOneEuro(FILTER), y: createOneEuro(FILTER) };
  const grasp = createGrasp();
  /** The palm when last seen. */
  let last: { x: number; y: number; t: number } | null = null;
  let missed = false;
  let out = NONE;

  const reset = (): void => {
    filters.x.reset();
    filters.y.reset();
    grasp.reset();
    last = null;
    out = NONE;
  };

  return {
    reset,
    update(hand, box, t, mayPress = true, age = 0) {
      const palm = hand && palmOf(hand);
      if (!hand || !palm) {
        missed = true;
        if (last && t - last.t > GRACE) reset();
        return last ? { ...out, kept: true } : out;
      }
      const back = last && missed ? last : null;
      missed = false;
      // Back too late or too far away: it lets go in this frame, and may take hold from the next on.
      const anew =
        !!back && (t - back.t > GRACE || Math.hypot(palm.x - back.x, palm.y - back.y) > FAR);
      if (anew) reset();

      const now = { x: filters.x.filter(palm.x, t), y: filters.y.filter(palm.y, t), t };
      const dt = last ? t - last.t : 0;
      const lead = last && dt > 0 ? Math.min(age, MAX_LEAD) / dt : 0;
      const at = toCanvas(palm, box);
      const ahead = toCanvas(
        {
          x: now.x + (now.x - (last?.x ?? now.x)) * lead,
          y: now.y + (now.y - (last?.y ?? now.y)) * lead,
        },
        box,
      );
      // At the edge the hand is outside the box, who knows how far: the pointer stays there.
      const within = (edge: number, inside: number) => (edge <= 0 || edge >= 1 ? edge : inside);
      last = now;

      const closure = closureOf(hand.world);
      const pressed = grasp.update(closure, t, mayPress && !anew);
      const pose = classifyHand(hand.world, false);
      out = {
        pointer: { x: within(at.x, ahead.x), y: within(at.y, ahead.y), pressed, closure },
        pose: pressed && pose !== 'grab' ? 'pinch' : pose,
      };
      return out;
    },
  };
}
