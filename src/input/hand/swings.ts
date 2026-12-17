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
const { sure, readings, rest, back, palm: nearer } = model.fire;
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

/** How likely each of `model.kinds` ends now; null without a whole window. `features` of hand_swings.py. */
export function swingChances(past: readonly HandPlace[]): number[] | null {
  const last = past.at(-1);
  if (!last) return null;
  const way = Array.from({ length: points - 1 }, (_, k) =>
    between(past, last.t - (points - 1 - k) * step),
  );
  if (!way.every((r) => r !== null)) return null;
  const size = Math.exp(mean([...way, last].map((r) => Math.log(r.size))));
  return chancesOf(model.layers, [
    ...way.map((r) => (r.x - last.x) / size / 4),
    ...way.map((r) => (r.y - last.y) / size / 4),
    ...way.map((r) => Math.log(r.size / last.size)),
  ]);
}

/**
 * Tells the swings of one hand from the way of its palm over the last 0.6 s, with a small network
 * trained on simulated arms only (docs/HAND_SIGNS.md). The fingers are not looked at: the caller
 * says whether the hand is a fist, since what another hand does is no swing. Give it each picture the
 * hand is in; it answers with the swing that picture ends, once.
 */
export function createSwings(): {
  read(place: HandPlace, fist: boolean): Swing | null;
  /** The hand is another one, or what it did does not count: no swing begins before now. */
  reset(): void;
} {
  let past: HandPlace[] = [];
  let running: { swing: Swing | null; count: number } = { swing: null, count: 0 };
  let told: { swing: Swing; t: number } | null = null;

  const read = (place: HandPlace, fist: boolean): Swing | null => {
    const { t } = place;
    past = [...past.filter((r) => r.t < t && t - r.t <= points * step + gap), place];
    if (!fist) {
      running = { swing: null, count: 0 };
      return null;
    }
    const chances = swingChances(past)?.slice(1) ?? [];
    const best = Math.max(...chances);
    let swing = best >= sure ? (model.kinds[chances.indexOf(best) + 1] as Swing) : null;
    if (swing === 'push') {
      // Fingers that open make the hand larger as a push does, but not the palm.
      const start = between(past, t - (points - 1) * step);
      if (!start || Math.log(place.palm / start.palm) < nearer) swing = null;
    }
    running = { swing, count: swing && swing === running.swing ? running.count + 1 : 1 };
    if (!swing) return null;
    const since = told ? t - told.t : Number.POSITIVE_INFINITY;
    // The same swing still going on.
    if (told?.swing === swing && since < rest) told.t = t;
    if (running.count < readings || since < rest) return null;
    // An arm swung to one side comes home by the other.
    if (told && OPPOSITE[told.swing] === swing && since < back) return null;
    told = { swing, t };
    return swing;
  };

  return {
    read,
    reset() {
      past = [];
      running = { swing: null, count: 0 };
      told = null;
    },
  };
}
