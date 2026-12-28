import { create } from 'zustand';
import type { ParamDef, Params, PhysicsScene } from '@/physics/types';
import type { History } from './history';
import { useSimStore } from './simStore';

/**
 * Before / after (gallery pattern 060): the learner pins the current run, changes a parameter and
 * sees the new path over the pinned one (dashed). Nothing is computed for the ghost: it is a copy
 * of the trail the engine already recorded, so it carries the same accuracy as the run itself.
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

/**
 * The samples a trail joins (first index and step, up to index `end`) in a lesson without an end:
 * its latest 60 s of simulated time (points at most 1/20 s apart at ×1), or its latest lap when that
 * takes longer (a clock's hands). Spread over the whole run, the points move apart and the lines
 * between them leave the path (31 px at the pendulum after 199 s).
 */
export function latestLap(
  history: Pick<History, 'times' | 'indexAt'>,
  end: number,
  lap = 0,
): { from: number; stride: number } {
  const from = Math.max(0, history.indexAt((history.times[end - 1] ?? 0) - Math.max(60, lap)));
  const stride = Math.max(1, Math.floor((end - from) / 1100));
  // On a multiple of the step: the same samples from one frame to the next, so nothing shimmers.
  return { from: from - (from % stride), stride };
}

/** Steps in one piece of `earlierPlaces`. */
const PIECE = 40;

/** A cell of `earlierPlaces` and the eight around it, in its numbering (x · 1e5 + y). */
const AROUND = [0, 1, -1, 1e5, -1e5, 1e5 + 1, 1e5 - 1, 1 - 1e5, -1 - 1e5];

/** The last answer of `earlierPlaces` and what it was worked out from. */
let last: { of: readonly unknown[]; pieces: Pt[][] } = { of: [], pieces: [] };

/**
 * What the `latestLap` (from sample `from` on) leaves out of a run that need not repeat: a damped
 * swing, a body the learner pulled. In pieces, oldest first, and only the pieces that came to a
 * place no earlier one did (to within 1/200 of the view's width): the others would be drawn over
 * them. So every place of the run shows, and the drawing stays small however long the run is.
 */
export function earlierPlaces(
  history: Pick<History, 'states'>,
  scene: Pick<PhysicsScene, 'trail' | 'period' | 'view'>,
  params: Params,
  { from, stride }: { from: number; stride: number },
): Pt[][] {
  const { trail } = scene;
  // Laps all the same: the latest one shows them all.
  if (!trail || scene.period || from <= 0) return [];
  // Its last point is the next piece's first: no gap between two that stay.
  const piece = (start: number, end: number): Pt[][] => {
    const tracks: Pt[][] = [];
    for (let i = start; i <= end; i += stride) {
      const s = history.states[i];
      if (s) trail(s, params).forEach((pt, k) => (tracks[k] ??= []).push(pt));
    }
    return tracks;
  };
  const step = PIECE * stride;
  const whole = from - (from % step);
  // Whole pieces are worked out once, not at every frame: a sample never changes once recorded.
  const of = [history.states[0], history.states[whole], whole, stride, trail, params];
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
 * Trail points of a recorded run, one track per body (at most 601 points each, or the
 * `latestLap` of a run without an end, then its `earlierPlaces`).
 */
export function recordedTracks(
  history: Pick<History, 'times' | 'states' | 'length' | 'indexAt'>,
  scene: Pick<PhysicsScene, 'trail' | 'endless' | 'period'> & Partial<Pick<PhysicsScene, 'view'>>,
  params: Params,
): Pt[][] {
  const tracks: Pt[][] = [];
  if (!scene.trail) return tracks;
  const end = history.length;
  const { from, stride } = scene.endless
    ? latestLap(history, end, scene.period?.(params))
    : { from: 0, stride: Math.max(1, Math.ceil(end / 600)) };
  for (let i = from; i < end; i += stride) {
    const s = history.states[i];
    if (!s) continue;
    scene.trail(s, params).forEach((pt, k) => {
      (tracks[k] ??= []).push(pt);
    });
  }
  // Always end on the last recorded state (the landing point matters for a comparison).
  const last = history.states[end - 1];
  if (last && (end - 1 - from) % stride !== 0) {
    scene.trail(last, params).forEach((pt, k) => {
      (tracks[k] ??= []).push(pt);
    });
  }
  const { view } = scene;
  if (scene.endless && view)
    tracks.push(...earlierPlaces(history, { ...scene, view }, params, { from, stride }));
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
export function togglePin(history: Pick<History, 'times' | 'states' | 'length' | 'indexAt'>): void {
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
