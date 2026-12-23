import { HAND_FEATURES_LENGTH, MOTION_SEQUENCE_LENGTH, MOTION_STEP_INPUTS } from '../features';
import { gruProbs, mlpProbs, type GruMotionModel, type PoseMlpModel } from '../classifier';
import { MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import type { FoldId, FoldMeta } from './folds';

export type TorchCandidate = 'pose-mlp' | 'motion-gru';

export interface PoseTorchWeights {
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
}

export interface MotionTorchWeights {
  Wih: number[][];
  Whh: number[][];
  bih: number[];
  bhh: number[];
  Wo: number[][];
  bo: number[];
}

export interface TorchGolden {
  x: number[][];
  probs: number[][];
}

interface TorchExportCommon {
  format: 'simlab-gesture-torch';
  version: 1;
  candidate: TorchCandidate;
  fold: FoldId;
  seed: number;
  featuresHash: string;
  featureVersion: 1;
  torch: string;
  device: string;
  epochs: number;
  trainLoss: number;
  golden: TorchGolden;
}

export interface PoseTorchExport extends TorchExportCommon {
  candidate: 'pose-mlp';
  weights: PoseTorchWeights;
}

export interface MotionTorchExport extends TorchExportCommon {
  candidate: 'motion-gru';
  weights: MotionTorchWeights;
}

export type LoadedTorchExport = PoseTorchExport | MotionTorchExport;

const GOLDEN_TOLERANCE = 1e-6;
const GOLDEN_ROW_COUNT = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumberArray(value: unknown, length: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((entry: unknown) => typeof entry === 'number' && Number.isFinite(entry))
  );
}

function isMatrix(value: unknown, rows: number, columns: number): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length === rows &&
    value.every((row: unknown) => isNumberArray(row, columns))
  );
}

function refuse(message: string): never {
  throw new RangeError(`Torch export refused: ${message}`);
}

function validateMeta(meta: FoldMeta): void {
  if (
    meta.featuresHash.length === 0 ||
    (meta.fold !== 'all' && (!Number.isInteger(meta.fold) || meta.fold < 0 || meta.fold > 4)) ||
    meta.planCommit.length === 0
  ) {
    refuse('feature metadata does not match this loader.');
  }
}

function validateCommon(json: Record<string, unknown>, meta: FoldMeta): TorchExportCommon {
  if (
    json.format !== 'simlab-gesture-torch' ||
    json.version !== 1 ||
    json.fold !== meta.fold ||
    !Number.isInteger(json.seed) ||
    (json.seed as number) < 1 ||
    json.featuresHash !== meta.featuresHash ||
    json.featureVersion !== meta.featureVersion ||
    // Both are printed: nothing but a version and a card name may stand there.
    typeof json.torch !== 'string' ||
    !/^\d+\.\d+\.\d+(\+\w+)?$/.test(json.torch) ||
    typeof json.device !== 'string' ||
    !/^NVIDIA( [\w()-]+)+$/.test(json.device) ||
    /(?<![A-Za-z0-9])P[1-9](?![A-Za-z0-9])/.test(`${json.torch} ${json.device}`) ||
    !Number.isFinite(json.epochs) ||
    !Number.isFinite(json.trainLoss) ||
    (json.trainLoss as number) < 0
  ) {
    refuse('format, fold, seed, feature hash, or training metadata is invalid.');
  }
  if (!isRecord(json.golden)) refuse('golden vectors are missing.');
  const candidate = json.candidate;
  if (candidate !== 'pose-mlp' && candidate !== 'motion-gru') {
    refuse('candidate is unknown.');
  }
  const inputWidth = candidate === 'pose-mlp' ? HAND_FEATURES_LENGTH : MOTION_SEQUENCE_LENGTH;
  const classCount = candidate === 'pose-mlp' ? POSE_LABELS.length : MOTION_LABELS.length;
  const epochs = candidate === 'pose-mlp' ? 400 : 300;
  if (json.epochs !== epochs) refuse('epoch count does not match the fixed trainer schedule.');
  const goldenX = json.golden.x;
  const goldenProbs = json.golden.probs;
  if (
    !isMatrix(goldenX, GOLDEN_ROW_COUNT, inputWidth) ||
    !isMatrix(goldenProbs, GOLDEN_ROW_COUNT, classCount)
  ) {
    refuse('golden shapes or values are invalid.');
  }
  for (const row of goldenProbs) {
    const total = row.reduce((sum, value) => sum + value, 0);
    if (row.some((value) => value < 0 || value > 1) || Math.abs(total - 1) > 1e-8) {
      refuse('golden probabilities are not normalized.');
    }
  }
  return {
    format: 'simlab-gesture-torch',
    version: 1,
    candidate,
    fold: meta.fold,
    seed: json.seed as number,
    featuresHash: meta.featuresHash,
    featureVersion: 1,
    torch: json.torch,
    device: json.device,
    epochs,
    trainLoss: json.trainLoss as number,
    golden: {
      x: goldenX,
      probs: goldenProbs,
    },
  };
}

function compareGolden(expected: number[][], actual: readonly ArrayLike<number>[]): void {
  for (let row = 0; row < expected.length; row++) {
    const expectedRow = expected[row];
    const actualRow = actual[row];
    if (!expectedRow || !actualRow || expectedRow.length !== actualRow.length) {
      refuse('golden output dimensions do not match.');
    }
    for (let column = 0; column < expectedRow.length; column++) {
      if (
        Math.abs((expectedRow[column] ?? Number.NaN) - (actualRow[column] ?? Number.NaN)) >
        GOLDEN_TOLERANCE
      ) {
        refuse('golden probabilities do not match the TypeScript inference path.');
      }
    }
  }
}

/**
 * `trainingRows`: the fold's own standardised rows for this candidate (pose, or motionSeq). The
 * export's golden inputs must be the first eight of them: a trainer that misread the files would
 * otherwise agree with itself.
 */
export function loadTorchExport(
  json: unknown,
  meta: FoldMeta,
  trainingRows: readonly ArrayLike<number>[],
): LoadedTorchExport {
  validateMeta(meta);
  if (!isRecord(json)) refuse('export must be an object.');
  const common = validateCommon(json, meta);
  const readWrong = common.golden.x.some((row, index) =>
    row.some((value, column) => {
      const own = trainingRows[index]?.[column] ?? Number.NaN;
      return !(Math.abs(value - own) <= GOLDEN_TOLERANCE * Math.max(1, Math.abs(own)));
    }),
  );
  if (readWrong) refuse('golden inputs are not the first training rows of this fold.');
  const rawWeights = json.weights;
  if (!isRecord(rawWeights)) refuse('weights are missing.');

  if (common.candidate === 'pose-mlp') {
    const weights = rawWeights;
    if (
      !isMatrix(weights.W1, 32, HAND_FEATURES_LENGTH) ||
      !isNumberArray(weights.b1, 32) ||
      !isMatrix(weights.W2, POSE_LABELS.length, 32) ||
      !isNumberArray(weights.b2, POSE_LABELS.length)
    ) {
      refuse('pose MLP weights have invalid shapes or values.');
    }
    const poseWeights: PoseTorchWeights = {
      W1: weights.W1,
      b1: weights.b1,
      W2: weights.W2,
      b2: weights.b2,
    };
    const model: PoseMlpModel = {
      trainer: 'torch',
      mean: new Array<number>(HAND_FEATURES_LENGTH).fill(0),
      std: new Array<number>(HAND_FEATURES_LENGTH).fill(1),
      ...poseWeights,
      pinchOn: 0.7,
      pinchOff: 0.3,
    };
    const probabilities = common.golden.x.map((row) => Array.from(mlpProbs(row, model)));
    compareGolden(common.golden.probs, probabilities);
    return { ...common, candidate: 'pose-mlp', weights: poseWeights };
  }

  const weights = rawWeights;
  if (
    !isMatrix(weights.Wih, 48, MOTION_STEP_INPUTS) ||
    !isMatrix(weights.Whh, 48, 16) ||
    !isNumberArray(weights.bih, 48) ||
    !isNumberArray(weights.bhh, 48) ||
    !isMatrix(weights.Wo, MOTION_LABELS.length, 16) ||
    !isNumberArray(weights.bo, MOTION_LABELS.length)
  ) {
    refuse('motion GRU weights have invalid shapes or values.');
  }
  const motionWeights: MotionTorchWeights = {
    Wih: weights.Wih,
    Whh: weights.Whh,
    bih: weights.bih,
    bhh: weights.bhh,
    Wo: weights.Wo,
    bo: weights.bo,
  };
  const model: GruMotionModel = {
    kind: 'gru',
    trainer: 'torch',
    mean: new Array<number>(MOTION_STEP_INPUTS).fill(0),
    std: new Array<number>(MOTION_STEP_INPUTS).fill(1),
    hidden: 16,
    ...motionWeights,
    theta: 0.5,
    consecutive: 3,
    refractoryMs: 1000,
  };
  const probabilities = common.golden.x.map((row) => Array.from(gruProbs(row, model)));
  compareGolden(common.golden.probs, probabilities);
  return { ...common, candidate: 'motion-gru', weights: motionWeights };
}
