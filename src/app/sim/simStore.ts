import { create } from 'zustand';
import type { LocalizedText } from '@/core/data/dataset';
import type { ParamSource, Params, PhysicsScene } from '@/physics/types';

/**
 * React-visible state of the open physics simulation. High-frequency data (every frame)
 * lives in the SimRuntime, not here; this store is updated at ~10 Hz.
 */
export interface SimStoreState {
  scene: PhysicsScene | null;
  /** The scene last asked for: the one loading, failed or open (null once closed). */
  requested: string | null;
  /** The library topic whose row of simulations is on screen (#454); null once closed. */
  lesson: string | null;
  loading: boolean;
  error: string | null;
  params: Params;
  sources: Record<string, ParamSource>;
  /** The current values came from the learner, a demonstration, or programmatic setup. */
  lastChangeOrigin: 'learner' | 'observe' | 'system';
  validation: LocalizedText[];
  intervened: boolean;
  /** Measured relative energy drift (one significant digit) above `DRIFT_WARN`, else 0 (#205 C2). */
  energyDrift: number;
  finished: boolean;
  /** Oldest recorded time: 0, or the start of a long endless run's latest stretch (#205 C1). */
  start: number;
  /** Longest recorded simulated time (s). */
  duration: number;
  /** Time shown while scrubbing a recorded run; null when live. */
  scrubTime: number | null;
  selected: string | null;
  /** Problem the simulation came from (AI mode): text and the answer ids it asks for. */
  problem: { text: string; questions: string[] } | null;
  vectors: boolean;
  trail: boolean;
  stopwatch: boolean;
  /** Increments whenever recorded data changes (graphs/table refresh). */
  dataVersion: number;
  /** Increments ~10 Hz while running (inspector live values). */
  tick: number;
  /** Increments when the camera should re-frame the scene. */
  fitRequest: number;
}

export const useSimStore = create<SimStoreState>()(() => ({
  scene: null,
  requested: null,
  lesson: null,
  loading: false,
  error: null,
  params: {},
  sources: {},
  lastChangeOrigin: 'system',
  validation: [],
  intervened: false,
  energyDrift: 0,
  finished: false,
  start: 0,
  duration: 0,
  scrubTime: null,
  selected: null,
  problem: null,
  vectors: true,
  trail: true,
  stopwatch: false,
  dataVersion: 0,
  tick: 0,
  fitRequest: 0,
}));
