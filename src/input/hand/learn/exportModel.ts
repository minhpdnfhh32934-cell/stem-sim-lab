import {
  gruProbs,
  logregProbs,
  mlpProbs,
  type MotionModel,
  type PoseMlpModel,
} from '../classifier';
import {
  FEATURE_VERSION,
  HAND_FEATURES_LENGTH,
  MOTION_FEATURES_LENGTH,
  MOTION_GRID_HZ,
  MOTION_GRID_POINTS,
  MOTION_STEP_INPUTS,
  MOTION_WINDOW_MS,
  armSample,
  createMotionBuffer,
  handFeatures,
  motionFeatures,
  motionSequence,
  type MotionWindow,
} from '../features';
import { MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import { classifyHand, PINCH_ON, pinchRatio } from '../gestures';
import { motionRule } from '../motion';
import { makePoseFrame, makeSyntheticHand } from '../testing';
import { POSE, type ArmSample } from '../types';
import {
  torchMotionGru,
  torchPoseMlp,
  trainMotionLogreg,
  trainPoseMlp,
  tuneMotion,
  tuneMotionRule,
  tunePose,
  tunePoseRules,
  type TrainingFold,
  type Tuned,
} from './candidates';
import { adoptionOf } from './decide';
import type { EvaluationResult, Trainers } from './evaluate';
import type { LoadedTorchExport } from './torchFold';

export type ExportDecision = Pick<
  EvaluationResult,
  'adopted' | 'winner' | 'dataHash' | 'planFile' | 'planCommit'
>;

/** Only a held-out score checks a fold's thresholds; nothing would check these after the export. */
function withinLimit<T>(tuned: Tuned<T>): T {
  if (!tuned.withinLimit) {
    throw new RangeError('No threshold of the adopted gesture model meets the false-event limit.');
  }
  return tuned.setting;
}

function finalPose(
  winner: string | false,
  fold: TrainingFold,
  exports: readonly LoadedTorchExport[],
  trainers: Trainers,
): PoseMlpModel | null {
  if (winner === false) return null;
  let model: PoseMlpModel;
  if (winner === 'pose.mlp.ts') model = trainers.pose(fold, 1);
  else if (winner === 'pose.mlp.torch') model = torchPoseMlp(fold, exports, 1);
  else throw new RangeError('The adopted pose candidate is unknown.');
  return withinLimit(tunePose(fold, model, tunePoseRules(fold).falsePerMinute));
}

function finalMotion(
  winner: string | false,
  fold: TrainingFold,
  exports: readonly LoadedTorchExport[],
  trainers: Trainers,
): MotionModel | null {
  if (winner === false) return null;
  if (winner === 'motion.rule') return withinLimit(tuneMotionRule(fold));
  if (winner === 'motion.logreg.ts') return withinLimit(tuneMotion(fold, trainers.motion(fold, 1)));
  if (winner === 'motion.gru.torch') {
    return withinLimit(tuneMotion(fold, torchMotionGru(fold, exports, 1)));
  }
  throw new RangeError('The adopted motion candidate is unknown.');
}

const oneHot = (index: number, size: number): number[] =>
  Array.from({ length: size }, (_, position) => Number(position === index));

/** Ten finger shapes, each on both hands. */
function goldenHand(index: number, pose: PoseMlpModel | null) {
  const shape = index >> 1;
  const { world, handedness } = makeSyntheticHand({
    handedness: index % 2 === 0 ? 'Left' : 'Right',
    pinched: shape === 9,
    fingers: {
      index: (shape & 1) !== 0,
      middle: (shape & 2) !== 0,
      ring: (shape & 4) !== 0,
      pinky: (shape & 8) !== 0,
    },
  });
  const features = handFeatures(world, handedness);
  if (!features) throw new RangeError('A synthetic golden hand has no features.');
  return {
    world: world.flatMap(({ x, y, z }) => [x, y, z]),
    handedness,
    probs: pose
      ? Array.from(mlpProbs(features, pose))
      : oneHot(
          POSE_LABELS.indexOf(classifyHand(world, pinchRatio(world) < PINCH_ON)),
          POSE_LABELS.length,
        ),
  };
}

/** Swipes, raises and pushes by turns; every third window lost the arm for two samples. */
function goldenWindow(index: number, motion: MotionModel | null) {
  const buffer = createMotionBuffer();
  const samples: Array<{ t: number; s: ArmSample | null }> = [];
  const kind = index % 3;
  const size = 0.08 + index * 0.01;
  for (let step = 0; step < MOTION_GRID_POINTS; step++) {
    const t = step * (MOTION_WINDOW_MS / (MOTION_GRID_POINTS - 1));
    const progress = (step / (MOTION_GRID_POINTS - 1)) * size;
    const hand = makeSyntheticHand({
      center: { x: 0.55 + (kind === 0 ? progress : 0), y: 0.55 - (kind === 1 ? progress : 0) },
    });
    const wrist = hand.image[0];
    if (!wrist) throw new RangeError('A synthetic golden hand has no wrist.');
    const grown = kind === 2 ? 1 + 4 * progress : 1;
    const image = hand.image.map((point) => ({
      x: wrist.x + (point.x - wrist.x) * grown,
      y: wrist.y + (point.y - wrist.y) * grown,
      z: point.z,
    }));
    const pose = makePoseFrame({
      [POSE.LEFT_ELBOW]: { x: wrist.x - 0.04, y: wrist.y - 0.04, z: 0, visibility: 1 },
      [POSE.LEFT_WRIST]: { ...wrist, visibility: 1 },
    });
    const lost = index % 3 === 2 && (step === 4 || step === 5);
    const s = lost ? null : armSample({ ...hand, image }, pose, 16 / 9);
    samples.push({ t, s });
    buffer.push(t, s);
  }
  const window = buffer.windowAt(MOTION_WINDOW_MS);
  if (!window) throw new RangeError('A synthetic golden window is incomplete.');
  return { samples, probs: windowProbs(window, motion) };
}

function windowProbs(window: MotionWindow, motion: MotionModel | null): number[] {
  if (motion?.kind === 'logreg') return Array.from(logregProbs(motionFeatures(window), motion));
  if (motion?.kind === 'gru') return Array.from(gruProbs(motionSequence(window), motion));
  const label = motion ? (motionRule(motionFeatures(window), motion.rule) ?? 'none') : 'none';
  return oneHot(MOTION_LABELS.indexOf(label), MOTION_LABELS.length);
}

/** The shipped file: the adopted candidates trained and tuned on all five people. */
export function buildGestureModel(
  { adopted, winner, dataHash, planFile, planCommit }: ExportDecision,
  fold: TrainingFold,
  exports: readonly LoadedTorchExport[],
  trainers: Trainers = { pose: trainPoseMlp, motion: trainMotionLogreg },
) {
  if (winner.pose === false && winner.motion === false) {
    throw new RangeError('No gesture candidate was adopted.');
  }
  const expected = adoptionOf(winner);
  if (adopted.pose !== expected.pose || adopted.motion !== expected.motion) {
    throw new RangeError('The adopted gesture candidates and the winners do not agree.');
  }
  const pose = finalPose(winner.pose, fold, exports, trainers);
  const motion = finalMotion(winner.motion, fold, exports, trainers);
  return {
    format: 'simlab-gesture-model',
    version: 1,
    generator: 'tests/gestures/export.gestures.ts',
    review_status: 'pending',
    featureVersion: FEATURE_VERSION,
    handFeatures: HAND_FEATURES_LENGTH,
    motionFeatures: MOTION_FEATURES_LENGTH,
    motionSteps: MOTION_GRID_POINTS,
    motionStepInputs: MOTION_STEP_INPUTS,
    windowMs: MOTION_WINDOW_MS,
    gridHz: MOTION_GRID_HZ,
    poseLabels: POSE_LABELS,
    motionLabels: MOTION_LABELS,
    adopted,
    pose,
    motion,
    golden: {
      hands: Array.from({ length: 20 }, (_, index) => goldenHand(index, pose)),
      windows: Array.from({ length: 10 }, (_, index) => goldenWindow(index, motion)),
    },
    dataHash,
    planFile,
    planCommit,
    seed: 1,
  };
}

export type GestureModelFile = ReturnType<typeof buildGestureModel>;
