import { create } from 'zustand';
import type { ParamDef, Params, PhysicsScene } from '@/physics/types';
import type { History } from './history';
import { useSimStore } from './simStore';

/**
 * Before / after (gallery pattern 060): the learner pins the current run, changes a parameter and
 * sees the new path over the pinned one (dashed). The ghost is a copy of the trail the run showed
 * (its recorded samples; an orbit's exact lap), so it carries the same accuracy as the run itself.
 */

type Pt = { x: number; y: number };

export interface Ghost {
  sceneId: string;
  tracks: Pt[][];
  params: Params;
  /**
   * The pinned run's recorded samples (the graphs draw them dashed): the same state
   * objects the history kept (it never changes one after recording), never recomputed.
   */
  run: { times: number[]; states: Float64Array[] };
}

/** Simulated time a trail shows in full (s), and how far apart the samples it joins may be. */
const MINUTE = 60;
const FARTHEST = MINUTE / 1100;

/**
 * Where the latest minute of a run without an end starts (the index of its first sample, up to
 * `end`) and which samples it needs. Spread over the whole run, the samples joined move apart and
 * the lines between them leave the path (31 px at the pendulum after 199 s).
 */
function latestMinute(
  history: Pick<History, 'times' | 'indexAt'>,
  end: number,
): { from: number; stride: number } {
  const from = Math.max(0, history.indexAt((history.times[end - 1] ?? 0) - MINUTE));
  const stride = Math.max(1, Math.floor((end - from) / 1100));
  // On a multiple of the step: the same samples from one frame to the next, so nothing shimmers.
  return { from: from - (from % stride), stride };
}

/**
 * Samples `start` to `last`: every `stride`-th, and as many as were kept where those would be too
 * far apart (a run played slowly, then fast, has few of them there).
 */
function samples(
  { times, states }: Pick<History, 'times' | 'states'>,
  start: number,
  last: number,
  stride: number,
): Float64Array[] {
  const kept: Float64Array[] = [];
  let at = -Infinity;
  for (let i = start; i <= last; i++) {
    const s = states[i];
    if (!s) continue;
    if ((i - start) % stride !== 0 && i < last && (times[i + 1] ?? 0) - at <= FARTHEST) continue;
    kept.push(s);
    at = times[i] ?? 0;
  }
  return kept;
}

/** Places after one sample, up to and at the next, and what they were worked out from. */
interface Stretch {
  of: readonly unknown[];
  places: Pt[][];
}
/** By the sample a stretch ends at. A sample never changes once recorded: worked out once. */
const known = new WeakMap<Float64Array, Stretch>();

/**
 * The places of these samples, then of the state `now`, one track per body. Where the line between
 * two would leave the path (a fast run) stand the places of the states between: a pendulum's angle
 * passes through every value in between, so its trail follows the arc a straight line cuts across.
 */
function tracksOf(
  states: readonly Float64Array[],
  { trail, view }: Pick<PhysicsScene, 'trail' | 'view'>,
  params: Params,
  now?: Float64Array,
): Pt[][] {
  const tracks: Pt[][] = [];
  if (!trail) return tracks;
  const { xMin, xMax } = view(params);
  const width = xMax - xMin;
  /** The farthest two places of one body stand apart. */
  const apart = (a: Pt[], b: Pt[]) =>
    Math.max(...a.map((p, k) => Math.hypot((b[k] ?? p).x - p.x, (b[k] ?? p).y - p.y)));
  // Halved until no line is long, nor its middle 1/800 of the view (a pixel) off the path.
  const between = (s0: Float64Array, a: Pt[], s1: Float64Array, b: Pt[], depth = 7): Pt[][] => {
    const length = apart(a, b);
    if (depth === 0 || length < width / 90) return [];
    const s = s0.map((v, i) => (v + (s1[i] ?? v)) / 2);
    const mid = trail(s, params);
    const line = a.map((p, k) => ({ x: (p.x + (b[k] ?? p).x) / 2, y: (p.y + (b[k] ?? p).y) / 2 }));
    if (length < width / 8 && apart(line, mid) < width / 800) return [];
    return [...between(s0, a, s, mid, depth - 1), mid, ...between(s, mid, s1, b, depth - 1)];
  };
  const stretch = (before: Float64Array | undefined, s: Float64Array): Pt[][] => {
    const places = trail(s, params);
    return before ? [...between(before, trail(before, params), s, places), places] : [places];
  };
  const add = (stretches: Pt[][]) => {
    for (const places of stretches) places.forEach((pt, k) => (tracks[k] ??= []).push(pt));
  };
  states.forEach((s, i) => {
    const of = [states[i - 1], trail, params];
    let was = known.get(s);
    if (!was || of.some((v, k) => v !== was?.of[k])) {
      was = { of, places: stretch(states[i - 1], s) };
      known.set(s, was);
    }
    add(was.places);
  });
  // Never kept: the state on screen is one array, written again at every frame.
  if (now) add(stretch(states.at(-1), now));
  return tracks;
}

/** Points of a whole lap: the sharp end of the longest orbit on the slider stays within 1 px. */
const LAP_POINTS = 720;

/**
 * The latest lap of an orbit up to time `t`, from its closed form; null for a lesson without one.
 * Never from the samples: those of a fast lap fall on a few of its places (two at 10 Hz: a diameter).
 */
function lapStates(
  {
    period,
    exactState,
    engineParams,
  }: Pick<PhysicsScene, 'period' | 'exactState' | 'engineParams'>,
  params: Params,
  t: number,
): Float64Array[] | null {
  if (!period || !exactState) return null;
  const at = (time: number) => exactState(engineParams?.(params) ?? params, time);
  const lap = period(params);
  const step = lap / LAP_POINTS;
  // Every later lap is drawn as the second, the same path: far into a run the steps of a tiny lap
  // are lost in rounding, and counting them never came to the end.
  const end = t < lap ? t : lap + (t % lap);
  const from = Math.max(0, end - lap);
  const states = [at(from)];
  // On multiples of the step: the same places from one frame to the next.
  for (let k = Math.floor(from / step) + 1; k * step < end; k++) states.push(at(k * step));
  return states;
}

type TrailScene = Pick<
  PhysicsScene,
  'trail' | 'view' | 'endless' | 'period' | 'exactState' | 'engineParams'
>;

/**
 * The trail of a lesson without an end, `end` samples into its run, at `now` (its state at time
 * `t`): an orbit's latest lap, or a run's `earlierPlaces` and its latest minute.
 */
export function endlessTracks(
  history: Pick<History, 'times' | 'states' | 'indexAt'>,
  scene: TrailScene,
  params: Params,
  end: number,
  now: Float64Array,
  t: number,
): Pt[][] {
  const { trail } = scene;
  // Started over and nothing answered yet: `now` and `t` are still the run before.
  if (end === 0) return [];
  const lap = lapStates(scene, params, t);
  if (lap && trail) {
    const tracks: Pt[][] = [];
    for (const s of [...lap, now]) trail(s, params).forEach((pt, k) => (tracks[k] ??= []).push(pt));
    return tracks;
  }
  const minute = latestMinute(history, end);
  const latest = samples(history, minute.from, end - 1, minute.stride);
  return [
    ...earlierPlaces(history, scene, params, minute),
    ...tracksOf(latest, scene, params, now),
  ];
}

/** Steps in one piece of `earlierPlaces`. */
const PIECE = 40;

/** A cell of `earlierPlaces` and the eight around it, in its numbering (x · 1e5 + y). */
const AROUND = [0, 1, -1, 1e5, -1e5, 1e5 + 1, 1e5 - 1, 1 - 1e5, -1 - 1e5];

/** The last answer of `earlierPlaces` and what it was worked out from. */
let last: { of: readonly unknown[]; pieces: Pt[][] } = { of: [], pieces: [] };

/**
 * What the latest minute (from sample `from` on) leaves out of a run that need not repeat: a damped
 * swing, a body the learner pulled. In pieces, oldest first, and only the pieces that came to a
 * place no earlier one did (to within 1/200 of the view's width): the others would be drawn over
 * them. So every place of the run shows, and the drawing stays small however long the run is.
 */
export function earlierPlaces(
  history: Pick<History, 'times' | 'states'>,
  scene: Pick<PhysicsScene, 'trail' | 'view'>,
  params: Params,
  { from, stride }: { from: number; stride: number },
): Pt[][] {
  if (from <= 0) return [];
  // Its last point is the next piece's first: no gap between two that stay.
  const piece = (start: number, end: number) =>
    tracksOf(samples(history, start, end, stride), scene, params);
  const step = PIECE * stride;
  const whole = from - (from % step);
  // Whole pieces are worked out once, not at every frame: a sample never changes once recorded.
  const of = [history.states[0], history.states[whole], whole, stride, scene.trail, params];
  if (of.some((v, i) => v !== last.of[i])) {
    const { xMin, xMax } = scene.view(params);
    const cell = (xMax - xMin) / 400;
    const cellOf = (pt: Pt) => Math.round(pt.x / cell) * 1e5 + Math.round(pt.y / cell);
    /** The cells the pieces kept so far came to, per body. */
    const been: Set<number>[] = [];
    const pieces: Pt[][] = [];
    for (let start = 0; start < whole; start += step) {
      const tracks = piece(start, start + step);
      const isNew = tracks.some((track, k) =>
        track.some((pt) => !AROUND.some((d) => been[k]?.has(cellOf(pt) + d))),
      );
      if (!isNew) continue;
      pieces.push(...tracks);
      tracks.forEach((track, k) => {
        for (const pt of track) (been[k] ??= new Set()).add(cellOf(pt));
      });
    }
    last = { of, pieces };
  }
  return [...last.pieces, ...piece(whole, from)];
}

/**
 * Trail points of a recorded run, one track per body: at most 601 points each, always ending on the
 * last recorded state (the landing point matters for a comparison); a lesson without an end gives
 * its `endlessTracks`.
 */
export function recordedTracks(
  history: Pick<History, 'times' | 'states' | 'length' | 'duration' | 'indexAt'>,
  scene: Omit<TrailScene, 'view'> & Partial<Pick<PhysicsScene, 'view'>>,
  params: Params,
): Pt[][] {
  const { trail, view } = scene;
  const end = history.length;
  const last = history.states[end - 1];
  if (!trail || !last) return [];
  if (scene.endless && view)
    return endlessTracks(history, { ...scene, view }, params, end, last, history.duration);
  const stride = Math.max(1, Math.ceil(end / 600));
  const tracks: Pt[][] = [];
  history.states.forEach((s, i) => {
    if (i % stride === 0 || i === end - 1)
      trail(s, params).forEach((pt, k) => (tracks[k] ??= []).push(pt));
  });
  return tracks;
}

/** Parameters whose value differs between the pinned run and now (shown under the legend). */
export function changedParams(defs: readonly ParamDef[], before: Params, now: Params): ParamDef[] {
  return defs.filter((d) => {
    const a = before[d.key];
    const b = now[d.key];
    if (a === undefined || b === undefined) return a !== b;
    return Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  });
}

interface CompareState {
  ghost: Ghost | null;
  pin: (ghost: Ghost) => void;
  clear: () => void;
}

export const useCompareStore = create<CompareState>()((set) => ({
  ghost: null,
  pin: (ghost) => {
    set({ ghost });
  },
  clear: () => {
    set({ ghost: null });
  },
}));

// A pinned run belongs to its topic: opening another one drops it.
useSimStore.subscribe((s, prev) => {
  if (s.scene?.id !== prev.scene?.id && useCompareStore.getState().ghost) {
    useCompareStore.getState().clear();
  }
});

/**
 * Pins the run just recorded for comparison (its trail as dashed ghosts), or clears the pinned
 * one (the stage tool bar). Nothing is pinned without a trail.
 */
export function togglePin(
  history: Pick<History, 'times' | 'states' | 'length' | 'duration' | 'indexAt'>,
): void {
  const { scene, params } = useSimStore.getState();
  if (useCompareStore.getState().ghost || !scene) {
    useCompareStore.getState().clear();
    return;
  }
  const kept = { ...params };
  const tracks = recordedTracks(history, scene, kept);
  if (tracks.some((tr) => tr.length > 1)) {
    const run = {
      times: history.times.slice(0, history.length),
      states: history.states.slice(0, history.length),
    };
    useCompareStore.getState().pin({ sceneId: scene.id, tracks, params: kept, run });
  }
}
