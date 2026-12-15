import { armOf } from './arm';
import { pinchRatio } from './gestures';
import type { ArmSample, HandFrame, Point3, PoseFrame } from './types';

export const FEATURE_VERSION = 1;
export const HAND_FEATURES_LENGTH = 65;
export const MOTION_FEATURES_LENGTH = 17;
export const MOTION_SEQUENCE_LENGTH = 88;
export const ARM_SIDE_MAX_DISTANCE = 0.5;
export const FEATURE_EPSILON = 1e-6;
export const STANDARD_DEVIATION_FLOOR = 1e-6;
export const MOTION_BUFFER_MS = 2000;
export const MOTION_BRACKET_MS = 150;
export const MOTION_GRID_POINTS = 11;
export const MOTION_WINDOW_MS = 1000;
export const MOTION_GRID_HZ = 10;
export const MOTION_STEP_INPUTS = 8;
export const MAX_MISSING_MOTION_POINTS = 3;

export const ARM_CHANNELS = ['wx', 'wy', 'wz', 'ex', 'ey', 'hs', 'reach'] as const;
export type ArmChannel = (typeof ARM_CHANNELS)[number];

export interface MotionWindow {
  ch: Record<ArmChannel, Float64Array>;
  valid: Uint8Array;
}

interface TimedSample {
  sentAtMs: number;
  sample: ArmSample | null;
}

function finitePoint(point: Point3 | undefined): point is Point3 {
  return (
    point !== undefined &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Number.isFinite(point.z)
  );
}

function distance(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function finiteSample(sample: ArmSample): boolean {
  return ARM_CHANNELS.every((channel) => Number.isFinite(sample[channel]));
}

export function handFeatures(world: Point3[], handedness: 'Left' | 'Right'): Float64Array | null {
  if (world.length !== 21 || world.some((point) => !finitePoint(point))) {
    return null;
  }

  const wrist = world[0];
  const palmPoint = world[9];
  if (!wrist || !palmPoint) {
    return null;
  }
  const scale = distance(palmPoint, wrist);
  if (!Number.isFinite(scale) || scale < FEATURE_EPSILON) {
    return null;
  }

  const mirror = handedness === 'Left' ? -1 : 1;
  const result = new Float64Array(HAND_FEATURES_LENGTH);
  for (let index = 1; index <= 20; index++) {
    const point = world[index];
    if (!point) {
      return null;
    }
    const offset = (index - 1) * 3;
    result[offset] = (mirror * (point.x - wrist.x)) / scale;
    result[offset + 1] = (point.y - wrist.y) / scale;
    result[offset + 2] = (point.z - wrist.z) / scale;
  }

  const pinch = pinchRatio(world);
  result[60] = Math.min(pinch, 3);

  const ratios = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ] as const;
  for (let index = 0; index < ratios.length; index++) {
    const pair = ratios[index];
    if (!pair) {
      return null;
    }
    const tip = world[pair[0]];
    const pip = world[pair[1]];
    if (!tip || !pip) {
      return null;
    }
    const denominator = distance(pip, wrist);
    const ratio = denominator === 0 ? 3 : distance(tip, wrist) / denominator;
    result[61 + index] = Math.min(3, Math.max(0, ratio));
  }

  return result;
}

function distance2Aspect(a: Point3, b: Point3, aspect: number): number {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

export function armSample(
  hand: HandFrame | null,
  pose: PoseFrame | null,
  aspect: number,
): ArmSample | null {
  if (!hand || !pose || !Number.isFinite(aspect)) {
    return null;
  }
  const handWrist = hand.image[0];
  const handPalm = hand.image[9];
  const leftShoulder = pose.image[11];
  const rightShoulder = pose.image[12];
  if (
    !finitePoint(handWrist) ||
    !finitePoint(handPalm) ||
    !finitePoint(leftShoulder) ||
    !finitePoint(rightShoulder)
  ) {
    return null;
  }

  const shoulderWidth = distance2Aspect(leftShoulder, rightShoulder, aspect);
  if (!Number.isFinite(shoulderWidth) || shoulderWidth < FEATURE_EPSILON) {
    return null;
  }

  const leftWrist = pose.image[15];
  const rightWrist = pose.image[16];
  const leftDistance = finitePoint(leftWrist)
    ? distance2Aspect(leftWrist, handWrist, aspect) / shoulderWidth
    : Number.POSITIVE_INFINITY;
  const rightDistance = finitePoint(rightWrist)
    ? distance2Aspect(rightWrist, handWrist, aspect) / shoulderWidth
    : Number.POSITIVE_INFINITY;
  const side = leftDistance <= rightDistance ? 'left' : 'right';
  if (Math.min(leftDistance, rightDistance) > ARM_SIDE_MAX_DISTANCE) {
    return null;
  }

  const arm = armOf(pose, side, aspect);
  if (!arm?.visible) {
    return null;
  }
  const shoulder = arm.shoulder;
  const elbow = arm.elbow;
  const wrist = arm.wrist;
  const sample: ArmSample = {
    wx: -((wrist.x - shoulder.x) * aspect) / shoulderWidth,
    wy: -(wrist.y - shoulder.y) / shoulderWidth,
    wz: (wrist.z - shoulder.z) / shoulderWidth,
    ex: -((elbow.x - shoulder.x) * aspect) / shoulderWidth,
    ey: -(elbow.y - shoulder.y) / shoulderWidth,
    hs: Math.log(distance2Aspect(handWrist, handPalm, aspect) / shoulderWidth),
    reach: arm.reach,
  };
  return finiteSample(sample) ? sample : null;
}

function interpolateSample(a: ArmSample, b: ArmSample, ratio: number): ArmSample {
  const sample = {} as ArmSample;
  for (const channel of ARM_CHANNELS) {
    sample[channel] = a[channel] + (b[channel] - a[channel]) * ratio;
  }
  return sample;
}

function fillMissing(values: Float64Array, valid: Uint8Array): void {
  let first = 0;
  while (first < valid.length && valid[first] === 0) {
    first++;
  }
  if (first === valid.length) {
    return;
  }
  for (let index = 0; index < first; index++) {
    values[index] = values[first] ?? 0;
  }

  let left = first;
  while (left < valid.length - 1) {
    let right = left + 1;
    while (right < valid.length && valid[right] === 0) {
      right++;
    }
    if (right === valid.length) {
      for (let index = left + 1; index < valid.length; index++) {
        values[index] = values[left] ?? 0;
      }
      break;
    }
    const leftValue = values[left] ?? 0;
    const rightValue = values[right] ?? leftValue;
    const span = right - left;
    for (let index = left + 1; index < right; index++) {
      const ratio = (index - left) / span;
      values[index] = leftValue + (rightValue - leftValue) * ratio;
    }
    left = right;
  }
}

export function createMotionBuffer(): {
  push(sentAtMs: number, sample: ArmSample | null): void;
  windowAt(tMs: number): MotionWindow | null;
} {
  const samples: TimedSample[] = [];
  let latestTime = Number.NEGATIVE_INFINITY;

  return {
    push(sentAtMs, sample) {
      if (!Number.isFinite(sentAtMs) || (sample !== null && !finiteSample(sample))) {
        return;
      }
      latestTime = Math.max(latestTime, sentAtMs);
      if (sentAtMs < latestTime - MOTION_BUFFER_MS) {
        return;
      }
      samples.push({
        sentAtMs,
        sample: sample === null ? null : { ...sample },
      });
      samples.sort((a, b) => a.sentAtMs - b.sentAtMs);
      const oldestTime = latestTime - MOTION_BUFFER_MS;
      while (samples[0] && samples[0].sentAtMs < oldestTime) {
        samples.shift();
      }
    },
    windowAt(tMs) {
      if (!Number.isFinite(tMs)) {
        return null;
      }
      const validSamples = samples.filter(
        (entry): entry is TimedSample & { sample: ArmSample } => entry.sample !== null,
      );
      const gridSamples: Array<ArmSample | null> = [];
      const start = tMs - MOTION_WINDOW_MS;
      for (let index = 0; index < MOTION_GRID_POINTS; index++) {
        const gridTime = start + (MOTION_WINDOW_MS * index) / (MOTION_GRID_POINTS - 1);
        let exact: (TimedSample & { sample: ArmSample }) | undefined;
        let before: (TimedSample & { sample: ArmSample }) | undefined;
        let after: (TimedSample & { sample: ArmSample }) | undefined;
        for (const entry of validSamples) {
          if (entry.sentAtMs === gridTime) {
            exact = entry;
            break;
          }
          if (entry.sentAtMs < gridTime) {
            before = entry;
          } else if (!after) {
            after = entry;
          }
        }
        if (exact) {
          gridSamples.push(exact.sample);
        } else if (
          before &&
          after &&
          gridTime - before.sentAtMs <= MOTION_BRACKET_MS &&
          after.sentAtMs - gridTime <= MOTION_BRACKET_MS
        ) {
          const span = after.sentAtMs - before.sentAtMs;
          const ratio = span === 0 ? 0 : (gridTime - before.sentAtMs) / span;
          gridSamples.push(interpolateSample(before.sample, after.sample, ratio));
        } else {
          gridSamples.push(null);
        }
      }

      const valid = new Uint8Array(MOTION_GRID_POINTS);
      let missing = 0;
      for (let index = 0; index < gridSamples.length; index++) {
        if (gridSamples[index] === null) {
          missing++;
        } else {
          valid[index] = 1;
        }
      }
      if (missing > MAX_MISSING_MOTION_POINTS) {
        return null;
      }

      const ch = {} as Record<ArmChannel, Float64Array>;
      for (const channel of ARM_CHANNELS) {
        const values = new Float64Array(MOTION_GRID_POINTS);
        for (let index = 0; index < gridSamples.length; index++) {
          const sample = gridSamples[index];
          if (sample) {
            values[index] = sample[channel];
          }
        }
        fillMissing(values, valid);
        ch[channel] = values;
      }
      return { ch, valid };
    },
  };
}

const FEATURE_CHANNELS = ['wx', 'wy', 'wz', 'hs', 'reach'] as const;

export function motionFeatures(win: MotionWindow): Float64Array {
  const result = new Float64Array(MOTION_FEATURES_LENGTH);
  let featureIndex = 0;
  for (const channel of FEATURE_CHANNELS) {
    const values = win.ch[channel];
    const start = values[0] ?? 0;
    result[featureIndex++] = (values[MOTION_GRID_POINTS - 1] ?? 0) - start;
  }
  for (const channel of FEATURE_CHANNELS) {
    const values = win.ch[channel];
    const start = values[0] ?? 0;
    let maximum = Number.NEGATIVE_INFINITY;
    for (const value of values) {
      maximum = Math.max(maximum, value - start);
    }
    result[featureIndex++] = maximum;
  }
  for (const channel of FEATURE_CHANNELS) {
    const values = win.ch[channel];
    const start = values[0] ?? 0;
    let minimum = Number.POSITIVE_INFINITY;
    for (const value of values) {
      minimum = Math.min(minimum, value - start);
    }
    result[featureIndex++] = minimum;
  }
  const wx = win.ch.wx;
  const wy = win.ch.wy;
  let maxSpeed = 0;
  for (let index = 1; index < MOTION_GRID_POINTS; index++) {
    const dx = (wx[index] ?? 0) - (wx[index - 1] ?? 0);
    const dy = (wy[index] ?? 0) - (wy[index - 1] ?? 0);
    maxSpeed = Math.max(maxSpeed, Math.hypot(dx, dy) * MOTION_GRID_HZ);
  }
  result[15] = maxSpeed;
  let validCount = 0;
  for (const flag of win.valid) {
    validCount += flag === 0 ? 0 : 1;
  }
  result[16] = validCount / MOTION_GRID_POINTS;
  return result;
}

export function motionSequence(win: MotionWindow): Float64Array {
  const result = new Float64Array(MOTION_SEQUENCE_LENGTH);
  for (let step = 0; step < MOTION_GRID_POINTS; step++) {
    const offset = step * MOTION_STEP_INPUTS;
    for (let channelIndex = 0; channelIndex < ARM_CHANNELS.length; channelIndex++) {
      const channel = ARM_CHANNELS[channelIndex];
      if (!channel) {
        continue;
      }
      const values = win.ch[channel];
      result[offset + channelIndex] = (values[step] ?? 0) - (values[0] ?? 0);
    }
    result[offset + MOTION_STEP_INPUTS - 1] = win.valid[step] ?? 0;
  }
  return result;
}
