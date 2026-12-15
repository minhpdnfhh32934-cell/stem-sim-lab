import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeFold, featuresHash, writeFold, type FoldInput, type FoldRow } from './folds';

function row(participant: string, y: number, width: number, start: number): FoldRow {
  return {
    participant,
    y,
    x: Float64Array.from({ length: width }, (_, index) => start + index / 10),
  };
}

const MOTION_WEIGHTS = [0.5, 1.5, 1, 1, 1, 1];

function foldInput(overrides: Partial<FoldInput> = {}): FoldInput {
  return {
    fold: 1,
    heldOutParticipant: 'P2',
    trainingParticipants: ['P1', 'P3'],
    dataHash: 'data-sha256',
    planCommit: 'plan-commit',
    pose: {
      rows: [row('P1', 3, 65, 0.25), row('P3', 1, 65, 90)],
      classWeights: [0.5, 1.5, 1, 1, 1],
    },
    motion17: { rows: [row('P1', 4, 17, 1.5), row('P3', 0, 17, 50)], classWeights: MOTION_WEIGHTS },
    motionSeq: {
      rows: [row('P1', 4, 88, -2), row('P3', 0, 88, 200)],
      classWeights: MOTION_WEIGHTS,
    },
    ...overrides,
  };
}

describe('gesture fold hand-off', () => {
  it('writes the little-endian arrays and hashes exactly the five binary files in order', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'simlab-fold-'));
    try {
      const fold = foldInput();
      const meta = await writeFold(dir, fold);
      const poseX = await readFile(join(dir, 'pose.x.f64'));
      const poseY = await readFile(join(dir, 'pose.y.i32'));
      const motionX = await readFile(join(dir, 'motion17.x.f64'));
      const sequenceX = await readFile(join(dir, 'motionSeq.x.f64'));
      const motionY = await readFile(join(dir, 'motion.y.i32'));
      const expected = createHash('sha256')
        .update(poseX)
        .update(poseY)
        .update(motionX)
        .update(sequenceX)
        .update(motionY)
        .digest('hex');
      const files = encodeFold(fold);

      const doubles = (file: Buffer) =>
        Array.from({ length: file.length / 8 }, (_, i) => file.readDoubleLE(i * 8));
      const values = ({ rows }: { rows: readonly FoldRow[] }) =>
        rows.flatMap((r) => Array.from(r.x));
      expect(doubles(poseX)).toEqual(values(fold.pose));
      expect(doubles(motionX)).toEqual(values(fold.motion17));
      expect(doubles(sequenceX)).toEqual(values(fold.motionSeq));
      expect([poseY.length, poseY.readInt32LE(0), poseY.readInt32LE(4)]).toEqual([8, 3, 1]);
      expect([motionY.length, motionY.readInt32LE(0), motionY.readInt32LE(4)]).toEqual([8, 4, 0]);
      expect(JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8'))).toEqual(meta);
      expect(meta.featuresHash).toBe(expected);
      expect(meta.featuresHash).toBe(featuresHash(files));
      expect(meta).toMatchObject({
        format: 'simlab-gesture-features',
        featureVersion: 1,
        fold: 1,
        dataHash: 'data-sha256',
        planCommit: 'plan-commit',
        pose: { n: 2, d: 65, classes: 5, classWeights: [0.5, 1.5, 1, 1, 1] },
        motion17: { n: 2, d: 17, classes: 6, classWeights: MOTION_WEIGHTS },
        motionSeq: { n: 2, steps: 11, d: 8, classes: 6, classWeights: MOTION_WEIGHTS },
      });
      expect(JSON.stringify(meta)).not.toContain('P1');
      expect((await readdir(dir)).sort()).toEqual([
        'meta.json',
        'motion.y.i32',
        'motion17.x.f64',
        'motionSeq.x.f64',
        'pose.x.f64',
        'pose.y.i32',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  const pose = (participant: string, y: number, width = 65, start = 0) => ({
    rows: [row(participant, y, width, start)],
    classWeights: [1, 1, 1, 1, 1],
  });
  const motion = (width: number, ...people: [string, number][]) => ({
    rows: people.map(([participant, y]) => row(participant, y, width, 0)),
    classWeights: MOTION_WEIGHTS,
  });
  const nobody = foldInput();
  delete nobody.heldOutParticipant;

  it.each<[string, FoldInput, string]>([
    ['a pose row of the held-out person', foldInput({ pose: pose('P2', 3) }), 'outside its'],
    [
      'motion rows of the held-out person',
      foldInput({ motion17: motion(17, ['P2', 4]), motionSeq: motion(88, ['P2', 4]) }),
      'outside its',
    ],
    [
      'the held-out person in the training list',
      foldInput({ trainingParticipants: ['P1', 'P2', 'P3'] }),
      'Held-out participant',
    ],
    ['a fold without a held-out person', nobody, 'names its held-out'],
    ['a mistyped held-out person', foldInput({ heldOutParticipant: 'p2' }), 'names its held-out'],
    ['a held-out person in "all"', foldInput({ fold: 'all' }), 'names its held-out'],
    ['no training person', foldInput({ trainingParticipants: [] }), 'at least one'],
    ['a sixth fold', foldInput({ fold: 5 as FoldInput['fold'] }), 'Fold id'],
    ['a value that is not a number', foldInput({ pose: pose('P1', 3, 65, Number.NaN) }), 'finite'],
    ['a class that does not exist', foldInput({ pose: pose('P1', 5) }), 'class index'],
    ['a row of another width', foldInput({ pose: pose('P1', 3, 64) }), 'feature width'],
    [
      'class weights whose mean is not one',
      foldInput({ pose: { ...pose('P1', 3), classWeights: [2, 2, 2, 2, 2] } }),
      'mean one',
    ],
    [
      'motion rows of another label',
      foldInput({ motionSeq: motion(88, ['P1', 3], ['P3', 0]) }),
      'share person and label',
    ],
    [
      'motion rows of another person',
      foldInput({
        motion17: motion(17, ['P1', 4], ['P3', 4]),
        motionSeq: motion(88, ['P3', 4], ['P1', 4]),
      }),
      'share person and label',
    ],
    ['fewer motion rows', foldInput({ motionSeq: motion(88, ['P1', 4]) }), 'otion'],
  ])('refuses %s before writing any file', async (_name, fold, message) => {
    const dir = await mkdtemp(join(tmpdir(), 'simlab-fold-refused-'));
    try {
      await expect(writeFold(dir, fold)).rejects.toThrow(message);
      expect(await readdir(dir)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
