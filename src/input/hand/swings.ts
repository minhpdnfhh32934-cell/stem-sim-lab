import model from '@data/hand_swing_model.json';
import { chancesOf } from './net';
import type { Point3 } from './types';

/** What a closed fist may do besides staying a fist: forward, to the person's left or right, quickly up. */
export type Swing = 'push' | 'left' | 'right' | 'raise';

/** A hand in a picture: when, where its palm is, how large it and its palm look, in heights of the picture. */
export interface HandPlace {
  t: number;
  x: number;
  y: number;
  size: number;
  palm: number;
}

const { points, step, gap } = model.window;
const { sure, readings, rest, palm: nearer, apart } = model.fire;
const PALM = [0, 5, 9, 13, 17];
const OPPOSITE: Partial<Record<Swing, Swing>> = { left: 'right', right: 'left' };
const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** The middle of some joints, and how far from it they are (root mean square), in heights of the picture. */
function spreadOf(
  joints: readonly Point3[],
  aspect: number,
): { x: number; y: number; size: number } {
  const [x, y] = [mean(joints.map((p) => p.x * aspect)), mean(joints.map((p) => p.y))];
  return {
    x,
    y,
    size: Math.sqrt(mean(joints.map((p) => (p.x * aspect - x) ** 2 + (p.y - y) ** 2))),
  };
}

export function placeOf(image: readonly Point3[], aspect: number, t: number): HandPlace | null {
  if (image.length !== 21) return null;
  const { size } = spreadOf(image, aspect);
  const palm = spreadOf(
    PALM.flatMap((i) => image[i] ?? []),
    aspect,
  );
  const at = { t, x: palm.x, y: palm.y, size, palm: palm.size };
  return Math.min(size, palm.size) > 1e-9 && Number.isFinite(at.x + at.y + size) ? at : null;
}

/** Where the hand was at `t`, on a straight line between two readings; null when they are too far apart. */
function between(past: readonly HandPlace[], t: number): HandPlace | null {
  const i = past.findLastIndex((r) => r.t <= t);
  const [a, b] = [past[i], past[i + 1]];
  if (!a || !b || b.t - a.t >= gap) return null;
  const part = (t - a.t) / (b.t - a.t);
  const mix = (from: number, to: number) => from * (1 - part) + to * part;
  return {
    t,
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    size: mix(a.size, b.size),
    palm: mix(a.palm, b.palm),
  };
}

/** Where the hand was over the window the network sees, up to the last reading; null when not all is known. */
export function wayOf(past: readonly HandPlace[]): HandPlace[] | null {
  const last = past.at(-1);
  if (!last) return null;
  const way = Array.from({ length: points - 1 }, (_, k) =>
    between(past, last.t - (points - 1 - k) * step),
  );
  return way.every((r) => r !== null) ? [...way, last] : null;
}

/** How likely each of `model.kinds` ends now. `features` of hand_swings.py. */
export function swingChances(way: readonly HandPlace[]): number[] {
  const before = way.slice(0, -1);
  const last = way.at(-1) as HandPlace;
  const size = Math.exp(mean(way.map((r) => Math.log(r.size))));
  return chancesOf(model.layers, [
    ...before.map((r) => (r.x - last.x) / size / 4),
    ...before.map((r) => (r.y - last.y) / size / 4),
    ...before.map((r) => Math.log(r.size / last.size)),
    ...before.map((r) => Math.log(r.palm / last.palm)),
  ]);
}

/**
 * Tells the swings of one hand from the way of its palm over the last 0.6 s, with a small network
 * trained on simulated arms and on a public set of real ones (docs/HAND_SIGNS.md). The fingers are not
 * looked at: the caller says whether the hand is a fist, since what another hand does is no swing. Give
 * it each picture the hand is in; it answers with the swing that picture ends, once.
 */
export function createSwings(): {
  read(place: HandPlace, fist: boolean): Swing | null;
  /** It is another fist now: where the one before came from says nothing about this one. */
  forget(): void;
  /** The hand was away, or what it did does not count: no swing begins before now. */
  reset(): void;
} {
  let past: HandPlace[] = [];
  /** The same, also from before the hand closed: where a swing set out from. */
  let was: HandPlace[] = [];
  let running: { swing: Swing | null; count: number } = { swing: null, count: 0 };
  /** The last swing told, at `first`, and until when it was still the same one going on. */
  let told: { swing: Swing; first: number; t: number; on: boolean } | null = null;
  /**
   * The last swing to a side: where the arm set out, how far from there it has been, and when it was
   * last not at rest there. Coming home is no swing to the other side.
   */
  let side: { swing: Swing; home: number; out: number; away: number } | null = null;
  let others = 0;

  const read = (place: HandPlace, fist: boolean): Swing | null => {
    const { t } = place;
    const recent = (r: HandPlace) => r.t < t && t - r.t <= points * step + gap;
    past = [...past.filter(recent), place];
    was = [...was.filter(recent), place];
    others = fist ? 0 : others + 1;
    if (!fist) {
      running = { swing: null, count: 0 };
      // A hand that reached for something and then closed has not swung: for a swing it was here all the
      // time. One picture misread in the middle of a swing is not such a hand.
      if (others >= readings) past = past.map((r) => ({ ...place, t: r.t }));
      return null;
    }
    const way = wayOf(past);
    const [start] = way ?? [];
    const chances = way ? swingChances(way).slice(1) : [];
    const best = Math.max(...chances);
    let swing = best >= sure ? (model.kinds[chances.indexOf(best) + 1] as Swing) : null;
    // Fingers that open make the hand larger as a push does, but not the palm.
    if (swing === 'push' && start && Math.log(place.palm / start.palm) < nearer) swing = null;
    running = { swing, count: swing && swing === running.swing ? running.count + 1 : 1 };
    if (told) told.on &&= swing === told.swing;
    const back = side ? (side.swing === 'right' ? 1 : -1) * (place.x - side.home) : 0;
    if (side) {
      side.out = Math.max(side.out, -back);
      // Still out there while more than a quarter of the way: an arm may come home in two stages.
      if (swing || back < -Math.max(2 * place.size, side.out / 4)) side.away = t;
      else if (t - side.away >= apart) side = null;
    }
    if (!way || !swing) return null;
    if (told?.swing === swing && t - told.t < rest) {
      // The same swing still going on.
      if (told.on) told.t = t;
      return null;
    }
    if (running.count < readings) return null;
    // One slanting move looks like two swings at once: the second never counts, however long it is seen.
    if (told && t - told.first < apart) {
      running.count = Number.NEGATIVE_INFINITY;
      return null;
    }
    const from = (wayOf(was) ?? way).map((r) => r.x);
    const far = swing === 'left' ? place.x - Math.min(...from) : Math.max(...from) - place.x;
    // An arm comes home past where it set out as easily as short of it. A swing the other way has
    // nearly half of its own way there.
    if (side && OPPOSITE[side.swing] === swing && back < Math.max(2 * place.size, 0.45 * far))
      return null;
    told = { swing, first: t, t, on: true };
    if (OPPOSITE[swing]) {
      // Twice to one side: home is where the first one set out.
      if (side?.swing === swing) from.push(side.home);
      const home = swing === 'left' ? Math.min(...from) : Math.max(...from);
      side = { swing, home, out: Math.abs(place.x - home), away: t };
    }
    return swing;
  };

  return {
    read,
    forget() {
      told = null;
      side = null;
    },
    reset() {
      past = [];
      was = [];
      running = { swing: null, count: 0 };
    },
  };
}
