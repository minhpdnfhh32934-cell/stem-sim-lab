import { createHash } from 'node:crypto';
import { anonymizeParticipants } from './report';
import {
  createGestureClassifier,
  gruProbs,
  logregProbs,
  mlpProbs,
  rulesClassifier,
  type GestureModel,
  type GruMotionModel,
  type LogregMotionModel,
  type PoseMlpModel,
} from '../classifier';
import {
  MOTION_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  type MotionLabel,
  type PoseLabel,
} from '../gestureProtocol';
import {
  armSample,
  createMotionBuffer,
  handFeatures,
  motionFeatures,
  motionSequence,
} from '../features';
import { classifyHand, PINCH_OFF, PINCH_ON, pinchRatio } from '../gestures';
import { MOTION_REFRACTORY_MS, MOTION_FIRING_CONSECUTIVE, motionRule } from '../motion';
import {
  makeFistHand,
  makeOpenHand,
  makePinchedHand,
  makePointingHand,
  makePoseFrame,
} from '../testing';
import { POSE, type ArmMotion, type ArmSample, type HandPose } from '../types';
import {
  buildMotionSamples,
  buildPoseSamples,
  fitSequenceStandardizer,
  fitStandardizer,
  inverseFrequencyClassWeights,
  standardizeRows,
  standardizeSequences,
} from './samples';
import type { MotionSample, PoseSample, Standardizer } from './samples';
import { trainNet } from './net';
import type { Take } from './dataset';
import { encodeFold, featuresHash as hashFoldFeatures } from './folds';
import type { FoldId, FoldInput, FoldMeta, FoldRow } from './folds';
import type { LoadedTorchExport } from './torchFold';

export interface GesturePlan {
  planVersion: number;
  minPeople: number;
  minSessionsPerPerson: number;
  pose: {
    f1GainOverTunedRules: number;
    falsePressesPerMinNotWorse: boolean;
    pinchRecallMaxDrop: number;
  };
  motion: { minMacroF1: number; maxFalseTriggersPerMin: number; modelGainOverRule: number };
  trainerSanityMaxF1Gap: number;
  simplicityOrder: string[];
  complexMustBeatSimplerBy: number;
}

export interface TrainingFoldData {
  input: FoldInput;
  takes: Take[];
  poseSamples: PoseSample[];
  motionSamples: MotionSample[];
  poseStandardizer: Standardizer;
  motionStandardizer: Standardizer;
  sequenceStandardizer: Standardizer;
  poseX: Float64Array[];
  motionX: Float64Array[];
  sequenceX: Float64Array[];
}

export interface PersonMetrics {
  macroF1: number;
  falsePerMinute: number;
  pinchRecall?: number;
  confusion: number[][];
  noHandFraction?: number;
  minutes: number;
  trueSupport: number[];
  mainHandConfusion?: number[][];
  otherHandConfusion?: number[][];
}

export interface CandidateMetrics {
  name: string;
  people: Record<string, PersonMetrics>;
}

export interface EvaluationResult {
  verdict: string;
  dataHash: string;
  planFile: string;
  planCommit: string;
  adopted: { pose: boolean; motion: 'model' | 'rule' | false };
  winner: { pose: string | false; motion: string | false };
  mapping: Record<string, string>;
  pose: CandidateMetrics[];
  motion: CandidateMetrics[];
  stability: CandidateMetrics[];
  handSideMacroF1: Array<{ candidate: string; mainHand: number; otherHand: number }>;
  ruleChangeProposed: boolean;
  classifierMsPerFrame: number;
  foldMeta: FoldMeta[];
  invalidSessionCount: number;
}

export interface EvaluateHooks {
  trainPose?: (fold: TrainingFoldData, seed: number) => PoseMlpModel;
  trainMotion?: (fold: TrainingFoldData, seed: number) => LogregMotionModel;
  tune?: (kind: 'pose' | 'motion', fold: TrainingFoldData, candidate: string) => void;
  writeFold?: (fold: FoldInput) => void;
  buildFold?: (
    takes: readonly Take[],
    participants: readonly string[],
    fold: FoldId,
    dataHash: string,
    planCommit: string,
    heldOutParticipant: string,
  ) => TrainingFoldData;
}

export interface EvaluateInput {
  takes: readonly Take[];
  validParticipants: readonly string[];
  rawLines: readonly string[];
  plan: GesturePlan;
  planFile: string;
  planCommit: string;
  torchByFold?: ReadonlyMap<number, readonly LoadedTorchExport[]>;
  invalidSessionCount?: number;
}

export interface GestureModelFile {
  format: 'simlab-gesture-model';
  version: 1;
  generator: 'tests/gestures/export.gestures.ts';
  review_status: 'pending';
  featureVersion: 1;
  handFeatures: 65;
  motionFeatures: 17;
  motionSteps: 11;
  motionStepInputs: 8;
  windowMs: 1000;
  gridHz: 10;
  poseLabels: readonly string[];
  motionLabels: readonly string[];
  adopted: EvaluationResult['adopted'];
  pose: PoseMlpModel | null;
  motion: GestureModel['motion'];
  golden: {
    hands: Array<{ world: number[]; handedness: 'Left' | 'Right'; probs: number[] }>;
    windows: Array<{ samples: Array<{ t: number; s: ArmSample | null }>; probs: number[] }>;
  };
  dataHash: string;
  planFile: string;
  planCommit: string;
  seed: 1;
}

export function parsePlanBlock(fileName: string, markdown: string): GesturePlan {
  const versionMatch = /(?:^|[\\/])plan-v([1-9]\d*)\.md$/.exec(fileName);
  if (!versionMatch) throw new RangeError('Plan filename must use plan-v<n>.md.');
  const blocks = [...markdown.matchAll(/```json\s*([\s\S]*?)```/g)];
  if (blocks.length !== 1) throw new RangeError('Plan must contain exactly one json block.');
  let value: unknown;
  try {
    value = JSON.parse(blocks[0]?.[1] ?? '') as unknown;
  } catch {
    throw new RangeError('Plan json block is invalid.');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RangeError('Plan json block must be an object.');
  }
  const plan = value as Partial<GesturePlan>;
  const finite = (number: unknown): number =>
    typeof number === 'number' && Number.isFinite(number) ? number : Number.NaN;
  const valid =
    plan.planVersion === Number(versionMatch[1]) &&
    Number.isInteger(plan.minPeople) &&
    Number.isInteger(plan.minSessionsPerPerson) &&
    plan.pose !== undefined &&
    plan.motion !== undefined &&
    Number.isFinite(finite(plan.pose.f1GainOverTunedRules)) &&
    typeof plan.pose.falsePressesPerMinNotWorse === 'boolean' &&
    Number.isFinite(finite(plan.pose.pinchRecallMaxDrop)) &&
    Number.isFinite(finite(plan.motion.minMacroF1)) &&
    Number.isFinite(finite(plan.motion.maxFalseTriggersPerMin)) &&
    Number.isFinite(finite(plan.motion.modelGainOverRule)) &&
    Number.isFinite(finite(plan.trainerSanityMaxF1Gap)) &&
    Array.isArray(plan.simplicityOrder) &&
    plan.simplicityOrder.every((entry) => typeof entry === 'string') &&
    Number.isFinite(finite(plan.complexMustBeatSimplerBy));
  if (!valid) throw new RangeError('Plan version or required values are invalid.');
  return plan as GesturePlan;
}

export function validatePlanRegistration(
  fileName: string,
  plan: GesturePlan,
  statusPorcelain: string,
  commits: readonly string[],
): string {
  const version = /(?:^|[\\/])plan-v([1-9]\d*)\.md$/.exec(fileName)?.[1];
  if (!version || Number(version) !== plan.planVersion)
    throw new RangeError('Plan version does not match its filename.');
  if (statusPorcelain.trim() !== '') throw new RangeError('Plan has uncommitted changes.');
  if (commits.length !== 1 || !commits[0])
    throw new RangeError('Plan must have exactly one commit.');
  return commits[0];
}

export function hashLines(lines: readonly string[]): string {
  return createHash('sha256')
    .update([...lines].sort().join('\n'))
    .digest('hex');
}

function sortedTakes(takes: readonly Take[]): Take[] {
  return [...takes].sort(
    (left, right) =>
      left.participant.localeCompare(right.participant) ||
      left.session - right.session ||
      left.n - right.n,
  );
}

function rowsFromSamples(
  samples: readonly { participant: string; y: number }[],
  values: readonly ArrayLike<number>[],
): FoldRow[] {
  return samples.map((sample, index) => ({
    participant: sample.participant,
    y: sample.y,
    x: values[index] ?? [],
  }));
}

export function buildTrainingFold(
  allTakes: readonly Take[],
  trainingParticipants: readonly string[],
  fold: FoldId,
  dataHash: string,
  planCommit: string,
  heldOutParticipant?: string,
): TrainingFoldData {
  const allowed = new Set(trainingParticipants);
  const takes = sortedTakes(allTakes.filter((take) => allowed.has(take.participant)));
  const poseSamples = buildPoseSamples(takes);
  const motionSamples = buildMotionSamples(takes);
  const poseStandardizer = fitStandardizer(
    poseSamples.map((sample) => sample.x),
    65,
  );
  const motionStandardizer = fitStandardizer(
    motionSamples.map((sample) => sample.x),
    17,
  );
  const sequenceStandardizer = fitSequenceStandardizer(
    motionSamples.map((sample) => sample.sequence),
  );
  const poseX = standardizeRows(
    poseSamples.map((sample) => sample.x),
    poseStandardizer,
  );
  const motionX = standardizeRows(
    motionSamples.map((sample) => sample.x),
    motionStandardizer,
  );
  const sequenceX = standardizeSequences(
    motionSamples.map((sample) => sample.sequence),
    sequenceStandardizer,
  );
  const poseWeights = inverseFrequencyClassWeights(
    poseSamples.map((sample) => sample.y),
    POSE_LABELS.length,
  );
  const motionWeights = inverseFrequencyClassWeights(
    motionSamples.map((sample) => sample.y),
    MOTION_LABELS.length,
  );
  const input: FoldInput = {
    fold,
    ...(heldOutParticipant === undefined ? {} : { heldOutParticipant }),
    trainingParticipants: [...trainingParticipants],
    dataHash,
    planCommit,
    pose: { rows: rowsFromSamples(poseSamples, poseX), classWeights: poseWeights },
    motion17: { rows: rowsFromSamples(motionSamples, motionX), classWeights: motionWeights },
    motionSeq: { rows: rowsFromSamples(motionSamples, sequenceX), classWeights: motionWeights },
  };
  return {
    input,
    takes,
    poseSamples,
    motionSamples,
    poseStandardizer,
    motionStandardizer,
    sequenceStandardizer,
    poseX,
    motionX,
    sequenceX,
  };
}

export function macroF1(
  truth: readonly number[],
  prediction: readonly number[],
  classes: number,
): number {
  if (truth.length !== prediction.length || !Number.isInteger(classes) || classes < 1) {
    throw new RangeError('Metric inputs have invalid dimensions.');
  }
  let sum = 0;
  for (let label = 0; label < classes; label++) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let index = 0; index < truth.length; index++) {
      if (truth[index] === label && prediction[index] === label) tp++;
      else if (truth[index] !== label && prediction[index] === label) fp++;
      else if (truth[index] === label && prediction[index] !== label) fn++;
    }
    const denominator = 2 * tp + fp + fn;
    sum += denominator === 0 ? 0 : (2 * tp) / denominator;
  }
  return sum / classes;
}

export function confusionMatrix(
  truth: readonly number[],
  prediction: readonly number[],
  classes: number,
): number[][] {
  const columns = Math.max(classes, ...prediction.map((value) => value + 1));
  const matrix = Array.from({ length: classes }, () => new Array<number>(columns).fill(0));
  truth.forEach((actual, index) => {
    const expected = prediction[index];
    const row = matrix[actual];
    if (expected === undefined || !row) return;
    row[expected] = (row[expected] ?? 0) + 1;
  });
  return matrix;
}

function macroF1FromConfusions(matrices: readonly number[][][], classes: number): number {
  const pooled = Array.from({ length: classes }, () => new Array<number>(classes).fill(0));
  for (const matrix of matrices) {
    for (let actual = 0; actual < classes; actual++) {
      const target = pooled[actual];
      if (!target) continue;
      for (let predicted = 0; predicted < classes; predicted++) {
        const row = matrix[actual];
        target[predicted] = (target[predicted] ?? 0) + (row?.[predicted] ?? 0);
      }
    }
  }
  let total = 0;
  for (let label = 0; label < classes; label++) {
    const truePositive = pooled[label]?.[label] ?? 0;
    let falsePositive = 0;
    let falseNegative = 0;
    for (let other = 0; other < classes; other++) {
      if (other !== label) {
        falsePositive += pooled[other]?.[label] ?? 0;
        falseNegative += pooled[label]?.[other] ?? 0;
      }
    }
    const denominator = 2 * truePositive + falsePositive + falseNegative;
    total += denominator === 0 ? 0 : (2 * truePositive) / denominator;
  }
  return total / classes;
}

function takeMinutes(takes: readonly Take[]): number {
  return takes.reduce((sum, take) => sum + take.durationMs, 0) / 60_000;
}

function orderedFrames(take: Take): Take['frames'] {
  return take.frames
    .map((frame, index) => ({ frame, index }))
    .sort((left, right) => left.frame.t - right.frame.t || left.index - right.index)
    .map(({ frame }) => frame);
}

export function poseMetrics(
  takes: readonly Take[],
  classifier: ReturnType<typeof createGestureClassifier>,
): PersonMetrics {
  const actual: number[] = [];
  const predicted: number[] = [];
  const mainActual: number[] = [];
  const mainPredicted: number[] = [];
  const otherActual: number[] = [];
  const otherPredicted: number[] = [];
  const negativeTakes = takes.filter((take) => take.task === 'idle' && take.label !== 'idle.use');
  let falseEdges = 0;
  let noHand = 0;
  let allFrames = 0;
  let pinchActual = 0;
  let pinchCorrect = 0;
  for (const take of takes) {
    if (take.task === 'pose') {
      const label = POSE_LABELS.indexOf(take.label as PoseLabel);
      classifier.reset();
      for (const frame of orderedFrames(take)) {
        if (frame.t < 500) continue;
        const result = frame.hand
          ? classifier.hand(frame.hand.world, frame.hand.handedness)
          : (classifier.reset(), { pose: 'none' as HandPose, pressed: false });
        actual.push(label);
        const posePrediction = POSE_LABELS.indexOf(result.pose);
        predicted.push(posePrediction);
        (take.hand === 'main' ? mainActual : otherActual).push(label);
        (take.hand === 'main' ? mainPredicted : otherPredicted).push(posePrediction);
        allFrames++;
        if (!frame.hand) noHand++;
        if (label === POSE_LABELS.indexOf('pinch')) {
          pinchActual++;
          if (result.pose === 'pinch') pinchCorrect++;
        }
      }
    } else if (take.task === 'idle' && take.label !== 'idle.use') {
      classifier.reset();
      let previousPressed = false;
      for (const frame of orderedFrames(take)) {
        const pressed = frame.hand
          ? classifier.hand(frame.hand.world, frame.hand.handedness).pressed
          : false;
        if (!frame.hand) classifier.reset();
        if (pressed && !previousPressed) falseEdges++;
        previousPressed = pressed;
      }
    }
  }
  const labels = actual.length ? actual : [];
  return {
    macroF1: macroF1(labels, predicted, POSE_LABELS.length),
    falsePerMinute: takeMinutes(negativeTakes) === 0 ? 0 : falseEdges / takeMinutes(negativeTakes),
    pinchRecall: pinchActual === 0 ? 0 : pinchCorrect / pinchActual,
    confusion: confusionMatrix(actual, predicted, POSE_LABELS.length),
    noHandFraction: allFrames === 0 ? 0 : noHand / allFrames,
    minutes: takeMinutes(takes),
    trueSupport: POSE_LABELS.map((_, label) => actual.filter((value) => value === label).length),
    mainHandConfusion: confusionMatrix(mainActual, mainPredicted, POSE_LABELS.length),
    otherHandConfusion: confusionMatrix(otherActual, otherPredicted, POSE_LABELS.length),
  };
}

function motionEvents(
  take: Take,
  classifier: ReturnType<typeof createGestureClassifier>,
): Array<{ t: number; label: ArmMotion }> {
  classifier.reset();
  const events: Array<{ t: number; label: ArmMotion }> = [];
  for (const frame of orderedFrames(take)) {
    const event = classifier.motion(armSample(frame.hand, frame.pose, take.aspect), frame.t);
    if (event) events.push({ t: frame.t, label: event });
  }
  return events;
}

export function motionTakePrediction(
  take: Take,
  events: readonly { t: number; label: ArmMotion }[],
): MotionLabel {
  const start = take.cueMs ?? 0;
  const end = Math.min(start + 2000, take.durationMs);
  const scored = events.filter((event) => event.t >= start && event.t <= end);
  return scored.length === 1 ? (scored[0]?.label ?? 'none') : 'none';
}

export function falseTriggersPerMinute(events: number, takes: readonly Take[]): number {
  const minutes = takeMinutes(takes);
  return minutes === 0 ? 0 : events / minutes;
}

export function motionMetrics(
  takes: readonly Take[],
  classifier: ReturnType<typeof createGestureClassifier>,
): PersonMetrics {
  const truth: number[] = [];
  const prediction: number[] = [];
  let falseEvents = 0;
  const negatives = takes.filter((take) => take.task === 'idle' || take.task === 'pose');
  for (const take of takes) {
    const events = motionEvents(take, classifier);
    if (take.task === 'motion') {
      const label = take.label as MotionLabel;
      truth.push(MOTION_LABELS.indexOf(label));
      prediction.push(MOTION_LABELS.indexOf(motionTakePrediction(take, events)));
    } else {
      falseEvents += events.length;
    }
  }
  return {
    macroF1: macroF1(truth, prediction, MOTION_TASK_LABELS.length),
    falsePerMinute: falseTriggersPerMinute(falseEvents, negatives),
    confusion: confusionMatrix(truth, prediction, MOTION_TASK_LABELS.length),
    minutes: takeMinutes(takes),
    trueSupport: MOTION_TASK_LABELS.map(
      (_, label) => truth.filter((value) => value === label).length,
    ),
  };
}

function makePoseModel(
  fold: TrainingFoldData,
  trained: PoseMlpModel,
  on: number,
  off: number,
): PoseMlpModel {
  return {
    ...trained,
    mean: fold.poseStandardizer.mean,
    std: fold.poseStandardizer.std,
    pinchOn: on,
    pinchOff: off,
  };
}

function makeLogregModel(
  fold: TrainingFoldData,
  trained: LogregMotionModel,
  theta: number,
): LogregMotionModel {
  return {
    ...trained,
    mean: fold.motionStandardizer.mean,
    std: fold.motionStandardizer.std,
    theta,
    consecutive: MOTION_FIRING_CONSECUTIVE,
    refractoryMs: MOTION_REFRACTORY_MS,
  };
}

export function posePasses(
  candidate: PersonMetrics,
  baseline: PersonMetrics,
  plan: GesturePlan,
): boolean {
  return (
    candidate.macroF1 >= baseline.macroF1 + plan.pose.f1GainOverTunedRules &&
    (!plan.pose.falsePressesPerMinNotWorse ||
      candidate.falsePerMinute <= baseline.falsePerMinute) &&
    (candidate.pinchRecall ?? 0) >= (baseline.pinchRecall ?? 0) - plan.pose.pinchRecallMaxDrop
  );
}

export function motionModelPasses(
  candidate: PersonMetrics,
  rule: PersonMetrics,
  plan: GesturePlan,
): boolean {
  return (
    candidate.macroF1 >= plan.motion.minMacroF1 &&
    candidate.macroF1 >= rule.macroF1 + plan.motion.modelGainOverRule &&
    candidate.falsePerMinute <= plan.motion.maxFalseTriggersPerMin
  );
}

export function motionRulePasses(score: PersonMetrics, plan: GesturePlan): boolean {
  return (
    score.macroF1 >= plan.motion.minMacroF1 &&
    score.falsePerMinute <= plan.motion.maxFalseTriggersPerMin
  );
}

export function trainerSanityVeto(
  ts: CandidateMetrics | undefined,
  torch: CandidateMetrics | undefined,
  people: readonly string[],
  maxGap: number,
): boolean {
  if (!ts || !torch) return false;
  return people.some((person) => {
    const tsScore = ts.people[person]?.macroF1;
    const torchScore = torch.people[person]?.macroF1;
    return (
      tsScore === undefined || torchScore === undefined || Math.abs(tsScore - torchScore) > maxGap
    );
  });
}

export function allPeoplePass(
  candidate: CandidateMetrics,
  baseline: CandidateMetrics,
  plan: GesturePlan,
  check: (metrics: PersonMetrics, base: PersonMetrics, plan: GesturePlan) => boolean,
): boolean {
  return (
    Object.keys(baseline.people).length > 0 &&
    Object.entries(baseline.people).every(([person, base]) => {
      const score = candidate.people[person];
      return score !== undefined && check(score, base, plan);
    })
  );
}

export function selectSimpleWinner(
  candidates: readonly CandidateMetrics[],
  order: readonly string[],
  margin: number,
): string | false {
  let winner: CandidateMetrics | undefined;
  for (const name of order) {
    const candidate = candidates.find((entry) => entry.name === name);
    if (!candidate) continue;
    if (!winner) {
      winner = candidate;
      continue;
    }
    const improvesEveryPerson = Object.entries(winner.people).every(([person, previous]) => {
      const next = candidate.people[person];
      return (
        next !== undefined &&
        next.macroF1 >= previous.macroF1 + margin &&
        next.falsePerMinute <= previous.falsePerMinute
      );
    });
    if (improvesEveryPerson) winner = candidate;
  }
  return winner?.name ?? false;
}

function classifierForPose(model: PoseMlpModel | null, thresholds?: { on: number; off: number }) {
  if (!model) return rulesClassifier(thresholds);
  const selected = thresholds
    ? { ...model, pinchOn: thresholds.on, pinchOff: thresholds.off }
    : model;
  return createGestureClassifier({
    adopted: { pose: true, motion: false },
    pose: selected,
    motion: null,
  });
}

function classifierForMotion(model: GestureModel['motion']) {
  return createGestureClassifier({
    adopted: { pose: false, motion: model ? (model.kind === 'rule' ? 'rule' : 'model') : false },
    pose: null,
    motion: model,
  });
}

export function tuneRulePose(takes: readonly Take[]): { on: number; off: number } {
  let best = { on: PINCH_ON, off: PINCH_OFF, score: Number.NEGATIVE_INFINITY };
  const idle = takes.filter((take) => take.task === 'idle' && take.label !== 'idle.use');
  const idleMinutes = takeMinutes(idle);
  for (let onStep = 15; onStep <= 40; onStep += 5) {
    for (let offStep = onStep + 5; offStep <= 50; offStep += 5) {
      const on = onStep / 100;
      const off = offStep / 100;
      const classifier = rulesClassifier({ on, off });
      let edges = 0;
      let recall = 0;
      let totalPinches = 0;
      for (const take of takes) {
        if (take.task !== 'pose' && !idle.includes(take)) continue;
        classifier.reset();
        let last = false;
        for (const frame of take.frames) {
          if (take.task === 'pose' && frame.t < 500) continue;
          const ratio = frame.hand ? frame.hand.world : null;
          const current = ratio
            ? classifier.hand(ratio, frame.hand?.handedness ?? 'Right').pressed
            : false;
          const pressed = frame.hand ? current : false;
          if (take.task === 'pose' && take.label === 'pinch') {
            totalPinches++;
            if (pressed) recall++;
          }
          if (take.task === 'idle' && pressed && !last) edges++;
          last = pressed;
        }
      }
      const rate = idleMinutes === 0 ? 0 : edges / idleMinutes;
      const score =
        rate <= 1 ? (totalPinches === 0 ? 0 : recall / totalPinches) : Number.NEGATIVE_INFINITY;
      if (score > best.score) best = { on, off, score };
    }
  }
  return { on: best.on, off: best.off };
}

export function tunePoseModel(
  takes: readonly Take[],
  fold: TrainingFoldData,
  model: PoseMlpModel,
  falseRateLimit: number,
): { on: number; off: number } {
  let best = { on: 0.7, off: 0.3, recall: Number.NEGATIVE_INFINITY };
  for (let onStep = 5; onStep <= 9; onStep++) {
    for (let offStep = 2; offStep < onStep; offStep++) {
      const on = onStep / 10;
      const off = offStep / 10;
      const score = poseMetrics(takes, classifierForPose(makePoseModel(fold, model, on, off)));
      if (score.falsePerMinute <= falseRateLimit && (score.pinchRecall ?? 0) > best.recall) {
        best = { on, off, recall: score.pinchRecall ?? 0 };
      }
    }
  }
  return { on: best.on, off: best.off };
}

export function tuneRuleMotion(takes: readonly Take[]): {
  swipe: number;
  raise: number;
  push: number;
} {
  let best = { swipe: 0.5, raise: 0.5, push: 0.5, score: Number.NEGATIVE_INFINITY };
  for (let step = 1; step <= 5; step++) {
    const threshold = step / 10;
    const rule: GestureModel['motion'] = {
      kind: 'rule',
      rule: { swipe: threshold, raise: threshold, push: threshold },
      consecutive: MOTION_FIRING_CONSECUTIVE,
      refractoryMs: MOTION_REFRACTORY_MS,
    };
    const score = motionMetrics(takes, classifierForMotion(rule));
    if (score.falsePerMinute <= 1 && score.macroF1 > best.score) {
      best = { swipe: threshold, raise: threshold, push: threshold, score: score.macroF1 };
    }
  }
  return { swipe: best.swipe, raise: best.raise, push: best.push };
}

function trainPoseDefault(fold: TrainingFoldData, seed = 1): PoseMlpModel {
  const result = trainNet({
    x: fold.poseX,
    y: fold.poseSamples.map((sample) => sample.y),
    hidden: 32,
    lr: 0.01,
    l2: 1e-3,
    epochs: 400,
    seed,
    classWeights: fold.input.pose.classWeights,
  });
  return {
    trainer: 'ts',
    mean: fold.poseStandardizer.mean,
    std: fold.poseStandardizer.std,
    W1: result.model.W1,
    b1: result.model.b1,
    W2: result.model.W2,
    b2: result.model.b2,
    pinchOn: 0.7,
    pinchOff: 0.3,
  };
}

function trainMotionDefault(fold: TrainingFoldData, seed = 1): LogregMotionModel {
  const result = trainNet({
    x: fold.motionX,
    y: fold.motionSamples.map((sample) => sample.y),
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
    mean: fold.motionStandardizer.mean,
    std: fold.motionStandardizer.std,
    W: result.model.W1,
    b: result.model.b1,
    theta: 0.7,
    consecutive: MOTION_FIRING_CONSECUTIVE,
    refractoryMs: MOTION_REFRACTORY_MS,
  };
}

function torchModel(
  fold: TrainingFoldData,
  entry: LoadedTorchExport,
): PoseMlpModel | GruMotionModel {
  if (entry.candidate === 'pose-mlp') {
    return {
      trainer: 'torch',
      mean: fold.poseStandardizer.mean,
      std: fold.poseStandardizer.std,
      ...entry.weights,
      pinchOn: 0.7,
      pinchOff: 0.3,
    };
  }
  return {
    kind: 'gru',
    trainer: 'torch',
    mean: fold.sequenceStandardizer.mean,
    std: fold.sequenceStandardizer.std,
    hidden: 16,
    ...entry.weights,
    theta: 0.7,
    consecutive: MOTION_FIRING_CONSECUTIVE,
    refractoryMs: MOTION_REFRACTORY_MS,
  };
}

export function tuneTheta(
  takes: readonly Take[],
  model: LogregMotionModel | GruMotionModel,
): number {
  let best = { theta: 0.5, score: Number.NEGATIVE_INFINITY };
  for (let step = 5; step <= 9; step++) {
    const theta = step / 10;
    const classifier = classifierForMotion({ ...model, theta });
    const score = motionMetrics(takes, classifier);
    if (score.falsePerMinute <= 1 && score.macroF1 > best.score)
      best = { theta, score: score.macroF1 };
  }
  return best.theta;
}

function validateTorchByFold(
  fold: number,
  exports: readonly LoadedTorchExport[] | undefined,
): void {
  if (!exports) return;
  for (const entry of exports) {
    const expectedFold = entry.fold;
    if (expectedFold !== fold) throw new RangeError('Torch export does not match its fold.');
  }
}

export function evaluateLopo(input: EvaluateInput, hooks: EvaluateHooks = {}): EvaluationResult {
  const people = [...new Set(input.validParticipants)].sort();
  const eligible = people.filter(
    (person) =>
      new Set(input.takes.filter((take) => take.participant === person).map((take) => take.session))
        .size >= input.plan.minSessionsPerPerson,
  );
  const dataHash = hashLines(input.rawLines);
  const mapping = anonymizeParticipants(eligible, input.rawLines);
  if (eligible.length < input.plan.minPeople) {
    return {
      verdict: 'KHÔNG ĐỦ DỮ LIỆU',
      dataHash,
      planFile: input.planFile,
      planCommit: input.planCommit,
      adopted: { pose: false, motion: false },
      winner: { pose: false, motion: false },
      mapping,
      pose: [],
      motion: [],
      stability: [],
      handSideMacroF1: [],
      ruleChangeProposed: false,
      classifierMsPerFrame: 0,
      foldMeta: [],
      invalidSessionCount: input.invalidSessionCount ?? 0,
    };
  }
  if (eligible.length > 5) throw new RangeError('LOPO supports exactly five valid participants.');

  const poseScores = new Map<string, CandidateMetrics>();
  const motionScores = new Map<string, CandidateMetrics>();
  const stabilityScores = new Map<string, CandidateMetrics>();
  const foldMeta: FoldMeta[] = [];
  const motionRuleByPerson = new Map<string, PersonMetrics>();
  let replayMs = 0;
  let replayFrames = 0;

  const measure = <T>(takes: readonly Take[], score: () => T): T => {
    const started = performance.now();
    const result = score();
    replayMs += performance.now() - started;
    replayFrames += takes.reduce((sum, take) => sum + take.frames.length, 0);
    return result;
  };

  const record = (
    target: Map<string, CandidateMetrics>,
    name: string,
    person: string,
    score: PersonMetrics,
  ) => {
    const entry = target.get(name) ?? { name, people: {} };
    entry.people[person] = score;
    target.set(name, entry);
  };

  for (const [foldIndex, heldOut] of eligible.entries()) {
    const trainingParticipants = eligible.filter((person) => person !== heldOut);
    const fold = (hooks.buildFold ?? buildTrainingFold)(
      input.takes,
      trainingParticipants,
      foldIndex,
      dataHash,
      input.planCommit,
      heldOut,
    );
    hooks.writeFold?.(fold.input);
    const trainingTakes = fold.takes;
    const testTakes = sortedTakes(input.takes.filter((take) => take.participant === heldOut));
    const scorePose = (classifier: ReturnType<typeof createGestureClassifier>) =>
      measure(testTakes, () => poseMetrics(testTakes, classifier));
    const scoreMotion = (classifier: ReturnType<typeof createGestureClassifier>) =>
      measure(testTakes, () => motionMetrics(testTakes, classifier));
    const meta: FoldMeta = {
      format: 'simlab-gesture-features',
      featureVersion: 1,
      fold: foldIndex,
      featuresHash: hashFoldFeatures(encodeFold(fold.input)),
      dataHash,
      planCommit: input.planCommit,
      pose: {
        n: fold.input.pose.rows.length,
        d: 65,
        classes: POSE_LABELS.length,
        classWeights: [...fold.input.pose.classWeights],
      },
      motion17: {
        n: fold.input.motion17.rows.length,
        d: 17,
        classes: MOTION_LABELS.length,
        classWeights: [...fold.input.motion17.classWeights],
      },
      motionSeq: {
        n: fold.input.motionSeq.rows.length,
        steps: 11,
        d: 8,
        classes: MOTION_LABELS.length,
        classWeights: [...fold.input.motionSeq.classWeights],
      },
    };
    foldMeta.push(meta);

    hooks.tune?.('pose', fold, 'pose.rules.tuned');
    const thresholds = tuneRulePose(trainingTakes);
    const tunedRule = scorePose(classifierForPose(null, thresholds));
    const shippedRule = scorePose(createGestureClassifier(null));
    const trainPose = hooks.trainPose ?? trainPoseDefault;
    const tsPose = trainPose(fold, 1);
    hooks.tune?.('pose', fold, 'pose.mlp.ts');
    const ruleTrainingScore = poseMetrics(trainingTakes, classifierForPose(null, thresholds));
    const tsPoseThreshold = tunePoseModel(
      trainingTakes,
      fold,
      tsPose,
      ruleTrainingScore.falsePerMinute,
    );
    const tsPoseScore = scorePose(
      classifierForPose(makePoseModel(fold, tsPose, tsPoseThreshold.on, tsPoseThreshold.off)),
    );
    record(poseScores, 'pose.rules.shipped', heldOut, shippedRule);
    record(poseScores, 'pose.rules.tuned', heldOut, tunedRule);
    record(poseScores, 'pose.mlp.ts', heldOut, tsPoseScore);

    for (const seed of [2, 3]) {
      const seedPose = trainPose(fold, seed);
      const seedThreshold = tunePoseModel(
        trainingTakes,
        fold,
        seedPose,
        ruleTrainingScore.falsePerMinute,
      );
      hooks.tune?.('pose', fold, `pose.mlp.ts.seed${seed}`);
      record(
        stabilityScores,
        `pose.mlp.ts.seed${seed}`,
        heldOut,
        scorePose(
          classifierForPose(makePoseModel(fold, seedPose, seedThreshold.on, seedThreshold.off)),
        ),
      );
    }

    const exports = input.torchByFold?.get(foldIndex);
    validateTorchByFold(foldIndex, exports);
    const poseTorch = exports?.find((entry) => entry.candidate === 'pose-mlp' && entry.seed === 1);
    if (poseTorch) {
      const torchPose = torchModel(fold, poseTorch) as PoseMlpModel;
      const threshold = tunePoseModel(
        trainingTakes,
        fold,
        torchPose,
        ruleTrainingScore.falsePerMinute,
      );
      const score = scorePose(
        classifierForPose(makePoseModel(fold, torchPose, threshold.on, threshold.off)),
      );
      record(poseScores, 'pose.mlp.torch', heldOut, score);
    }
    for (const seed of [2, 3]) {
      const seedExport = exports?.find(
        (entry) => entry.candidate === 'pose-mlp' && entry.seed === seed,
      );
      if (!seedExport) continue;
      const seedPose = torchModel(fold, seedExport) as PoseMlpModel;
      const seedThreshold = tunePoseModel(
        trainingTakes,
        fold,
        seedPose,
        ruleTrainingScore.falsePerMinute,
      );
      hooks.tune?.('pose', fold, `pose.mlp.torch.seed${seed}`);
      record(
        stabilityScores,
        `pose.mlp.torch.seed${seed}`,
        heldOut,
        scorePose(
          classifierForPose(makePoseModel(fold, seedPose, seedThreshold.on, seedThreshold.off)),
        ),
      );
    }

    hooks.tune?.('motion', fold, 'motion.rule');
    const ruleThreshold = tuneRuleMotion(trainingTakes);
    const ruleCandidate: GestureModel['motion'] = {
      kind: 'rule',
      rule: ruleThreshold,
      consecutive: MOTION_FIRING_CONSECUTIVE,
      refractoryMs: MOTION_REFRACTORY_MS,
    };
    const ruleScore = scoreMotion(classifierForMotion(ruleCandidate));
    record(motionScores, 'motion.rule', heldOut, ruleScore);
    motionRuleByPerson.set(heldOut, ruleScore);
    const trainMotion = hooks.trainMotion ?? trainMotionDefault;
    const trainedMotion = trainMotion(fold, 1);
    hooks.tune?.('motion', fold, 'motion.logreg.ts');
    const theta = tuneTheta(trainingTakes, trainedMotion);
    const logreg = makeLogregModel(fold, trainedMotion, theta);
    record(motionScores, 'motion.logreg.ts', heldOut, scoreMotion(classifierForMotion(logreg)));
    for (const seed of [2, 3]) {
      const seedMotion = trainMotion(fold, seed);
      const seedTheta = tuneTheta(trainingTakes, seedMotion);
      hooks.tune?.('motion', fold, `motion.logreg.ts.seed${seed}`);
      record(
        stabilityScores,
        `motion.logreg.ts.seed${seed}`,
        heldOut,
        scoreMotion(classifierForMotion(makeLogregModel(fold, seedMotion, seedTheta))),
      );
    }
    const motionTorch = exports?.find(
      (entry) => entry.candidate === 'motion-gru' && entry.seed === 1,
    );
    if (motionTorch) {
      const gru = torchModel(fold, motionTorch) as GruMotionModel;
      hooks.tune?.('motion', fold, 'motion.gru.torch');
      gru.theta = tuneTheta(trainingTakes, gru);
      record(motionScores, 'motion.gru.torch', heldOut, scoreMotion(classifierForMotion(gru)));
    }
    for (const seed of [2, 3]) {
      const seedExport = exports?.find(
        (entry) => entry.candidate === 'motion-gru' && entry.seed === seed,
      );
      if (!seedExport) continue;
      const seedGru = torchModel(fold, seedExport) as GruMotionModel;
      seedGru.theta = tuneTheta(trainingTakes, seedGru);
      hooks.tune?.('motion', fold, `motion.gru.torch.seed${seed}`);
      record(
        stabilityScores,
        `motion.gru.torch.seed${seed}`,
        heldOut,
        scoreMotion(classifierForMotion(seedGru)),
      );
    }
  }

  const pose = [...poseScores.values()];
  const motion = [...motionScores.values()];
  const sanityGap = trainerSanityVeto(
    poseScores.get('pose.mlp.ts'),
    poseScores.get('pose.mlp.torch'),
    eligible,
    input.plan.trainerSanityMaxF1Gap,
  );
  const poseCandidates = pose.filter(
    (candidate) => candidate.name !== 'pose.rules.shipped' && candidate.name !== 'pose.rules.tuned',
  );
  const passingPose = poseCandidates.filter((candidate) =>
    allPeoplePass(
      candidate,
      poseScores.get('pose.rules.tuned') ?? { name: '', people: {} },
      input.plan,
      posePasses,
    ),
  );
  const poseOrder = input.plan.simplicityOrder.flatMap((entry) =>
    entry === 'mlp.ts' ? ['pose.mlp.ts'] : entry === 'mlp.torch' ? ['pose.mlp.torch'] : [],
  );
  const poseWinner = sanityGap
    ? false
    : selectSimpleWinner(passingPose, poseOrder, input.plan.complexMustBeatSimplerBy);
  const motionCandidateMetrics = motion.filter((candidate) => candidate.name !== 'motion.rule');
  const motionPass = motionCandidateMetrics.filter((candidate) => {
    const rule = motionScores.get('motion.rule');
    return rule !== undefined && allPeoplePass(candidate, rule, input.plan, motionModelPasses);
  });
  const motionOrder = input.plan.simplicityOrder.flatMap((entry) =>
    entry === 'logreg.ts'
      ? ['motion.logreg.ts']
      : entry === 'gru.torch'
        ? ['motion.gru.torch']
        : [],
  );
  const rulePass =
    [...motionRuleByPerson.values()].length === eligible.length &&
    [...motionRuleByPerson.values()].every((score) => motionRulePasses(score, input.plan));
  const ruleMetrics = motionScores.get('motion.rule');
  const selectedMotion = selectSimpleWinner(
    rulePass && ruleMetrics ? [ruleMetrics, ...motionPass] : motionPass,
    rulePass ? ['motion.rule', ...motionOrder] : motionOrder,
    input.plan.complexMustBeatSimplerBy,
  );
  const handSideMacroF1 = pose.map((candidate) => ({
    candidate: candidate.name,
    mainHand: macroF1FromConfusions(
      Object.values(candidate.people).map((score) => score.mainHandConfusion ?? []),
      POSE_LABELS.length,
    ),
    otherHand: macroF1FromConfusions(
      Object.values(candidate.people).map((score) => score.otherHandConfusion ?? []),
      POSE_LABELS.length,
    ),
  }));
  const ruleChangeProposed = allPeoplePass(
    poseScores.get('pose.rules.tuned') ?? { name: '', people: {} },
    poseScores.get('pose.rules.shipped') ?? { name: '', people: {} },
    input.plan,
    posePasses,
  );
  return {
    verdict: sanityGap ? 'HAI TRÌNH HUẤN LUYỆN LỆCH NHAU' : 'ĐÁNH GIÁ HOÀN TẤT',
    dataHash,
    planFile: input.planFile,
    planCommit: input.planCommit,
    adopted: {
      pose: poseWinner !== false,
      motion: selectedMotion === 'motion.rule' ? 'rule' : selectedMotion ? 'model' : false,
    },
    winner: { pose: poseWinner, motion: selectedMotion },
    mapping,
    pose,
    motion,
    stability: [...stabilityScores.values()],
    handSideMacroF1,
    ruleChangeProposed,
    classifierMsPerFrame: replayFrames === 0 ? 0 : replayMs / replayFrames,
    foldMeta,
    invalidSessionCount: input.invalidSessionCount ?? 0,
  };
}

function oneHot(index: number, size: number): number[] {
  return Array.from({ length: size }, (_, position) => Number(position === index));
}

function goldenArmWindow(variant: number): {
  samples: Array<{ t: number; s: ArmSample | null }>;
  features: Float64Array;
  sequence: Float64Array;
} {
  const buffer = createMotionBuffer();
  const samples: Array<{ t: number; s: ArmSample | null }> = [];
  for (let step = 0; step <= 10; step++) {
    const t = step * 100;
    const x = 0.55 + variant * 0.003 + (step / 10 - 0.5) * 0.12;
    const y = 0.55 + variant * 0.002;
    const hand = makeOpenHand({ center: { x, y } });
    const wrist = hand.image[0];
    if (!wrist) throw new RangeError('Synthetic golden hand is incomplete.');
    const pose = makePoseFrame({
      [POSE.LEFT_ELBOW]: { x: wrist.x - 0.04, y: wrist.y - 0.04, z: 0, visibility: 1 },
      [POSE.LEFT_WRIST]: { ...wrist, visibility: 1 },
    });
    const sample = armSample(hand, pose, 16 / 9);
    samples.push({ t, s: sample });
    buffer.push(t, sample);
  }
  const window = buffer.windowAt(1000);
  if (!window) throw new RangeError('Synthetic golden motion window is incomplete.');
  return { samples, features: motionFeatures(window), sequence: motionSequence(window) };
}

export function buildGestureModelForExport(
  result: Pick<EvaluationResult, 'adopted' | 'winner' | 'dataHash' | 'planFile' | 'planCommit'>,
  fold: TrainingFoldData,
  torchExports: readonly LoadedTorchExport[],
): GestureModelFile {
  let pose: PoseMlpModel | null = null;
  if (result.winner.pose === 'pose.mlp.ts') {
    const trained = trainPoseDefault(fold);
    const thresholds = tunePoseModel(
      fold.takes,
      fold,
      trained,
      poseMetrics(fold.takes, classifierForPose(null, tuneRulePose(fold.takes))).falsePerMinute,
    );
    pose = makePoseModel(fold, trained, thresholds.on, thresholds.off);
  } else if (result.winner.pose === 'pose.mlp.torch') {
    const entry = torchExports.find(
      (candidate) => candidate.candidate === 'pose-mlp' && candidate.seed === 1,
    );
    if (!entry || entry.candidate !== 'pose-mlp')
      throw new RangeError('The adopted pose export is unavailable.');
    const trained = torchModel(fold, entry) as PoseMlpModel;
    const thresholds = tunePoseModel(
      fold.takes,
      fold,
      trained,
      poseMetrics(fold.takes, classifierForPose(null, tuneRulePose(fold.takes))).falsePerMinute,
    );
    pose = makePoseModel(fold, trained, thresholds.on, thresholds.off);
  } else if (result.winner.pose !== false || result.adopted.pose) {
    throw new RangeError('The adopted pose candidate is unsupported.');
  }

  let motion: GestureModel['motion'] = null;
  if (result.winner.motion === 'motion.rule') {
    motion = {
      kind: 'rule',
      rule: tuneRuleMotion(fold.takes),
      consecutive: MOTION_FIRING_CONSECUTIVE,
      refractoryMs: MOTION_REFRACTORY_MS,
    };
  } else if (result.winner.motion === 'motion.logreg.ts') {
    const trained = trainMotionDefault(fold);
    motion = makeLogregModel(fold, trained, tuneTheta(fold.takes, trained));
  } else if (result.winner.motion === 'motion.gru.torch') {
    const entry = torchExports.find(
      (candidate) => candidate.candidate === 'motion-gru' && candidate.seed === 1,
    );
    if (!entry || entry.candidate !== 'motion-gru')
      throw new RangeError('The adopted motion export is unavailable.');
    const model = torchModel(fold, entry) as GruMotionModel;
    model.theta = tuneTheta(fold.takes, model);
    motion = model;
  } else if (result.winner.motion !== false || result.adopted.motion !== false) {
    throw new RangeError('The adopted motion candidate is unsupported.');
  }

  const handKinds = [makePinchedHand, makeFistHand, makePointingHand, makeOpenHand] as const;
  const hands = Array.from({ length: 20 }, (_, index) => {
    const hand = handKinds[index % handKinds.length]?.({
      handedness: index % 2 === 0 ? 'Left' : 'Right',
    });
    if (!hand) throw new RangeError('Synthetic golden hand is unavailable.');
    const features = handFeatures(hand.world, hand.handedness);
    const probabilities =
      pose && features
        ? Array.from(mlpProbs(features, pose))
        : oneHot(
            POSE_LABELS.indexOf(classifyHand(hand.world, pinchRatio(hand.world) < PINCH_ON)),
            POSE_LABELS.length,
          );
    return {
      world: hand.world.flatMap((point) => [point.x, point.y, point.z]),
      handedness: hand.handedness,
      probs: probabilities,
    };
  });
  const windows = Array.from({ length: 10 }, (_, index) => {
    const window = goldenArmWindow(index);
    let probabilities: number[];
    if (motion?.kind === 'logreg') probabilities = Array.from(logregProbs(window.features, motion));
    else if (motion?.kind === 'gru') probabilities = Array.from(gruProbs(window.sequence, motion));
    else if (motion?.kind === 'rule') {
      probabilities = oneHot(
        MOTION_LABELS.indexOf(motionRule(window.features, motion.rule) ?? 'none'),
        MOTION_LABELS.length,
      );
    } else probabilities = oneHot(MOTION_LABELS.indexOf('none'), MOTION_LABELS.length);
    return { samples: window.samples, probs: probabilities };
  });
  return {
    format: 'simlab-gesture-model',
    version: 1,
    generator: 'tests/gestures/export.gestures.ts',
    review_status: 'pending',
    featureVersion: 1,
    handFeatures: 65,
    motionFeatures: 17,
    motionSteps: 11,
    motionStepInputs: 8,
    windowMs: 1000,
    gridHz: 10,
    poseLabels: POSE_LABELS,
    motionLabels: MOTION_LABELS,
    adopted: result.adopted,
    pose,
    motion,
    golden: { hands, windows },
    dataHash: result.dataHash,
    planFile: result.planFile,
    planCommit: result.planCommit,
    seed: 1,
  };
}
