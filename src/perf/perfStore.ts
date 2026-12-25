import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { BenchmarkResult } from './benchmark';
import {
  TIERS,
  lowerTier,
  type QualityPreference,
  type QualityTier,
  type TierConfig,
} from './tiers';

export interface PerfState {
  preference: QualityPreference;
  benchmark: BenchmarkResult | null;
  benchmarking: boolean;
  /** Smoothed frames per second while a simulation renders; null when idle. */
  fps: number | null;
  /** Actual simulated-time speed ratio vs requested (1 = on time, <1 = slow motion). */
  timeScale: number;
  /**
   * Degradation ladder, rung 1 (MASTER_PROMPT §5): drawing is one tier lower after sustained
   * overload. Visual only — the numbers never change. Cleared when another topic opens.
   */
  degraded: boolean;
  /**
   * The rung before it, 3D views only: the picture is drawn with half the pixels and stretched
   * (`COARSE_PIXELS`), so a slow graphics card keeps 3D where the lower tier would be the 2D picture.
   */
  coarse: boolean;
  /** Last JS heap reading (MB) from the memory watchdog; null when not available. */
  memoryMB: number | null;
  setPreference: (p: QualityPreference) => void;
  setBenchmark: (b: BenchmarkResult) => void;
  setBenchmarking: (on: boolean) => void;
  setFps: (fps: number | null) => void;
  setTimeScale: (s: number) => void;
}

export const usePerfStore = create<PerfState>()(
  persist(
    (set, get) => ({
      preference: 'auto',
      benchmark: null,
      benchmarking: false,
      fps: null,
      timeScale: 1,
      degraded: false,
      coarse: false,
      memoryMB: null,
      setPreference: (preference) => {
        set({ preference });
      },
      setBenchmark: (benchmark) => {
        set({ benchmark, benchmarking: false });
      },
      setBenchmarking: (benchmarking) => {
        set({ benchmarking });
      },
      setFps: (fps) => {
        set({ fps });
      },
      setTimeScale: (timeScale) => {
        // Every `set` writes to localStorage, and a running lesson reports this 10 times a second.
        if (timeScale !== get().timeScale) set({ timeScale });
      },
    }),
    {
      name: 'stemsim.perf',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ preference, benchmark }) => ({ preference, benchmark }),
    },
  ),
);

/** Tier chosen by the user, else by the benchmark, else "medium" (before degradation). */
export function chosenTier(s: Pick<PerfState, 'preference' | 'benchmark'>): QualityTier {
  if (s.preference !== 'auto') return s.preference;
  return s.benchmark?.tier ?? 'medium';
}

/** Tier actually in effect: the chosen tier, one step lower while degraded. */
export function effectiveTier(
  s: Pick<PerfState, 'preference' | 'benchmark'> & Partial<Pick<PerfState, 'degraded'>>,
): QualityTier {
  const tier = chosenTier(s);
  return s.degraded ? lowerTier(tier) : tier;
}

/**
 * localStorage key the end-to-end tests set (tests/e2e/storage-state.json): the CI runner draws
 * WebGL in software, so the ladder would swap 3D views for their 2D pictures mid-test. Read only
 * by the dev server; a build never skips the ladder.
 */
export const E2E_NO_OVERLOAD_KEY = 'stemsim.e2e.noOverload';

/** Whether the app lowered the quality by itself (the notices ask this: it is never silent). */
export const loweredByApp = (s: Pick<PerfState, 'degraded' | 'coarse'>): boolean =>
  s.degraded || s.coarse;

const ladderOff = () => import.meta.env.DEV && localStorage.getItem(E2E_NO_OVERLOAD_KEY) === '1';

/** Called by 2D render loops when a FrameMonitor reports sustained overload. */
export function reportOverload(): void {
  if (ladderOff()) return;
  const s = usePerfStore.getState();
  if (!s.degraded && effectiveTier(s) !== 'low') usePerfStore.setState({ degraded: true });
}

/** The same for a 3D view: fewer pixels first, the lower tier only if it is still too slow. */
export function report3dOverload(): void {
  if (ladderOff()) return;
  if (usePerfStore.getState().coarse) reportOverload();
  else usePerfStore.setState({ coarse: true });
}

export function useTierConfig(): TierConfig {
  const tier = usePerfStore(effectiveTier);
  return TIERS[tier];
}
