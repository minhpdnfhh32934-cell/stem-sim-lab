import {
  FEATURE_VERSION,
  HAND_FEATURES_LENGTH,
  MOTION_FEATURES_LENGTH,
  MOTION_GRID_HZ,
  MOTION_GRID_POINTS,
  MOTION_SEQUENCE_LENGTH,
  MOTION_STEP_INPUTS,
  MOTION_WINDOW_MS,
  STANDARD_DEVIATION_FLOOR,
  createMotionBuffer,
  handFeatures,
  motionFeatures,
  motionSequence,
} from './features';
import { classifyHand, createPinch, pinchRatio } from './gestures';
import { MOTION_LABELS, POSE_LABELS, type MotionLabel } from './gestureProtocol';
import {
  MOTION_FIRING_CONSECUTIVE,
  MOTION_REFRACTORY_MS,
  createFiring,
  motionRule,
} from './motion';
import type { ArmMotion, ArmSample, HandPose, Point3 } from './types';

export interface PoseMlpModel {
  trainer: 'ts' | 'torch';
  mean: number[];
  std: number[];
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
  pinchOn: number;
  pinchOff: number;
}

export interface LogregMotionModel {
  kind: 'logreg';
  trainer: 'ts';
  mean: number[];
  std: number[];
  W: number[][];
  b: number[];
  theta: number;
  consecutive: number;
  refractoryMs: number;
}

export interface GruMotionModel {
  kind: 'gru';
  trainer: 'torch';
  mean: number[];
  std: number[];
  hidden: 16;
  Wih: number[][];
  Whh: number[][];
  bih: number[];
  bhh: number[];
  Wo: number[][];
  bo: number[];
  theta: number;
  consecutive: number;
  refractoryMs: number;
}

export interface RuleMotionModel {
  kind: 'rule';
  rule: { swipe: number; raise: number; push: number };
  consecutive: number;
  refractoryMs: number;
}

export type MotionModel = LogregMotionModel | GruMotionModel | RuleMotionModel;

export interface GestureModel {
  adopted: { pose: boolean; motion: 'model' | 'rule' | false };
  pose: PoseMlpModel | null;
  motion: MotionModel | null;
}

export interface GestureClassifier {
  hand(world: Point3[], handedness: 'Left' | 'Right'): { pose: HandPose; pressed: boolean };
  motion(sample: ArmSample | null, sentAtMs: number): ArmMotion | null;
  reset(): void;
}

const HAND_POSE_LABELS: readonly HandPose[] = POSE_LABELS;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNumberArray(value: unknown, length: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((entry: unknown) => isFiniteNumber(entry))
  );
}

function isMatrix(value: unknown, rows: number, columns: number): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length === rows &&
    value.every((row: unknown) => isNumberArray(row, columns))
  );
}

function labelsMatch(value: unknown, expected: readonly string[]): boolean {
  return (
    Array.isArray(value) &&
    value.length === expected.length &&
    value.every((label: unknown, index: number) => label === expected[index])
  );
}

function labelsAreHandPose(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (label: unknown) =>
        typeof label === 'string' && HAND_POSE_LABELS.some((poseLabel) => poseLabel === label),
    )
  );
}

function isProbability(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}

function isPoseModel(value: unknown): value is PoseMlpModel {
  if (!isRecord(value)) {
    return false;
  }
  return (
    (value.trainer === 'ts' || value.trainer === 'torch') &&
    isNumberArray(value.mean, HAND_FEATURES_LENGTH) &&
    isNumberArray(value.std, HAND_FEATURES_LENGTH) &&
    isMatrix(value.W1, 32, HAND_FEATURES_LENGTH) &&
    isNumberArray(value.b1, 32) &&
    isMatrix(value.W2, POSE_LABELS.length, 32) &&
    isNumberArray(value.b2, POSE_LABELS.length) &&
    isProbability(value.pinchOn) &&
    isProbability(value.pinchOff) &&
    value.pinchOn > value.pinchOff
  );
}

function isFiringConfig(value: Record<string, unknown>): boolean {
  return (
    value.consecutive === MOTION_FIRING_CONSECUTIVE && value.refractoryMs === MOTION_REFRACTORY_MS
  );
}

function isMotionModel(value: unknown): value is MotionModel {
  if (!isRecord(value)) {
    return false;
  }
  if (value.kind === 'logreg') {
    return (
      value.trainer === 'ts' &&
      isNumberArray(value.mean, MOTION_FEATURES_LENGTH) &&
      isNumberArray(value.std, MOTION_FEATURES_LENGTH) &&
      isMatrix(value.W, MOTION_LABELS.length, MOTION_FEATURES_LENGTH) &&
      isNumberArray(value.b, MOTION_LABELS.length) &&
      isProbability(value.theta) &&
      isFiringConfig(value)
    );
  }
  if (value.kind === 'gru') {
    return (
      value.trainer === 'torch' &&
      value.hidden === 16 &&
      isNumberArray(value.mean, MOTION_STEP_INPUTS) &&
      isNumberArray(value.std, MOTION_STEP_INPUTS) &&
      isMatrix(value.Wih, 48, MOTION_STEP_INPUTS) &&
      isMatrix(value.Whh, 48, 16) &&
      isNumberArray(value.bih, 48) &&
      isNumberArray(value.bhh, 48) &&
      isMatrix(value.Wo, MOTION_LABELS.length, 16) &&
      isNumberArray(value.bo, MOTION_LABELS.length) &&
      isProbability(value.theta) &&
      isFiringConfig(value)
    );
  }
  if (value.kind === 'rule' && isRecord(value.rule)) {
    return (
      isFiniteNumber(value.rule.swipe) &&
      isFiniteNumber(value.rule.raise) &&
      isFiniteNumber(value.rule.push) &&
      isFiringConfig(value)
    );
  }
  return false;
}

let didWarnInvalidModel = false;

function invalidModel(): null {
  if (import.meta.env.DEV && !didWarnInvalidModel) {
    didWarnInvalidModel = true;
    console.warn('Invalid gesture model.');
  }
  return null;
}

export function parseGestureModel(json: unknown): GestureModel | null {
  if (!isRecord(json)) {
    return invalidModel();
  }
  if (
    json.format !== 'simlab-gesture-model' ||
    json.version !== 1 ||
    json.featureVersion !== FEATURE_VERSION ||
    json.handFeatures !== HAND_FEATURES_LENGTH ||
    json.motionFeatures !== MOTION_FEATURES_LENGTH ||
    json.motionSteps !== MOTION_GRID_POINTS ||
    json.motionStepInputs !== MOTION_STEP_INPUTS ||
    json.windowMs !== MOTION_WINDOW_MS ||
    json.gridHz !== MOTION_GRID_HZ ||
    !labelsMatch(json.poseLabels, POSE_LABELS) ||
    !labelsMatch(json.motionLabels, MOTION_LABELS) ||
    !labelsAreHandPose(json.poseLabels) ||
    !isRecord(json.adopted) ||
    typeof json.adopted.pose !== 'boolean' ||
    (json.adopted.motion !== false &&
      json.adopted.motion !== 'model' &&
      json.adopted.motion !== 'rule')
  ) {
    return invalidModel();
  }

  const pose = json.pose === null ? null : isPoseModel(json.pose) ? json.pose : undefined;
  const motion = json.motion === null ? null : isMotionModel(json.motion) ? json.motion : undefined;
  if (pose === undefined || motion === undefined) {
    return invalidModel();
  }
  const adoptedMotion = json.adopted.motion;
  if (
    (json.adopted.pose && pose === null) ||
    (adoptedMotion === 'rule' && motion?.kind !== 'rule') ||
    (adoptedMotion === 'model' && (motion === null || motion.kind === 'rule')) ||
    (motion === null && adoptedMotion !== false)
  ) {
    return invalidModel();
  }

  return {
    adopted: { pose: json.adopted.pose, motion: adoptedMotion },
    pose,
    motion,
  };
}

function standardize(input: ArrayLike<number>, mean: number[], std: number[]): Float64Array {
  if (input.length !== mean.length || mean.length !== std.length) {
    throw new RangeError('Feature and normalization lengths must match.');
  }
  const output = new Float64Array(input.length);
  for (let index = 0; index < input.length; index++) {
    const value = input[index] ?? Number.NaN;
    if (!Number.isFinite(value)) {
      throw new RangeError('Features must be finite.');
    }
    output[index] =
      (value - (mean[index] ?? 0)) / Math.max(std[index] ?? 0, STANDARD_DEVIATION_FLOOR);
  }
  return output;
}

function softmax(logits: Float64Array): Float64Array {
  const probabilities = new Float64Array(logits.length);
  if (logits.length === 0 || Array.from(logits).some(Number.isNaN)) {
    throw new RangeError('Logits must be non-empty and not NaN.');
  }
  let maximum = Number.NEGATIVE_INFINITY;
  for (const logit of logits) {
    maximum = Math.max(maximum, logit);
  }
  if (maximum === Number.POSITIVE_INFINITY) {
    let positiveInfinities = 0;
    for (const logit of logits) {
      if (logit === Number.POSITIVE_INFINITY) {
        positiveInfinities++;
      }
    }
    for (let index = 0; index < logits.length; index++) {
      probabilities[index] =
        logits[index] === Number.POSITIVE_INFINITY ? 1 / positiveInfinities : 0;
    }
    return probabilities;
  }
  if (maximum === Number.NEGATIVE_INFINITY) {
    probabilities.fill(1 / logits.length);
    return probabilities;
  }

  let total = 0;
  for (let index = 0; index < logits.length; index++) {
    const probability = Math.exp((logits[index] ?? maximum) - maximum);
    probabilities[index] = probability;
    total += probability;
  }
  for (let index = 0; index < probabilities.length; index++) {
    probabilities[index] = (probabilities[index] ?? 0) / total;
  }
  return probabilities;
}

function matrixVector(matrix: number[][], vector: ArrayLike<number>, bias: number[]): Float64Array {
  const output = new Float64Array(matrix.length);
  for (let row = 0; row < matrix.length; row++) {
    const weights = matrix[row];
    let sum = bias[row] ?? 0;
    if (!weights) {
      throw new RangeError('Model matrix has a missing row.');
    }
    for (let column = 0; column < vector.length; column++) {
      sum += (weights[column] ?? 0) * (vector[column] ?? 0);
    }
    output[row] = sum;
  }
  return output;
}

export function mlpProbs(features: ArrayLike<number>, model: PoseMlpModel): Float64Array {
  const input = standardize(features, model.mean, model.std);
  const hidden = matrixVector(model.W1, input, model.b1);
  for (let index = 0; index < hidden.length; index++) {
    hidden[index] = Math.tanh(hidden[index] ?? 0);
  }
  return softmax(matrixVector(model.W2, hidden, model.b2));
}

export function logregProbs(features: ArrayLike<number>, model: LogregMotionModel): Float64Array {
  const input = standardize(features, model.mean, model.std);
  return softmax(matrixVector(model.W, input, model.b));
}

function sigmoid(value: number): number {
  if (value >= 0) {
    return 1 / (1 + Math.exp(-value));
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

export function gruProbs(sequence: ArrayLike<number>, model: GruMotionModel): Float64Array {
  if (sequence.length !== MOTION_SEQUENCE_LENGTH) {
    throw new RangeError('GRU input must contain the configured motion sequence.');
  }
  const hiddenSize = model.hidden;
  let hidden = new Float64Array(hiddenSize);
  for (let step = 0; step < MOTION_GRID_POINTS; step++) {
    const input = new Float64Array(MOTION_STEP_INPUTS);
    for (let channel = 0; channel < MOTION_STEP_INPUTS; channel++) {
      const value = sequence[step * MOTION_STEP_INPUTS + channel] ?? Number.NaN;
      if (!Number.isFinite(value)) {
        throw new RangeError('GRU inputs must be finite.');
      }
      input[channel] =
        (value - (model.mean[channel] ?? 0)) /
        Math.max(model.std[channel] ?? 0, STANDARD_DEVIATION_FLOOR);
    }

    const inputGates = matrixVector(model.Wih, input, model.bih);
    const hiddenGates = matrixVector(model.Whh, hidden, model.bhh);
    const resetGate = new Float64Array(hiddenSize);
    const updateGate = new Float64Array(hiddenSize);
    const nextHidden = new Float64Array(hiddenSize);
    for (let unit = 0; unit < hiddenSize; unit++) {
      resetGate[unit] = sigmoid((inputGates[unit] ?? 0) + (hiddenGates[unit] ?? 0));
      updateGate[unit] = sigmoid(
        (inputGates[hiddenSize + unit] ?? 0) + (hiddenGates[hiddenSize + unit] ?? 0),
      );
      const candidate = Math.tanh(
        (inputGates[2 * hiddenSize + unit] ?? 0) +
          (resetGate[unit] ?? 0) * (hiddenGates[2 * hiddenSize + unit] ?? 0),
      );
      nextHidden[unit] =
        (1 - (updateGate[unit] ?? 0)) * candidate + (updateGate[unit] ?? 0) * (hidden[unit] ?? 0);
    }
    hidden = nextHidden;
  }
  return softmax(matrixVector(model.Wo, hidden, model.bo));
}

function argmax(values: Float64Array): number {
  let bestIndex = 0;
  let bestValue = values[0] ?? Number.NEGATIVE_INFINITY;
  for (let index = 1; index < values.length; index++) {
    const value = values[index] ?? Number.NEGATIVE_INFINITY;
    if (value > bestValue) {
      bestValue = value;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function ruleHand(
  on?: number,
  off?: number,
): {
  hand(world: Point3[], handedness: 'Left' | 'Right'): { pose: HandPose; pressed: boolean };
  reset(): void;
} {
  const latch = createPinch({
    ...(on === undefined ? {} : { on }),
    ...(off === undefined ? {} : { off }),
  });
  return {
    hand(world, _handedness) {
      const pressed = latch.update(pinchRatio(world));
      return { pose: classifyHand(world, pressed), pressed };
    },
    reset() {
      latch.reset();
    },
  };
}

export function rulesClassifier(options?: { on?: number; off?: number }): GestureClassifier {
  const baseline = ruleHand(options?.on, options?.off);
  return {
    hand: (world, handedness) => baseline.hand(world, handedness),
    motion: () => null,
    reset() {
      baseline.reset();
    },
  };
}

export function createGestureClassifier(model: GestureModel | null): GestureClassifier {
  const baseline = ruleHand();
  const poseModel = model?.adopted.pose === true ? model.pose : null;
  const poseLatch =
    poseModel !== null
      ? createPinch({ on: 1 - poseModel.pinchOn, off: 1 - poseModel.pinchOff })
      : null;
  const motionModel = model?.adopted.motion === false ? null : (model?.motion ?? null);
  let buffer = createMotionBuffer();
  const firing =
    motionModel?.kind === 'rule'
      ? createFiring({
          theta: 0.5,
          consecutive: motionModel.consecutive,
          refractoryMs: motionModel.refractoryMs,
        })
      : motionModel
        ? createFiring({
            theta: motionModel.theta,
            consecutive: motionModel.consecutive,
            refractoryMs: motionModel.refractoryMs,
          })
        : null;

  return {
    hand(world, handedness) {
      if (!poseModel || !poseLatch) {
        return baseline.hand(world, handedness);
      }
      const features = handFeatures(world, handedness);
      if (!features) {
        baseline.reset();
        poseLatch.reset();
        return { pose: 'none', pressed: false };
      }
      const probabilities = mlpProbs(features, poseModel);
      const pinchIndex = POSE_LABELS.indexOf('pinch');
      const pinchProbability = probabilities[pinchIndex] ?? 0;
      const pressed = poseLatch.update(1 - pinchProbability);
      if (pressed) {
        return { pose: 'pinch', pressed: true };
      }
      let bestIndex = -1;
      let bestProbability = Number.NEGATIVE_INFINITY;
      for (let index = 0; index < POSE_LABELS.length; index++) {
        if (index === pinchIndex) {
          continue;
        }
        const probability = probabilities[index] ?? Number.NEGATIVE_INFINITY;
        if (probability > bestProbability) {
          bestProbability = probability;
          bestIndex = index;
        }
      }
      return { pose: POSE_LABELS[bestIndex] as HandPose, pressed: false };
    },
    motion(sample, sentAtMs) {
      if (!motionModel || !firing) {
        return null;
      }
      buffer.push(sentAtMs, sample);
      const window = buffer.windowAt(sentAtMs);
      if (!window) {
        firing.update(null, 0, sentAtMs);
        return null;
      }
      const features = motionFeatures(window);
      if (motionModel.kind === 'rule') {
        const candidate = motionRule(features, motionModel.rule);
        return firing.update(candidate, candidate ? 1 : 0, sentAtMs);
      }
      const probabilities =
        motionModel.kind === 'logreg'
          ? logregProbs(features, motionModel)
          : gruProbs(motionSequence(window), motionModel);
      const index = argmax(probabilities);
      const label: MotionLabel = MOTION_LABELS[index] ?? 'none';
      const candidate: ArmMotion | null = label === 'none' ? null : label;
      return firing.update(candidate, probabilities[index] ?? 0, sentAtMs);
    },
    reset() {
      baseline.reset();
      poseLatch?.reset();
      buffer = createMotionBuffer();
      firing?.reset();
    },
  };
}
