import { follows } from './handReader';
import type { HandCount } from './hands';
import { GRACE } from './mapping';
import { HAND, type HandFrame, POSE, type Point3, type PoseFrame } from './types';

/**
 * Another person must look this much wider across the shoulders (nearer to the camera), in every
 * reading for `SWITCH` seconds, to take over: two people at about the same distance do not take
 * turns, and one reading of the shoulders that is too narrow changes nothing.
 */
const CLEARLY = 1.3;
const SWITCH = 1;
/** The person chosen, not seen for this long (s), has left: the widest person in view is chosen. */
const GONE = 1;
/** The same person in the next reading: each shoulder moved less than this many shoulder widths. */
const FOLLOW = 0.5;
/** A pose reading older than this (s) says nothing of whose hand is where. */
const POSE_KEPT = 1;
/**
 * A hand this near to another person's wrist (in that person's shoulder widths), and nearer to it
 * than to the chosen person's wrists, is theirs. The wrists were read up to four frames before it.
 */
const THEIRS = 1;
/**
 * A hand larger than this part of a person's shoulder width is not theirs: a palm is about a quarter
 * of it, so it would have to be twice as near to the camera as their shoulders. The player's hand
 * passing over the wrists of someone sitting behind stays the player's.
 */
const OWN_HAND = 0.5;
/**
 * A hand less than this part of the largest one in view is a farther person's: the size in the
 * picture goes as one over the distance, so half as large is twice as far (a player at 0.6 m,
 * someone sitting behind from 1.2 m). A player's hand reaching to 0.4 m makes the other one 2/3 as
 * large. MediaPipe's reading of one hand also shrinks from one frame to the next, to 0.45–0.6 of
 * its size about 4 times as often as lower (IPN Hand, read by the app): at 0.6, one person's own
 * hands were dropped twice as often. A hand that comes into view also counts the largest hand kept
 * within `GRACE` (taken as still there): someone's small hand does not take the player's place.
 */
const SMALLER = 0.5;

/** A place in the picture, in picture widths. */
interface Spot {
  x: number;
  y: number;
}

/** One person of a pose reading. */
interface Body {
  pose: PoseFrame;
  left: Spot;
  right: Spot;
  wrists: Spot[];
  /** Shoulder width: the nearer to the camera, the wider. */
  w: number;
}

const spot = (p: Point3, aspect: number): Spot => ({ x: p.x, y: p.y / aspect });
const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Shoulders out of the picture count too: at a laptop they are often just below it, MediaPipe still
 * places them, and the player must not lose to someone farther whose shoulders are in view.
 */
function bodyOf(pose: PoseFrame, aspect: number): Body | null {
  const [l, r] = [pose.image[POSE.LEFT_SHOULDER], pose.image[POSE.RIGHT_SHOULDER]];
  if (!l || !r) return null;
  const [left, right] = [spot(l, aspect), spot(r, aspect)];
  const w = apart(left, right);
  if (!(w > 0) || !Number.isFinite(w)) return null;
  const wrists = [POSE.LEFT_WRIST, POSE.RIGHT_WRIST].flatMap((i) => {
    const p = pose.image[i];
    return p ? [spot(p, aspect)] : [];
  });
  return { pose, left, right, wrists, w };
}

/** The longer of the palm's length and width: a hand turned edge on keeps one of them. */
function sizeOf(hand: HandFrame, aspect: number): number {
  const span = (a: number, b: number) => {
    const [p, q] = [hand.image[a], hand.image[b]];
    return p && q ? apart(spot(p, aspect), spot(q, aspect)) : 0;
  };
  const size = Math.max(span(HAND.WRIST, HAND.MIDDLE_MCP), span(HAND.INDEX_MCP, HAND.PINKY_MCP));
  return Number.isFinite(size) ? size : 0;
}

/**
 * Only the person nearest to the camera drives anything: their pose is the one used, and only their
 * hands are kept (user request 18/12/2026). The nearest is the widest across the shoulders, kept
 * until someone else is clearly wider for a second or they have been gone for one.
 *
 * A hand is dropped only on evidence that it is someone else's: it lies at another person's wrist
 * (nearer to it than to the chosen person's, and not too large to be theirs), or it is under half as
 * large as the largest hand in view (coming into view: or kept a moment ago). Being far from the
 * chosen person's own wrists is never a reason by itself: the pose is read up to four frames before
 * the hand, and misread while a hand is raised, so the player's quick hand would be lost. Hands that
 * go on from the frame before come first, then the largest; at most `count`.
 *
 * Limits: the hand of someone whose body MediaPipe does not see is kept while the player shows fewer
 * than `count` hands and it is about as large as theirs. Taken while the player's hand was missed
 * right next to it, it gives way when the player's hand is back within a frame's reach of it, and
 * otherwise stays as long as it is tracked (on the recording page too). Someone at about the
 * player's distance can take the player's hand passing near their wrist, while it is nearer to it
 * than to the player's own wrist as last read.
 */
export function createNearest(count: HandCount): {
  /** A pose reading of everyone seen at `t` (s): the chosen person's pose, null when not seen. */
  person(poses: readonly PoseFrame[], t: number, aspect: number): PoseFrame | null;
  /** Whether the chosen person changed since the last call, consumed once. */
  takePersonChanged(): boolean;
  /** The hands found at `t` (s) that are the chosen person's; `before`: those kept just before. */
  hands(
    found: readonly HandFrame[],
    before: readonly HandFrame[],
    t: number,
    aspect: number,
  ): HandFrame[];
} {
  /** The person chosen, as last seen, and when. */
  let chosen: Body | null = null;
  let seenAt = -Infinity;
  /** The same challenger, and since when they have looked clearly wider; null: no one does. */
  let rival: Body | null = null;
  let rivalSince: number | null = null;
  /** The last reading: the person chosen in it (or who may still be them), and everyone else. */
  let reading: { t: number; person: Body | null; others: Body[] } = {
    t: -Infinity,
    person: null,
    others: [],
  };
  /** The largest hand kept in the frame before, and when that was seen. */
  let kept = { size: 0, t: -Infinity };
  let personChanged = false;

  return {
    person(poses, t, aspect) {
      personChanged = false;
      const bodies = poses.flatMap((pose) => bodyOf(pose, aspect) ?? []);
      const last = chosen;
      const moved = (b: Body) =>
        last ? Math.max(apart(b.left, last.left), apart(b.right, last.right)) / last.w : Infinity;
      const followsBy = (b: Body, was: Body) =>
        Math.max(apart(b.left, was.left), apart(b.right, was.right)) / was.w;
      const follows = (b: Body, was: Body | null) =>
        !!was && followsBy(b, was) <= FOLLOW && b.w < CLEARLY * was.w && was.w < CLEARLY * b.w;
      const same =
        bodies.filter((b) => follows(b, last)).sort((a, b) => moved(a) - moved(b))[0] ?? null;
      const widest = (list: Body[]) =>
        list.reduce<Body | null>((a, b) => (a && a.w >= b.w ? a : b), null);
      let now = same;
      if (same) {
        const others = bodies.filter((b) => b !== same);
        const challenger = widest(others);
        if (challenger && challenger.w >= CLEARLY * same.w) {
          const previousRival = rival;
          const previous = previousRival
            ? (others
                .filter((b) => follows(b, previousRival))
                .sort((a, b) => followsBy(a, previousRival) - followsBy(b, previousRival))[0] ??
              null)
            : null;
          if (previous === challenger) rivalSince ??= t;
          else rivalSince = t;
          rival = challenger;
          if (t - rivalSince >= SWITCH) now = challenger;
        } else {
          rival = null;
          rivalSince = null;
        }
      } else {
        rival = null;
        rivalSince = null;
        if (!last || t - seenAt >= GONE) now = widest(bodies);
      }
      if (now !== same) {
        rival = null;
        rivalSince = null;
      }
      if (now) {
        personChanged = !!chosen && now !== same;
        chosen = now;
        seenAt = t;
      }
      // Not matched this time: the one nearest to where they were may still be them (leaning in, a
      // quick step between two readings, a shoulder out of the picture placed elsewhere), unless
      // clearly narrower. Their hands are not taken for someone else's meanwhile.
      const maybe =
        now ??
        (last &&
          bodies.filter((b) => CLEARLY * b.w > last.w).sort((a, b) => moved(a) - moved(b))[0]) ??
        null;
      reading = { t, person: maybe, others: bodies.filter((b) => b !== maybe) };
      return now?.pose ?? null;
    },

    takePersonChanged() {
      const changed = personChanged;
      personChanged = false;
      return changed;
    },

    hands(found, before, t, aspect) {
      const size = (hand: HandFrame) => sizeOf(hand, aspect);
      if (before.length > 0) kept = { size: Math.max(...before.map(size)), t };
      const fresh = t - reading.t <= POSE_KEPT ? reading : null;
      const wristOf = (hand: HandFrame) => {
        const p = hand.image[HAND.WRIST];
        return p ? spot(p, aspect) : null;
      };
      const toWrists = (at: Spot, b: Body) => Math.min(...b.wrists.map((w) => apart(at, w)));
      const theirs = (hand: HandFrame) => {
        const at = wristOf(hand);
        if (!at || !fresh) return false;
        const mine = fresh.person ? toWrists(at, fresh.person) : Infinity;
        return fresh.others.some((o) => {
          const d = toWrists(at, o);
          return d <= THEIRS * o.w && d < mine && size(hand) <= OWN_HAND * o.w;
        });
      };
      const unclaimed = found.filter((hand) => !theirs(hand));
      const inView = Math.max(0, ...unclaimed.map(size));
      const lately = Math.max(inView, t - kept.t <= GRACE ? kept.size : 0);
      // Each hand kept in the frame before goes on in one hand at most: the largest that follows, so
      // that someone's hand taken while the player's was missed gives way when that one is back.
      // Compared with the hands in view only: its own size may jump from one frame to the next.
      const goOn: HandFrame[] = [];
      for (const was of before) {
        const next = unclaimed
          .filter((hand) => !goOn.includes(hand) && follows(hand, was, aspect))
          .filter((hand) => size(hand) >= SMALLER * inView)
          .sort((a, b) => size(b) - size(a))[0];
        if (next) goOn.push(next);
      }
      const added = unclaimed
        .filter((hand) => !goOn.includes(hand) && size(hand) >= SMALLER * lately)
        .sort((a, b) => size(b) - size(a));
      return [...goOn, ...added].slice(0, count);
    },
  };
}
