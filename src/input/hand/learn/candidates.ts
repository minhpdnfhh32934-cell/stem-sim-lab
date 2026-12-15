import {
  createGestureClassifier,
  rulesClassifier,
  type GestureClassifier,
  type GruMotionModel,
  type LogregMotionModel,
  type MotionModel,
  type PoseMlpModel,
  type RuleMotionModel,
} from '../classifier';
import { HAND_FEATURES_LENGTH, MOTION_FEATURES_LENGTH } from '../features';
import { MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import { MOTION_FIRING_CONSECUTIVE, MOTION_REFRACTORY_MS } from '../motion';
import type { Take } from './dataset';
import type { FoldId, FoldInput, FoldRow } from './folds';
import { motionMetrics, poseMetrics, type PersonMetrics } from './metrics';
import { trainNet } from './net';
import {
  buildMotionSamples,
  buildPoseSamples,
  fitSequenceStandardizer,
  fitStandardizer,
  inverseFrequencyClassWeights,
  standardizeRows,
  standardizeSequences,
  type Standardizer,
} from './samples';
import type { LoadedTorchExport, MotionTorchExport, PoseTorchExport } from './torchFold';

/** At most one false trigger (or press, for the tuned rules) a minute on the training people. */
export const FALSE_PER_MINUTE_LIMIT = 1;

/**
 * Everything learned from one fold's training people. Training and tuning take a fold and nothing
 * else, so the held-out person cannot reach them.
 */
export interface TrainingFold {
  input: FoldInput;
  takes: Take[];
  poseY: number[];
  motionY: number[];
  poseStandardizer: Standardizer;
  motionStandardizer: Standardizer;
  sequenceStandardizer: Standardizer;
  poseX: Float64Array[];
  motionX: Float64Array[];
  sequenceX: Float64Array[];
}

function foldRows(
  samples: readonly { participant: string; y: number }[],
  values: readonly Float64Array[],
): FoldRow[] {
  return values.map((x, index) => {
    const sample = samples[index];
    if (!sample) throw new RangeError('Fold rows and samples do not match.');
    return { participant: sample.participant, y: sample.y, x };
  });
}

export function buildTrainingFold(
  allTakes: readonly Take[],
  trainingParticipants: readonly string[],
  fold: FoldId,
  dataHash: string,
  planCommit: string,
  heldOutParticipant?: string,
): TrainingFold {
  // The augmentation stream runs over the takes in this order, so it must not depend on the files'.
  const takes = allTakes
    .filter((take) => trainingParticipants.includes(take.participant))
    .sort(
      (left, right) =>
        left.participant.localeCompare(right.participant) ||
        left.session - right.session ||
        left.n - right.n,
    );
  const poseSamples = buildPoseSamples(takes);
  const motionSamples = buildMotionSamples(takes);
  const poseRows = poseSamples.map((sample) => sample.x);
  const motionRows = motionSamples.map((sample) => sample.x);
  const sequenceRows = motionSamples.map((sample) => sample.sequence);
  const poseY = poseSamples.map((sample) => sample.y);
  const motionY = motionSamples.map((sample) => sample.y);
  const poseStandardizer = fitStandardizer(poseRows, HAND_FEATURES_LENGTH);
  const motionStandardizer = fitStandardizer(motionRows, MOTION_FEATURES_LENGTH);
  const sequenceStandardizer = fitSequenceStandardizer(sequenceRows);
  const poseX = standardizeRows(poseRows, poseStandardizer);
  const motionX = standardizeRows(motionRows, motionStandardizer);
  const sequenceX = standardizeSequences(sequenceRows, sequenceStandardizer);
  const motionWeights = inverseFrequencyClassWeights(motionY, MOTION_LABELS.length);
  return {
    input: {
      fold,
      ...(heldOutParticipant === undefined ? {} : { heldOutParticipant }),
      trainingParticipants: [...trainingParticipants],
      dataHash,
      planCommit,
      pose: {
        rows: foldRows(poseSamples, poseX),
        classWeights: inverseFrequencyClassWeights(poseY, POSE_LABELS.length),
      },
      motion17: { rows: foldRows(motionSamples, motionX), classWeights: motionWeights },
      motionSeq: { rows: foldRows(motionSamples, sequenceX), classWeights: motionWeights },
    },
    takes,
    poseY,
    motionY,
    poseStandardizer,
    motionStandardizer,
    sequenceStandardizer,
    poseX,
    motionX,
    sequenceX,
  };
}

/** Fold k holds out the k-th person. `gestures:prepare` writes it and the evaluation rebuilds it. */
export function lopoFold(
  takes: readonly Take[],
  participants: readonly string[],
  index: number,
  dataHash: string,
  planCommit: string,
): TrainingFold {
  const heldOut = participants[index];
  const training = participants.filter((participant) => participant !== heldOut);
  return buildTrainingFold(takes, training, index, dataHash, planCommit, heldOut);
}

/** Thresholds before tuning; every use goes through `tunePose` or `tuneMotion`. */
const UNTUNED_PINCH = { pinchOn: 0.7, pinchOff: 0.3 };
const UNTUNED_FIRING = {
  theta: 0.7,
  consecutive: MOTION_FIRING_CONSECUTIVE,
  refractoryMs: MOTION_REFRACTORY_MS,
};

export function trainPoseMlp(fold: TrainingFold, seed: number): PoseMlpModel {
  const { model } = trainNet({
    x: fold.poseX,
    y: fold.poseY,
    hidden: 32,
    lr: 0.01,
    l2: 1e-3,
    epochs: 400,
    seed,
    classWeights: fold.input.pose.classWeights,
  });
  return {
    trainer: 'ts',
    ...fold.poseStandardizer,
    W1: model.W1,
    b1: model.b1,
    W2: model.W2,
    b2: model.b2,
    ...UNTUNED_PINCH,
  };
}

export function trainMotionLogreg(fold: TrainingFold, seed: number): LogregMotionModel {
  const { model } = trainNet({
    x: fold.motionX,
    y: fold.motionY,
    hidden: 0,
    lr: 0.05,
    l2: 1e-3,
    epochs: 300,
    seed,
    classWeights: fold.input.motion17.classWeights,
  });
  return {
    kind: 'logreg',
    trainer: 'ts',
    ...fold.motionStandardizer,
    W: model.W1,
    b: model.b1,
    ...UNTUNED_FIRING,
  };
}

export function torchPoseMlp(
  fold: TrainingFold,
  exports: readonly LoadedTorchExport[],
  seed: number,
): PoseMlpModel {
  const found = exports.find(
    (entry): entry is PoseTorchExport => entry.candidate === 'pose-mlp' && entry.seed === seed,
  );
  if (!found) throw new RangeError('A PyTorch pose export is missing.');
  return { trainer: 'torch', ...fold.poseStandardizer, ...found.weights, ...UNTUNED_PINCH };
}

export function torchMotionGru(
  fold: TrainingFold,
  exports: readonly LoadedTorchExport[],
  seed: number,
): GruMotionModel {
  const found = exports.find(
    (entry): entry is MotionTorchExport => entry.candidate === 'motion-gru' && entry.seed === seed,
  );
  if (!found) throw new RangeError('A PyTorch motion export is missing.');
  return {
    kind: 'gru',
    trainer: 'torch',
    ...fold.sequenceStandardizer,
    hidden: 16,
    ...found.weights,
    ...UNTUNED_FIRING,
  };
}

export function poseClassifier(model: PoseMlpModel): GestureClassifier {
  return createGestureClassifier({
    adopted: { pose: true, motion: false },
    pose: model,
    motion: null,
  });
}

export function motionClassifier(model: MotionModel): GestureClassifier {
  return createGestureClassifier({
    adopted: { pose: false, motion: model.kind === 'rule' ? 'rule' : 'model' },
    pose: null,
    motion: model,
  });
}

export interface Tuned<T> {
  setting: T;
  /** False when no setting of the grid meets the limit: `setting` is then the quietest one. */
  withinLimit: boolean;
  falsePerMinute: number;
}

function tune<T, M extends PersonMetrics>(
  grid: readonly T[],
  measure: (setting: T) => M,
  score: (metrics: M) => number,
  limit: number,
): Tuned<T> {
  let best: (Tuned<T> & { score: number }) | undefined;
  for (const setting of grid) {
    const metrics = measure(setting);
    const entry = {
      setting,
      falsePerMinute: metrics.falsePerMinute,
      withinLimit: metrics.falsePerMinute <= limit,
      score: score(metrics),
    };
    const better =
      !best ||
      (entry.withinLimit === best.withinLimit
        ? entry.withinLimit
          ? entry.score > best.score
          : entry.falsePerMinute < best.falsePerMinute
        : entry.withinLimit);
    if (better) best = entry;
  }
  if (!best) throw new RangeError('A threshold grid is empty.');
  return {
    setting: best.setting,
    withinLimit: best.withinLimit,
    falsePerMinute: best.falsePerMinute,
  };
}

/** From `from` to `to` hundredths: counting in whole numbers keeps 0.3 exact. */
function steps(from: number, to: number, step: number): number[] {
  const values: number[] = [];
  for (let hundredths = from; hundredths <= to; hundredths += step) values.push(hundredths / 100);
  return values;
}

const RULE_PINCH_GRID = steps(15, 40, 5).flatMap((on) =>
  steps(20, 50, 5)
    .filter((off) => off > on)
    .map((off) => ({ on, off })),
);
const MODEL_PINCH_GRID = steps(50, 90, 10).flatMap((pinchOn) =>
  steps(20, 80, 10)
    .filter((pinchOff) => pinchOff < pinchOn)
    .map((pinchOff) => ({ pinchOn, pinchOff })),
);
const THETA_GRID = steps(50, 90, 10);
const RULE_MOTION_STEPS = steps(10, 50, 10);
// Three searches, not one shared value: swipe and raise are in shoulder widths, push is a logarithm.
const RULE_MOTION_GRID = RULE_MOTION_STEPS.flatMap((swipe) =>
  RULE_MOTION_STEPS.flatMap((raise) => RULE_MOTION_STEPS.map((push) => ({ swipe, raise, push }))),
);

/**
 * The baseline a pose model must beat by macro-F1, so it is tuned for macro-F1: tuned for pinch
 * recall, it could lose to the rules shipped today and make the bar too easy.
 */
export function tunePoseRules(fold: TrainingFold): Tuned<{ on: number; off: number }> {
  return tune(
    RULE_PINCH_GRID,
    (setting) => poseMetrics(fold.takes, rulesClassifier(setting)),
    (metrics) => metrics.macroF1,
    FALSE_PER_MINUTE_LIMIT,
  );
}

/**
 * `limit`: the tuned rules' false presses a minute on the same people. Rules that cannot meet the
 * common limit do not loosen it for the model.
 */
export function tunePose(
  fold: TrainingFold,
  model: PoseMlpModel,
  limit: number,
): Tuned<PoseMlpModel> {
  return tune(
    MODEL_PINCH_GRID.map((thresholds) => ({ ...model, ...thresholds })),
    (setting) => poseMetrics(fold.takes, poseClassifier(setting)),
    (metrics) => metrics.pinchRecall,
    Math.min(limit, FALSE_PER_MINUTE_LIMIT),
  );
}

export function tuneMotionRule(fold: TrainingFold): Tuned<RuleMotionModel> {
  return tune(
    RULE_MOTION_GRID.map((rule): RuleMotionModel => ({
      kind: 'rule',
      rule,
      consecutive: MOTION_FIRING_CONSECUTIVE,
      refractoryMs: MOTION_REFRACTORY_MS,
    })),
    (setting) => motionMetrics(fold.takes, motionClassifier(setting)),
    (metrics) => metrics.macroF1,
    FALSE_PER_MINUTE_LIMIT,
  );
}

export function tuneMotion<T extends LogregMotionModel | GruMotionModel>(
  fold: TrainingFold,
  model: T,
): Tuned<T> {
  return tune(
    THETA_GRID.map((theta) => ({ ...model, theta })),
    (setting) => motionMetrics(fold.takes, motionClassifier(setting)),
    (metrics) => metrics.macroF1,
    FALSE_PER_MINUTE_LIMIT,
  );
}
