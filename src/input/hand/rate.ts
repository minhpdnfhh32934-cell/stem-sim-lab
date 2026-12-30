import type { QualityTier } from '@/perf/tiers';

/** Tracking frames per second at most, per render tier (plan step 2.6). */
export const TIER_HZ: Record<QualityTier, number> = { high: 30, medium: 30, low: 20 };

/** The recording page keeps its own rates: a lesson tuned for speed must not change the takes. */
const RECORDING = { low: 10, quickSlots: 1 } as const;

/** Steps the tracker may fall to when its frames take too long. */
const STEPS = [30, 20, 10] as const;

/** Frames in a row over the limit before the rate drops one step. */
export const SLOW_PATIENCE = 8;
/**
 * The limit, in slots. One frame is read at a time, so one that takes a little over its slot
 * already comes less often: a lower rate would only make the hand lag more.
 */
const SLOW_SLOTS = 1.5;
/** A step up is tried once frames take less than this many of its slots, well under the limit. */
const QUICK_SLOTS = 1.3;
/** So many more frames that would fit the next step up than ones that would not: it climbs back. */
export const FAST_PATIENCE = 30;

/**
 * A camera picture has just come (`now`, ms): when the next one is due if this one is sent, or null:
 * too early at this rate, and it is passed over. Sent later it would be old; the next one is taken as it
 * comes. Half a slot of slack takes every picture of a camera as quick as the rate, and makes up for a late
 * one; each one sent still costs a whole slot, so no more go out than the rate allows.
 */
export function nextDue(now: number, dueAt: number, hz: number): number | null {
  const slot = 1000 / hz;
  return now < dueAt - slot / 2 ? null : Math.max(dueAt, now - slot / 2) + slot;
}

/**
 * Own overload ladder of the tracker: it lowers how often the hand is read, never the
 * simulation (the stage keeps its tier), and climbs back once frames are quick again (the first
 * ones are slow while the models warm up). `slowed` is true whenever the rate is below what the
 * tier asks, so the StatusBar can say so (CLAUDE.md: never act silently).
 */
export function createRate(
  tier: QualityTier,
  recording = false,
): {
  hz(): number;
  slowed(): boolean;
  /** Time one frame took from send to answer, in ms. */
  record(ms: number): void;
  setTier(tier: QualityTier): void;
} {
  const most = (of: QualityTier) => (recording && of === 'low' ? RECORDING.low : TIER_HZ[of]);
  const quickSlots = recording ? RECORDING.quickSlots : QUICK_SLOTS;
  let target = most(tier);
  let hz = target;
  let over = 0;
  let quick = 0;
  return {
    hz: () => hz,
    slowed: () => hz < target,
    record(ms) {
      if (!Number.isFinite(ms) || ms < 0) return;
      const lower = STEPS.find((s) => s < hz) ?? hz;
      const higher = STEPS.findLast((s) => s > hz && s <= target) ?? hz;
      over = ms > (SLOW_SLOTS * 1000) / hz ? over + 1 : 0;
      // One late frame in four is common: were they to start the count again, one busy second would
      // leave the hand at the lowest rate for minutes.
      if (ms <= (quickSlots * 1000) / higher) quick++;
      else quick = recording ? 0 : Math.max(0, quick - 1);
      if (over >= SLOW_PATIENCE) hz = lower;
      else if (quick >= FAST_PATIENCE) hz = higher;
      else return;
      over = 0;
      quick = 0;
    },
    /** A new tier starts the ladder again from its own rate. */
    setTier(next) {
      target = most(next);
      hz = target;
      over = 0;
      quick = 0;
    },
  };
}
