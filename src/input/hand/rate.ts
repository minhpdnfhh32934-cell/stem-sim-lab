import type { QualityTier } from '@/perf/tiers';

/** Tracking frames per second per render tier (plan step 2.6). */
export const TIER_HZ: Record<QualityTier, number> = { high: 30, medium: 20, low: 10 };

/** Steps the tracker may fall to when a frame takes longer than its slot. */
const STEPS = [30, 20, 10] as const;

/** Frames in a row over the slot before the rate drops one step. */
export const SLOW_PATIENCE = 8;

/**
 * Own overload ladder of the tracker: it lowers how often the hand is read, never the
 * simulation (the stage keeps its tier). `slowed` is true whenever the rate is below what the
 * tier asks, so the StatusBar can say so (CLAUDE.md: never act silently).
 */
export function createRate(tier: QualityTier): {
  hz(): number;
  slowed(): boolean;
  /** Time one frame took from send to answer, in ms. */
  record(ms: number): void;
  setTier(tier: QualityTier): void;
} {
  let target = TIER_HZ[tier];
  let hz = target;
  let over = 0;
  return {
    hz: () => hz,
    slowed: () => hz < target,
    record(ms) {
      if (!Number.isFinite(ms) || ms < 0) return;
      over = ms > 1000 / hz ? over + 1 : 0;
      if (over < SLOW_PATIENCE) return;
      over = 0;
      const lower = STEPS.find((s) => s < hz);
      if (lower !== undefined) hz = lower;
    },
    /** A new tier starts the ladder again from its own rate. */
    setTier(next) {
      target = TIER_HZ[next];
      hz = target;
      over = 0;
    },
  };
}
