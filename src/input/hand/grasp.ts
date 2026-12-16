import { HAND, type Point3 } from './types';

/**
 * How the app's pointer reads a closing hand. The thresholds of `gestures.ts` are the baseline the
 * trained model is scored against and stay as they are; these may be tuned.
 */
interface Scale {
  /** The reading of a hand that clearly is open, and of one that just takes hold. */
  open: number;
  hold: number;
}
/**
 * Thumb tip to index tip, in palm lengths. Their depths, the weakest of MediaPipe's readings when
 * the tips touch, count for half.
 */
const PINCH: Scale = { open: 0.75, hold: 0.38 };
const DEPTH = 0.5;
/** Fingertips from the wrist, in knuckle distances: about 1.8 with straight fingers, 1 in a fist. */
const CURL: Scale = { open: 1.75, hold: 1.45 };

/** So far closed that one reading is enough; between this and 1 it takes two. */
const FIRM = 1.25;
/**
 * Opened below this part of the tightest it was, within these limits, it lets go: after a fist a
 * loosely open hand is open…
 */
const OPENED = 0.3;
const OPEN = { least: 0.6, most: 0.9 };
/**
 * …after this long (s): MediaPipe now and then reads a closed hand as open, mostly for less than
 * this (70 % of such runs on drawn pinches and cup-like hands), and must not drop what it holds.
 */
const LET_GO = 0.2;

const FINGERS = [
  [HAND.INDEX_TIP, HAND.INDEX_MCP],
  [HAND.MIDDLE_TIP, HAND.MIDDLE_MCP],
  [HAND.RING_TIP, HAND.RING_MCP],
  [HAND.PINKY_TIP, HAND.PINKY_MCP],
] as const;

/**
 * How closed the hand is: 0 open, 1 takes hold, more than 1 closed tighter. A pinch or a fist is
 * enough alone; a hand closed as around a cup is half of each. 0 too for joints that cannot be
 * read.
 */
export function closureOf(world: readonly Point3[]): number {
  const apart = (i: number, j: number, depth = 1) => {
    const [p, q] = [world[i], world[j]];
    return p && q ? Math.hypot(p.x - q.x, p.y - q.y, (p.z - q.z) * depth) : Number.NaN;
  };
  const pinch = apart(HAND.THUMB_TIP, HAND.INDEX_TIP, DEPTH) / apart(HAND.WRIST, HAND.MIDDLE_MCP);
  const bent = FINGERS.map(([tip, knuckle]) => apart(tip, HAND.WRIST) / apart(knuckle, HAND.WRIST));
  // A straight index finger is no fist, whatever the others do.
  const curl = Math.max(bent[0] ?? Number.NaN, bent.reduce((sum, b) => sum + b, 0) / bent.length);
  const on = (value: number, { open, hold }: Scale) => Math.max(0, (open - value) / (open - hold));
  const closed = on(pinch, PINCH) + on(curl, CURL);
  return Number.isFinite(closed) ? closed : 0;
}

/** Quick to take hold, slow to let go. It starts a hold only when it `mayStart`. */
export function createGrasp(): {
  update(closure: number, tSeconds: number, mayStart?: boolean): boolean;
  reset(): void;
} {
  let holds = false;
  let closing = false;
  let tightest = 0;
  /** Since when it reads open. */
  let openSince: number | null = null;
  return {
    update(closure, t, mayStart = true) {
      tightest = holds ? Math.max(tightest, closure) : closure;
      if (closure >= Math.min(OPEN.most, Math.max(OPEN.least, OPENED * tightest))) openSince = null;
      else openSince ??= t;
      if (holds) holds = openSince === null || t - openSince < LET_GO;
      else holds = mayStart && (closure >= FIRM || (closing && closure >= 1));
      closing = closure >= 1;
      return holds;
    },
    reset() {
      holds = false;
      closing = false;
      openSince = null;
    },
  };
}
