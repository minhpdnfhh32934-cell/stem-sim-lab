/** Synthetic takes, plans and models for the tests of the gesture evaluation. No real recording. */
import type { GruMotionModel, LogregMotionModel, PoseMlpModel } from '../classifier';
import { gruProbs, mlpProbs } from '../classifier';
import { MOTION_TASK_LABELS, POSE_LABELS, type PoseLabel } from '../gestureProtocol';
import {
  makeFistHand,
  makeOpenHand,
  makePinchedHand,
  makePointingHand,
  makePoseFrame,
} from '../testing';
import { HAND, POSE, type ArmMotion, type HandFrame } from '../types';
import type { DatasetFrame, Take } from './dataset';
import type { FoldMeta } from './folds';
import type { GesturePlan } from './plan';
import type { TorchCandidate } from './torchFold';

export const PLAN: GesturePlan = {
  planVersion: 1,
  minPeople: 5,
  minSessionsPerPerson: 2,
  pose: { f1GainOverTunedRules: 0.05, falsePressesPerMinNotWorse: true, pinchRecallMaxDrop: 0.02 },
  motion: { minMacroF1: 0.7, maxFalseTriggersPerMin: 1, modelGainOverRule: 0.05 },
  trainerSanityMaxF1Gap: 0.05,
  simplicityOrder: ['rule', 'logreg.ts', 'mlp.ts', 'mlp.torch', 'gru.torch'],
  complexMustBeatSimplerBy: 0.03,
};

const DURATION = { pose: 8000, motion: 3000, idle: 15000 };

export function makeTake(options: Partial<Take> & Pick<Take, 'task' | 'label'>): Take {
  return {
    participant: 'P1',
    session: 1,
    n: 1,
    hand: 'main',
    durationMs: DURATION[options.task],
    cueMs: options.task === 'motion' ? 1200 : null,
    hz: 10,
    aspect: 1.333,
    latencyMs: 11,
    frames: [],
    ...options,
  };
}

/** A hand whose pinch ratio is exactly `ratio` (its palm is 0.1 m long). */
export function handWithPinchRatio(ratio: number): HandFrame {
  const hand = makeOpenHand();
  const thumb = hand.world[HAND.THUMB_TIP];
  if (!thumb) throw new Error('The synthetic hand has no thumb.');
  hand.world[HAND.INDEX_TIP] = { ...thumb, x: thumb.x + ratio * 0.1 };
  return hand;
}

/** Frames 100 ms apart from `from`; null is a lost hand. */
export function handFrames(hands: readonly (HandFrame | null)[], from = 500): DatasetFrame[] {
  return hands.map((hand, index) => ({ t: from + index * 100, hand, pose: null }));
}

/** The arm at (right, up) in shoulder widths from its rest, the hand `grow` times its size. */
function armFrame(t: number, right: number, up: number, grow: number, aspect: number) {
  const hand = makeOpenHand({ center: { x: 0.55 - right * 0.2, y: 0.55 - up * 0.2 * aspect } });
  const wrist = hand.image[0];
  if (!wrist) throw new Error('The synthetic hand has no wrist.');
  const image = hand.image.map((point) => ({
    x: wrist.x + (point.x - wrist.x) * grow,
    y: wrist.y + (point.y - wrist.y) * grow,
    z: point.z,
  }));
  return {
    t,
    hand: { ...hand, image },
    pose: makePoseFrame({
      [POSE.LEFT_ELBOW]: { x: wrist.x - 0.04, y: wrist.y - 0.04, z: 0, visibility: 1 },
      [POSE.LEFT_WRIST]: { ...wrist, visibility: 1 },
    }),
  };
}

const DIRECTION: Record<ArmMotion, readonly [right: number, up: number, grow: number]> = {
  swipeRight: [1, 0, 0],
  swipeLeft: [-1, 0, 0],
  raise: [0, 1, 0],
  push: [0, 0, 1],
  pull: [0, 0, -1],
};

/** One movement of `size` from `startMs`, 400 ms long, at 10 Hz. Size as `motionRule` measures it. */
export function motionFrames(
  label: ArmMotion,
  size: number,
  { startMs = 1200, untilMs = 3000, aspect = 1.333 } = {},
): DatasetFrame[] {
  const [right, up, grow] = DIRECTION[label];
  return Array.from({ length: untilMs / 100 + 1 }, (_, index) => {
    const moved = size * Math.min(1, Math.max(0, (index * 100 - startMs) / 400));
    return armFrame(index * 100, right * moved, up * moved, Math.exp(grow * moved), aspect);
  });
}

const POSE_HAND: Record<PoseLabel, () => HandFrame | null> = {
  pinch: makePinchedHand,
  grab: makeFistHand,
  point: makePointingHand,
  open: makeOpenHand,
  none: () => handWithPinchRatio(1.2),
};

/** Two small sessions with every pose and motion; `mistakes` pose takes show an open hand. */
export function personTakes(participant: string, mistakes = 0, latencyMs = 11): Take[] {
  return [1, 2].flatMap((session) => [
    ...POSE_LABELS.map((label, index) =>
      makeTake({
        participant,
        session,
        n: index + 1,
        latencyMs,
        task: 'pose',
        label,
        frames: handFrames(
          Array.from({ length: 2 }, () => (index < mistakes ? makeOpenHand() : POSE_HAND[label]())),
        ),
      }),
    ),
    ...MOTION_TASK_LABELS.map((label, index) =>
      makeTake({
        participant,
        session,
        n: index + 11,
        latencyMs,
        task: 'motion',
        label,
        frames: session === 1 ? motionFrames(label, 0.6) : [],
      }),
    ),
  ]);
}

const zeros = (size: number): number[] => new Array<number>(size).fill(0);
const ones = (size: number): number[] => new Array<number>(size).fill(1);
const zeroMatrix = (rows: number, columns: number): number[][] =>
  Array.from({ length: rows }, () => zeros(columns));

/** P(pinch) = 1 / (1 + e^(20 (ratio - 0.5))): 0.5 at ratio 0.5; otherwise the answer is "open". */
export function pinchModel(trainer: PoseMlpModel['trainer'] = 'ts'): PoseMlpModel {
  const W1 = zeroMatrix(32, 65);
  const W2 = zeroMatrix(5, 32);
  const [unit, pinch] = [W1[0], W2[0]];
  if (!unit || !pinch) throw new Error('The synthetic model has no weights.');
  // tanh is linear to 1e-6 here, and the second layer scales it back.
  unit[60] = -0.02;
  pinch[0] = 1000;
  return {
    trainer,
    mean: zeros(65),
    std: ones(65),
    W1,
    b1: [0.01, ...zeros(31)],
    W2,
    b2: [0, -50, -50, 0, -50],
    pinchOn: 0.7,
    pinchOff: 0.3,
  };
}

/** P(swipeRight) = 1 / (1 + e^(-10 (Δwx - 0.3))); otherwise the answer is "none". */
export function swipeModel(): LogregMotionModel {
  const W = zeroMatrix(6, 17);
  const swipeRight = W[3];
  if (!swipeRight) throw new Error('The synthetic model has no weights.');
  swipeRight[0] = 10;
  return {
    kind: 'logreg',
    trainer: 'ts',
    mean: zeros(17),
    std: ones(17),
    W,
    b: [-50, -50, -50, -3, -50, 0],
    theta: 0.7,
    consecutive: 3,
    refractoryMs: 1000,
  };
}

/** A PyTorch export as the Python script writes it, with weights that always answer the same. */
export function torchExport(
  meta: Pick<FoldMeta, 'fold' | 'featuresHash'>,
  candidate: TorchCandidate,
  seed: number,
  rows: readonly ArrayLike<number>[],
) {
  const x = rows.slice(0, 8).map((row) => Array.from(row));
  const common = {
    format: 'simlab-gesture-torch' as const,
    version: 1 as const,
    fold: meta.fold,
    seed,
    featuresHash: meta.featuresHash,
    featureVersion: 1 as const,
    torch: '2.14.1+cu130',
    device: 'NVIDIA synthetic',
    trainLoss: 0,
  };
  if (candidate === 'pose-mlp') {
    const { W1, b1, W2, b2 } = pinchModel('torch');
    const probs = x.map((row) => Array.from(mlpProbs(row, pinchModel('torch'))));
    return {
      ...common,
      candidate,
      epochs: 400,
      weights: { W1, b1, W2, b2 },
      golden: { x, probs },
    };
  }
  const weights = {
    Wih: zeroMatrix(48, 8),
    Whh: zeroMatrix(48, 16),
    bih: zeros(48),
    bhh: zeros(48),
    Wo: zeroMatrix(6, 16),
    bo: [0, 0, 0, 0, 0, 5],
  };
  const model: GruMotionModel = {
    kind: 'gru',
    trainer: 'torch',
    mean: zeros(8),
    std: ones(8),
    hidden: 16,
    ...weights,
    theta: 0.7,
    consecutive: 3,
    refractoryMs: 1000,
  };
  return {
    ...common,
    candidate,
    epochs: 300,
    weights,
    golden: { x, probs: x.map((row) => Array.from(gruProbs(row, model))) },
  };
}
