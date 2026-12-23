import { rng } from '../../../biology/genetics/stats';
import {
  MOTION_SEQUENCE_LENGTH,
  MOTION_STEP_INPUTS,
  STANDARD_DEVIATION_FLOOR,
  armSample,
  createMotionBuffer,
  handFeatures,
  motionFeatures,
  motionSequence,
} from '../features';
import { MOTION_LABELS, POSE_LABELS, type MotionLabel, type PoseLabel } from '../gestureProtocol';
import type { ArmSample, Point3 } from '../types';
import type { Take } from './dataset';

export const POSE_TRAINING_SKIP_MS = 500;
export const POSE_AUGMENTATION_ROTATION_DEGREES = 15;
export const POSE_AUGMENTATION_JITTER_STD = 0.01;
export const POSE_AUGMENTATION_SEED = 1;
export const MOTION_PEAK_SEARCH_AFTER_CUE_MS = 2000;
export const MOTION_POSITIVE_HALF_WINDOW_MS = 300;
export const MOTION_POSITIVE_STEP_MS = 100;
export const MOTION_NEGATIVE_STEP_MS = 200;

export interface PoseSample {
  participant: string;
  session: number;
  takeN: number;
  timeMs: number;
  label: PoseLabel;
  y: number;
  x: Float64Array;
  augmented: boolean;
}

export interface MotionSample {
  participant: string;
  session: number;
  takeN: number;
  endMs: number;
  peakMs: number | null;
  label: MotionLabel;
  y: number;
  x: Float64Array;
  sequence: Float64Array;
}

export interface Standardizer {
  mean: number[];
  std: number[];
}

export interface PoseSampleOptions {
  augment?: boolean;
  seed?: number;
}

interface TimedArmSample {
  t: number;
  sample: ArmSample | null;
}

interface MotionTarget {
  endMs: number;
  label: MotionLabel;
  peakMs: number | null;
}

function poseLabelIndex(label: PoseLabel): number {
  const index = POSE_LABELS.indexOf(label);
  if (index < 0) throw new RangeError('Pose label is outside the fixed protocol.');
  return index;
}

function motionLabelIndex(label: MotionLabel): number {
  const index = MOTION_LABELS.indexOf(label);
  if (index < 0) throw new RangeError('Motion label is outside the fixed protocol.');
  return index;
}

function sortedFrames(take: Take): Take['frames'] {
  return take.frames
    .map((frame, index) => ({ frame, index }))
    .sort((left, right) => left.frame.t - right.frame.t || left.index - right.index)
    .map(({ frame }) => frame);
}

function gaussian(random: () => number): number {
  const first = Math.max(random(), Number.EPSILON);
  const second = random();
  return Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
}

function augmentPoseFeatures(
  world: readonly Point3[],
  handedness: 'Left' | 'Right',
  random: () => number,
): Float64Array | null {
  const angle = ((random() * 2 - 1) * POSE_AUGMENTATION_ROTATION_DEGREES * Math.PI) / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const rotated = world.map((point) => ({
    x: point.x * cosine - point.y * sine,
    y: point.x * sine + point.y * cosine,
    z: point.z,
  }));
  const features = handFeatures(rotated, handedness);
  if (!features) return null;
  for (let index = 0; index < 60; index++) {
    features[index] = (features[index] ?? 0) + gaussian(random) * POSE_AUGMENTATION_JITTER_STD;
  }
  return features;
}

export function buildPoseSamples(
  takes: Iterable<Take>,
  options: PoseSampleOptions = {},
): PoseSample[] {
  const augment = options.augment ?? true;
  const random = rng(options.seed ?? POSE_AUGMENTATION_SEED);
  const samples: PoseSample[] = [];
  for (const take of takes) {
    if (take.task !== 'pose') continue;
    const label = take.label as PoseLabel;
    const y = poseLabelIndex(label);
    for (const frame of sortedFrames(take)) {
      if (frame.t < POSE_TRAINING_SKIP_MS || frame.hand === null) continue;
      const features = handFeatures(frame.hand.world, frame.hand.handedness);
      if (!features) continue;
      samples.push({
        participant: take.participant,
        session: take.session,
        takeN: take.n,
        timeMs: frame.t,
        label,
        y,
        x: features,
        augmented: false,
      });
      if (augment) {
        const augmented = augmentPoseFeatures(frame.hand.world, frame.hand.handedness, random);
        if (augmented) {
          samples.push({
            participant: take.participant,
            session: take.session,
            takeN: take.n,
            timeMs: frame.t,
            label,
            y,
            x: augmented,
            augmented: true,
          });
        }
      }
    }
  }
  return samples;
}

function armSamplesForTake(take: Take): TimedArmSample[] {
  return sortedFrames(take).map((frame) => ({
    t: frame.t,
    sample: armSample(frame.hand, frame.pose, take.aspect),
  }));
}

/** The time of the fastest wrist movement after the cue (the first one on a tie). */
function findMotionPeak(take: Take, frames: readonly TimedArmSample[]): number | null {
  if (take.task !== 'motion' || take.cueMs === null) return null;
  const end = Math.min(take.cueMs + MOTION_PEAK_SEARCH_AFTER_CUE_MS, take.durationMs);
  let peakMs: number | null = null;
  let peakSpeed = Number.NEGATIVE_INFINITY;
  // Compared with the last frame that had an arm, not the last frame: tracking is often lost in
  // the fastest part, and the movement across the gap is the peak.
  let previous = null as { t: number; sample: ArmSample } | null;
  for (const { t, sample } of frames) {
    if (sample === null || t < take.cueMs || t > end || t === previous?.t) continue;
    if (previous) {
      const speed =
        Math.hypot(sample.wx - previous.sample.wx, sample.wy - previous.sample.wy) /
        (t - previous.t);
      if (speed > peakSpeed) {
        peakSpeed = speed;
        peakMs = t;
      }
    }
    previous = { t, sample };
  }
  return peakMs;
}

function motionTargets(take: Take, peakMs: number | null): MotionTarget[] {
  const targets: MotionTarget[] = [];
  const label = take.task === 'motion' ? (take.label as MotionLabel) : 'none';
  if (take.task === 'motion' && label !== 'none' && peakMs !== null) {
    for (
      let endMs = peakMs - MOTION_POSITIVE_HALF_WINDOW_MS;
      endMs <= peakMs + MOTION_POSITIVE_HALF_WINDOW_MS;
      endMs += MOTION_POSITIVE_STEP_MS
    ) {
      if (endMs >= 0 && endMs <= take.durationMs) targets.push({ endMs, label, peakMs });
    }
  }
  const negativeLimit = take.task === 'motion' ? (take.cueMs ?? 0) : take.durationMs + 1;
  const positiveEnds = new Set(targets.map((target) => target.endMs));
  for (let endMs = 0; endMs < negativeLimit; endMs += MOTION_NEGATIVE_STEP_MS) {
    if (positiveEnds.has(endMs)) continue;
    targets.push({ endMs, label: 'none', peakMs });
  }
  return targets.sort(
    (left, right) => left.endMs - right.endMs || left.label.localeCompare(right.label),
  );
}

function buildMotionSamplesForTake(take: Take): MotionSample[] {
  const frames = armSamplesForTake(take);
  const peakMs = findMotionPeak(take, frames);
  const targets = motionTargets(take, peakMs);
  const buffer = createMotionBuffer();
  let frameIndex = 0;
  let pushedTo = Number.NEGATIVE_INFINITY;
  const samples: MotionSample[] = [];
  for (const target of targets) {
    // Up to the first frame at or after the end, so the window's last point is interpolated. The
    // app's windows end exactly on a frame: without this, "last point missing" would mean "none".
    while (pushedTo < target.endMs) {
      const frame = frames[frameIndex++];
      if (!frame) break;
      buffer.push(frame.t, frame.sample);
      pushedTo = frame.t;
    }
    const window = buffer.windowAt(target.endMs);
    if (!window) continue;
    samples.push({
      participant: take.participant,
      session: take.session,
      takeN: take.n,
      endMs: target.endMs,
      peakMs,
      label: target.label,
      y: motionLabelIndex(target.label),
      x: motionFeatures(window),
      sequence: motionSequence(window),
    });
  }
  return samples;
}

export function buildMotionSamples(takes: Iterable<Take>): MotionSample[] {
  const samples: MotionSample[] = [];
  for (const take of takes) samples.push(...buildMotionSamplesForTake(take));
  return samples;
}

export function inverseFrequencyClassWeights(
  labels: readonly number[],
  classCount: number,
): number[] {
  if (!Number.isInteger(classCount) || classCount < 2 || labels.length === 0) {
    throw new RangeError('Class count and labels must be non-empty.');
  }
  const counts = new Array<number>(classCount).fill(0);
  for (const label of labels) {
    if (!Number.isInteger(label) || label < 0 || label >= classCount) {
      throw new RangeError('Labels must be valid class indexes.');
    }
    counts[label] = (counts[label] ?? 0) + 1;
  }
  if (counts.some((count) => count === 0)) {
    throw new RangeError('Every class needs at least one training example.');
  }
  const raw = counts.map((count) => 1 / count);
  const mean = raw.reduce((sum, weight) => sum + weight, 0) / classCount;
  return raw.map((weight) => weight / mean);
}

function assertRectangularRows(rows: readonly ArrayLike<number>[], featureCount?: number): number {
  if (rows.length === 0) throw new RangeError('Standardization needs at least one row.');
  const width = featureCount ?? rows[0]?.length ?? 0;
  if (!Number.isInteger(width) || width < 1)
    throw new RangeError('Feature count must be positive.');
  for (const row of rows) {
    if (row.length !== width) throw new RangeError('Standardization rows must have equal length.');
    for (let index = 0; index < width; index++) {
      if (!Number.isFinite(row[index]))
        throw new RangeError('Standardization values must be finite.');
    }
  }
  return width;
}

export function fitStandardizer(
  rows: readonly ArrayLike<number>[],
  featureCount?: number,
): Standardizer {
  const width = assertRectangularRows(rows, featureCount);
  const mean = new Array<number>(width).fill(0);
  const std = new Array<number>(width).fill(0);
  for (const row of rows) {
    for (let feature = 0; feature < width; feature++) {
      mean[feature] = (mean[feature] ?? 0) + (row[feature] ?? 0) / rows.length;
    }
  }
  for (const row of rows) {
    for (let feature = 0; feature < width; feature++) {
      std[feature] =
        (std[feature] ?? 0) + ((row[feature] ?? 0) - (mean[feature] ?? 0)) ** 2 / rows.length;
    }
  }
  return {
    mean,
    std: std.map((variance) => Math.max(Math.sqrt(variance), STANDARD_DEVIATION_FLOOR)),
  };
}

export function applyStandardizer(
  row: ArrayLike<number>,
  standardizer: Standardizer,
): Float64Array {
  if (row.length !== standardizer.mean.length || row.length !== standardizer.std.length) {
    throw new RangeError('Feature and standardization lengths must match.');
  }
  const standardized = new Float64Array(row.length);
  for (let feature = 0; feature < row.length; feature++) {
    const value = row[feature];
    const mean = standardizer.mean[feature];
    const std = standardizer.std[feature];
    if (value === undefined || mean === undefined || std === undefined || !Number.isFinite(value)) {
      throw new RangeError('Standardization inputs must be finite and complete.');
    }
    standardized[feature] = (value - mean) / Math.max(std, STANDARD_DEVIATION_FLOOR);
  }
  return standardized;
}

export function standardizeRows(
  rows: readonly ArrayLike<number>[],
  standardizer = fitStandardizer(rows),
): Float64Array[] {
  return rows.map((row) => applyStandardizer(row, standardizer));
}

export function fitSequenceStandardizer(
  sequences: readonly ArrayLike<number>[],
  steps = MOTION_SEQUENCE_LENGTH / MOTION_STEP_INPUTS,
  channels = MOTION_STEP_INPUTS,
): Standardizer {
  if (!Number.isInteger(steps) || steps < 1 || !Number.isInteger(channels) || channels < 1) {
    throw new RangeError('Sequence dimensions must be positive integers.');
  }
  for (const sequence of sequences) {
    if (sequence.length !== steps * channels) {
      throw new RangeError('Sequence length does not match its dimensions.');
    }
  }
  if (sequences.length === 0) throw new RangeError('Standardization needs at least one sequence.');
  const rows: Float64Array[] = [];
  for (const sequence of sequences) {
    for (let step = 0; step < steps; step++) {
      const row = new Float64Array(channels);
      for (let channel = 0; channel < channels; channel++) {
        row[channel] = sequence[step * channels + channel] ?? Number.NaN;
      }
      rows.push(row);
    }
  }
  return fitStandardizer(rows, channels);
}

export function standardizeSequences(
  sequences: readonly ArrayLike<number>[],
  standardizer: Standardizer,
  steps = MOTION_SEQUENCE_LENGTH / MOTION_STEP_INPUTS,
  channels = MOTION_STEP_INPUTS,
): Float64Array[] {
  if (standardizer.mean.length !== channels || standardizer.std.length !== channels) {
    throw new RangeError('Sequence standardizer must contain one value per input channel.');
  }
  return sequences.map((sequence) => {
    if (sequence.length !== steps * channels) {
      throw new RangeError('Sequence length does not match its dimensions.');
    }
    const result = new Float64Array(sequence.length);
    for (let step = 0; step < steps; step++) {
      for (let channel = 0; channel < channels; channel++) {
        const value = sequence[step * channels + channel];
        const mean = standardizer.mean[channel];
        const std = standardizer.std[channel];
        if (
          value === undefined ||
          mean === undefined ||
          std === undefined ||
          !Number.isFinite(value)
        ) {
          throw new RangeError('Sequence values must be finite and complete.');
        }
        result[step * channels + channel] =
          (value - mean) / Math.max(std, STANDARD_DEVIATION_FLOOR);
      }
    }
    return result;
  });
}
