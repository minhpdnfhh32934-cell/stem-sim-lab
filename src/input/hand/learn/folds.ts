import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  FEATURE_VERSION,
  HAND_FEATURES_LENGTH,
  MOTION_FEATURES_LENGTH,
  MOTION_GRID_POINTS,
  MOTION_SEQUENCE_LENGTH,
  MOTION_STEP_INPUTS,
} from '../features';
import { MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';

export const FOLD_BINARY_FILE_ORDER = [
  'pose.x.f64',
  'pose.y.i32',
  'motion17.x.f64',
  'motionSeq.x.f64',
  'motion.y.i32',
] as const;

export type FoldBinaryFile = (typeof FOLD_BINARY_FILE_ORDER)[number];
export type FoldId = number | 'all';

export interface FoldRow {
  participant: string;
  y: number;
  x: ArrayLike<number>;
}

export interface FoldRows {
  rows: readonly FoldRow[];
  classWeights: readonly number[];
}

export interface FoldInput {
  fold: FoldId;
  heldOutParticipant?: string;
  trainingParticipants: readonly string[];
  dataHash: string;
  planCommit: string;
  pose: FoldRows;
  motion17: FoldRows;
  motionSeq: FoldRows;
}

export interface FoldMeta {
  format: 'simlab-gesture-features';
  featureVersion: 1;
  fold: FoldId;
  featuresHash: string;
  dataHash: string;
  planCommit: string;
  pose: { n: number; d: 65; classes: 5; classWeights: number[] };
  motion17: { n: number; d: 17; classes: 6; classWeights: number[] };
  motionSeq: { n: number; steps: 11; d: 8; classes: 6; classWeights: number[] };
}

export type FoldBinaryFiles = Record<FoldBinaryFile, Uint8Array>;

function assertParticipants(fold: FoldInput): Set<string> {
  if (fold.fold !== 'all' && (!Number.isInteger(fold.fold) || fold.fold < 0 || fold.fold > 4)) {
    throw new RangeError('Fold id must be 0 through 4 or all.');
  }
  const allowed = new Set<string>();
  for (const participant of fold.trainingParticipants) {
    if (!/^P[1-9]$/.test(participant) || allowed.has(participant)) {
      throw new RangeError('Training participants must be unique participant codes.');
    }
    allowed.add(participant);
  }
  if (fold.heldOutParticipant && allowed.has(fold.heldOutParticipant)) {
    throw new RangeError('Held-out participant cannot be included in training people.');
  }
  if (
    fold.fold === 'all' ? fold.heldOutParticipant : !/^P[1-9]$/.test(fold.heldOutParticipant ?? '')
  ) {
    throw new RangeError('A numbered fold, and only that, names its held-out participant.');
  }
  if (allowed.size === 0) throw new RangeError('A fold needs at least one training participant.');
  if (!fold.dataHash || !fold.planCommit) {
    throw new RangeError('Fold metadata needs the data hash and plan commit.');
  }
  return allowed;
}

function assertRows(
  data: FoldRows,
  participants: ReadonlySet<string>,
  width: number,
  classes: number,
  name: string,
): void {
  if (data.classWeights.length !== classes) {
    throw new RangeError(`${name} class weight count does not match its classes.`);
  }
  if (data.classWeights.some((weight) => !Number.isFinite(weight) || weight <= 0)) {
    throw new RangeError(`${name} class weights must be finite and positive.`);
  }
  const weightMean = data.classWeights.reduce((sum, value) => sum + value, 0) / classes;
  if (Math.abs(weightMean - 1) > 1e-9) {
    throw new RangeError(`${name} class weights must have mean one.`);
  }
  for (const row of data.rows) {
    if (!participants.has(row.participant)) {
      throw new RangeError(`${name} contains a row outside its training participants.`);
    }
    if (row.x.length !== width) throw new RangeError(`${name} row has the wrong feature width.`);
    if (!Number.isInteger(row.y) || row.y < 0 || row.y >= classes) {
      throw new RangeError(`${name} row has an invalid class index.`);
    }
    for (let index = 0; index < width; index++) {
      const value = row.x[index];
      if (value === undefined || !Number.isFinite(value)) {
        throw new RangeError(`${name} row values must be finite.`);
      }
    }
  }
}

function numberFile(rows: readonly FoldRow[], width: number): Uint8Array {
  const bytes = Buffer.alloc(rows.length * width * 8);
  let offset = 0;
  for (const row of rows) {
    for (let column = 0; column < width; column++) {
      const value = row.x[column];
      if (value === undefined) throw new RangeError('Binary row is incomplete.');
      bytes.writeDoubleLE(value, offset);
      offset += 8;
    }
  }
  return bytes;
}

function labelFile(rows: readonly FoldRow[]): Uint8Array {
  const bytes = Buffer.alloc(rows.length * 4);
  rows.forEach((row, index) => bytes.writeInt32LE(row.y, index * 4));
  return bytes;
}

export function featuresHash(files: FoldBinaryFiles): string {
  const hash = createHash('sha256');
  for (const filename of FOLD_BINARY_FILE_ORDER) hash.update(files[filename]);
  return hash.digest('hex');
}

export function encodeFold(fold: FoldInput): FoldBinaryFiles {
  const participants = assertParticipants(fold);
  assertRows(fold.pose, participants, HAND_FEATURES_LENGTH, POSE_LABELS.length, 'pose');
  assertRows(fold.motion17, participants, MOTION_FEATURES_LENGTH, MOTION_LABELS.length, 'motion17');
  assertRows(
    fold.motionSeq,
    participants,
    MOTION_SEQUENCE_LENGTH,
    MOTION_LABELS.length,
    'motionSeq',
  );
  return {
    'pose.x.f64': numberFile(fold.pose.rows, HAND_FEATURES_LENGTH),
    'pose.y.i32': labelFile(fold.pose.rows),
    'motion17.x.f64': numberFile(fold.motion17.rows, MOTION_FEATURES_LENGTH),
    'motionSeq.x.f64': numberFile(fold.motionSeq.rows, MOTION_SEQUENCE_LENGTH),
    'motion.y.i32': labelFile(fold.motion17.rows),
  };
}

/** The files of a fold and the metadata that describes them, as `writeFold` writes them. */
export function describeFold(fold: FoldInput): { files: FoldBinaryFiles; meta: FoldMeta } {
  if (
    fold.motion17.classWeights.length !== fold.motionSeq.classWeights.length ||
    fold.motion17.classWeights.some(
      (weight, index) => weight !== fold.motionSeq.classWeights[index],
    )
  ) {
    throw new RangeError('Motion 17 and sequence class weights must match.');
  }
  if (fold.motion17.rows.length !== fold.motionSeq.rows.length) {
    throw new RangeError('Motion 17 and sequence rows must be paired.');
  }
  for (let index = 0; index < fold.motion17.rows.length; index++) {
    const vector = fold.motion17.rows[index];
    const sequence = fold.motionSeq.rows[index];
    if (
      !vector ||
      !sequence ||
      vector.participant !== sequence.participant ||
      vector.y !== sequence.y
    ) {
      throw new RangeError('Motion feature and sequence rows must share person and label order.');
    }
  }
  const files = encodeFold(fold);
  const meta: FoldMeta = {
    format: 'simlab-gesture-features',
    featureVersion: FEATURE_VERSION,
    fold: fold.fold,
    featuresHash: featuresHash(files),
    dataHash: fold.dataHash,
    planCommit: fold.planCommit,
    pose: {
      n: fold.pose.rows.length,
      d: HAND_FEATURES_LENGTH,
      classes: POSE_LABELS.length,
      classWeights: [...fold.pose.classWeights],
    },
    motion17: {
      n: fold.motion17.rows.length,
      d: MOTION_FEATURES_LENGTH,
      classes: MOTION_LABELS.length,
      classWeights: [...fold.motion17.classWeights],
    },
    motionSeq: {
      n: fold.motionSeq.rows.length,
      steps: MOTION_GRID_POINTS,
      d: MOTION_STEP_INPUTS,
      classes: MOTION_LABELS.length,
      classWeights: [...fold.motionSeq.classWeights],
    },
  };
  return { files, meta };
}

export async function writeFold(dir: string, fold: FoldInput): Promise<FoldMeta> {
  const { files, meta } = describeFold(fold);
  await mkdir(dir, { recursive: true });
  await Promise.all(
    FOLD_BINARY_FILE_ORDER.map((filename) => writeFile(join(dir, filename), files[filename])),
  );
  await writeFile(join(dir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  return meta;
}
