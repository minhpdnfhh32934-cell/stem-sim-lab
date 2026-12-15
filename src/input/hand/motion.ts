import { MOTION_FEATURES_LENGTH } from './features';
import type { ArmMotion } from './types';

export const MOTION_MIN_VALID_FRACTION = 0.8;
export const MOTION_DIRECTION_RATIO = 2;
export const MOTION_FIRING_CONSECUTIVE = 3;
export const MOTION_REFRACTORY_MS = 1000;

export interface MotionRuleThresholds {
  swipe: number;
  raise: number;
  push: number;
}

export function motionRule(f: Float64Array, th: MotionRuleThresholds): ArmMotion | null {
  if (f.length !== MOTION_FEATURES_LENGTH || (f[16] ?? 0) < MOTION_MIN_VALID_FRACTION) {
    return null;
  }
  const deltaWx = f[0] ?? Number.NaN;
  const deltaWy = f[1] ?? Number.NaN;
  const deltaHs = f[3] ?? Number.NaN;
  if (deltaWx > th.swipe && Math.abs(deltaWx) > MOTION_DIRECTION_RATIO * Math.abs(deltaWy)) {
    return 'swipeRight';
  }
  if (deltaWx < -th.swipe && Math.abs(deltaWx) > MOTION_DIRECTION_RATIO * Math.abs(deltaWy)) {
    return 'swipeLeft';
  }
  if (deltaWy > th.raise && Math.abs(deltaWy) > MOTION_DIRECTION_RATIO * Math.abs(deltaWx)) {
    return 'raise';
  }
  if (deltaHs > th.push) {
    return 'push';
  }
  if (deltaHs < -th.push) {
    return 'pull';
  }
  return null;
}

export interface FiringOptions {
  theta: number;
  consecutive: number;
  refractoryMs: number;
}

export function createFiring(options: FiringOptions): {
  update(label: ArmMotion | null, probability: number, tMs: number): ArmMotion | null;
  reset(): void;
} {
  if (
    !Number.isFinite(options.theta) ||
    !Number.isInteger(options.consecutive) ||
    options.consecutive < 1 ||
    !Number.isFinite(options.refractoryMs) ||
    options.refractoryMs < 0
  ) {
    throw new RangeError('Invalid firing configuration');
  }

  let candidate: ArmMotion | null = null;
  let wins = 0;
  let refractoryUntil = Number.NEGATIVE_INFINITY;

  function clearCandidate(): void {
    candidate = null;
    wins = 0;
  }

  return {
    update(label, probability, tMs) {
      if (!Number.isFinite(tMs) || !Number.isFinite(probability)) {
        clearCandidate();
        return null;
      }
      if (tMs < refractoryUntil) {
        clearCandidate();
        return null;
      }
      if (label === null || probability < options.theta) {
        clearCandidate();
        return null;
      }
      if (candidate === label) {
        wins++;
      } else {
        candidate = label;
        wins = 1;
      }
      if (wins < options.consecutive) {
        return null;
      }
      refractoryUntil = tMs + options.refractoryMs;
      clearCandidate();
      return label;
    },
    reset() {
      clearCandidate();
      refractoryUntil = Number.NEGATIVE_INFINITY;
    },
  };
}
