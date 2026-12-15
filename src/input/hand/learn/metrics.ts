import type { GestureClassifier } from '../classifier';
import { armSample, handFeatures } from '../features';
import {
  MOTION_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  type MotionLabel,
  type PoseLabel,
} from '../gestureProtocol';
import type { ArmMotion, HandPose } from '../types';
import type { Take } from './dataset';
import { MOTION_PEAK_SEARCH_AFTER_CUE_MS, POSE_TRAINING_SKIP_MS } from './samples';

/** Rows: true labels; columns: predictions. */
export type Confusion = number[][];

export interface PersonMetrics {
  macroF1: number;
  falsePerMinute: number;
  confusion: Confusion;
  mainHand: Confusion;
  otherHand: Confusion;
}

export interface PoseMetrics extends PersonMetrics {
  pinchRecall: number;
  noHandFraction: number;
}

export interface CandidateMetrics<M extends PersonMetrics = PersonMetrics> {
  name: string;
  people: Record<string, M>;
}

const ratio = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);
const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

function emptyConfusion(rows: number, columns: number): Confusion {
  return Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
}

function count(matrix: Confusion, actual: number, predicted: number): void {
  const row = matrix[actual];
  const cell = row?.[predicted];
  if (!row || cell === undefined) throw new RangeError('A label is outside the confusion.');
  row[predicted] = cell + 1;
}

export function addConfusions(matrices: readonly Confusion[]): Confusion {
  const [first = []] = matrices;
  return first.map((row, actual) =>
    row.map((_, predicted) => sum(matrices.map((matrix) => matrix[actual]?.[predicted] ?? 0))),
  );
}

/** Mean F1 over the rows (true classes); a class nobody shows and nobody predicts counts as 0. */
export function macroF1(confusion: Confusion): number {
  const scores = confusion.map((row, label) => {
    const hits = row[label] ?? 0;
    const predicted = sum(confusion.map((other) => other[label] ?? 0));
    return ratio(2 * hits, sum(row) + predicted);
  });
  return ratio(sum(scores), scores.length);
}

/**
 * Everybody's confusion together, for what is shown. A row that somebody has nothing in is null: it
 * would be the result of the others, in the end of one person.
 */
export function pooledConfusion(people: readonly Confusion[]): (number[] | null)[] {
  return addConfusions(people).map((row, actual) =>
    people.every((confusion) => sum(confusion[actual] ?? []) > 0) ? row : null,
  );
}

/** Null when a row is not everybody's. */
export function pooledMacroF1(people: readonly Confusion[]): number | null {
  const rows = pooledConfusion(people).filter((row) => row !== null);
  return rows.length > 0 && rows.length === people[0]?.length ? macroF1(rows) : null;
}

export function takeMinutes(takes: readonly Take[]): number {
  return sum(takes.map((take) => take.durationMs)) / 60_000;
}

/** Idle takes where a press is a mistake: in `idle.use` people really pinch. */
function isPressFreeIdle(take: Take): boolean {
  return take.task === 'idle' && take.label !== 'idle.use';
}

function orderedFrames(take: Take): Take['frames'] {
  return [...take.frames].sort((left, right) => left.t - right.t);
}

/**
 * Replays the pose and idle takes frame by frame, as the app does: a lost hand resets the latch.
 * A hand without features counts as lost for the rules too, so that everybody is scored alike.
 * The first 500 ms of a pose take are replayed but not scored.
 */
export function poseMetrics(takes: readonly Take[], classifier: GestureClassifier): PoseMetrics {
  const size = POSE_LABELS.length;
  const mainHand = emptyConfusion(size, size);
  const otherHand = emptyConfusion(size, size);
  let falsePresses = 0;
  let frames = 0;
  let noHand = 0;
  for (const take of takes) {
    if (take.task !== 'pose' && !isPressFreeIdle(take)) continue;
    classifier.reset();
    let wasPressed = false;
    for (const { t, hand } of orderedFrames(take)) {
      let result: { pose: HandPose; pressed: boolean } = { pose: 'none', pressed: false };
      if (hand && handFeatures(hand.world, hand.handedness)) {
        result = classifier.hand(hand.world, hand.handedness);
      } else classifier.reset();
      if (take.task === 'idle') {
        if (result.pressed && !wasPressed) falsePresses++;
        wasPressed = result.pressed;
      } else if (t >= POSE_TRAINING_SKIP_MS) {
        count(
          take.hand === 'main' ? mainHand : otherHand,
          POSE_LABELS.indexOf(take.label as PoseLabel),
          POSE_LABELS.indexOf(result.pose),
        );
        frames++;
        if (!hand) noHand++;
      }
    }
  }
  const confusion = addConfusions([mainHand, otherHand]);
  const pinch = POSE_LABELS.indexOf('pinch');
  const pinchRow = confusion[pinch] ?? [];
  return {
    macroF1: macroF1(confusion),
    falsePerMinute: ratio(falsePresses, takeMinutes(takes.filter(isPressFreeIdle))),
    confusion,
    pinchRecall: ratio(pinchRow[pinch] ?? 0, sum(pinchRow)),
    noHandFraction: ratio(noHand, frames),
    mainHand,
    otherHand,
  };
}

export interface MotionEvent {
  t: number;
  label: ArmMotion;
}

/** The motion a take counts as: its only event within two seconds of the cue, else none. */
export function motionTakePrediction(take: Take, events: readonly MotionEvent[]): MotionLabel {
  const start = take.cueMs ?? 0;
  const end = Math.min(start + MOTION_PEAK_SEARCH_AFTER_CUE_MS, take.durationMs);
  const [first, second] = events.filter((event) => event.t >= start && event.t <= end);
  return first && !second ? first.label : 'none';
}

/** Motion takes are scored by event; every event in an idle or pose take is a false trigger. */
export function motionMetrics(
  takes: readonly Take[],
  classifier: GestureClassifier,
): PersonMetrics {
  const mainHand = emptyConfusion(MOTION_TASK_LABELS.length, MOTION_LABELS.length);
  const otherHand = emptyConfusion(MOTION_TASK_LABELS.length, MOTION_LABELS.length);
  let falseTriggers = 0;
  for (const take of takes) {
    classifier.reset();
    const events: MotionEvent[] = [];
    for (const { t, hand, pose } of orderedFrames(take)) {
      const label = classifier.motion(armSample(hand, pose, take.aspect), t);
      if (label) events.push({ t, label });
    }
    if (take.task === 'motion') {
      count(
        take.hand === 'main' ? mainHand : otherHand,
        MOTION_LABELS.indexOf(take.label as MotionLabel),
        MOTION_LABELS.indexOf(motionTakePrediction(take, events)),
      );
    } else {
      falseTriggers += events.length;
    }
  }
  const confusion = addConfusions([mainHand, otherHand]);
  return {
    macroF1: macroF1(confusion),
    falsePerMinute: ratio(
      falseTriggers,
      takeMinutes(takes.filter((take) => take.task !== 'motion')),
    ),
    confusion,
    mainHand,
    otherHand,
  };
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : (upper + (sorted[middle - 1] ?? 0)) / 2;
}
