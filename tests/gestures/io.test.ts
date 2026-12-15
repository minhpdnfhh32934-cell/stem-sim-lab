import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forgetParticipant } from '../../scripts/gestures/forget.mjs';
import {
  MEDIAPIPE_VERSION,
  POSE_LABELS,
  MOTION_LABELS,
} from '../../src/input/hand/gestureProtocol';
import {
  hashLines,
  type EvaluationResult,
  type GestureModelFile,
  type TrainingFoldData,
} from '../../src/input/hand/learn/evaluate';
import { gruProbs, mlpProbs } from '../../src/input/hand/classifier';
import type { FoldInput, FoldMeta } from '../../src/input/hand/learn/folds';
import type { TorchCandidate } from '../../src/input/hand/learn/torchFold';
import { anonymousSeed } from '../../src/input/hand/learn/report';
import {
  assertMainCheckout,
  checkPreparedFold,
  readEvaluationDecision,
  readPilotSessions,
  readRegisteredPlan,
  readSessions,
  readTorchExportFile,
  readTorchExportsForFold,
  writeEvaluationArtifacts,
  writeFoldToData,
  writeGestureModel,
} from './io';

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'simlab-gesture-io-'));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function sessionText(participant = 'P1'): string {
  const header = {
    kind: 'session',
    format: 'simlab-gestures',
    version: 1,
    protocol: 1,
    participant,
    session: 1,
    lighting: 'normal',
    mainHand: 'right',
    mediapipe: MEDIAPIPE_VERSION,
    poseLabels: POSE_LABELS,
    motionLabels: MOTION_LABELS,
    consent: true,
  };
  const take = {
    kind: 'take',
    n: 1,
    task: 'pose',
    label: 'open',
    hand: 'main',
    durationMs: 8000,
    cueMs: null,
    hz: 0,
    aspect: 1.333,
    latencyMs: 12,
    frames: [],
  };
  return `${JSON.stringify(header)}\n${JSON.stringify(take)}\n`;
}

function foldInput(): FoldInput {
  const participant = 'P1';
  return {
    fold: 'all',
    trainingParticipants: [participant],
    dataHash: 'synthetic-data-hash',
    planCommit: 'synthetic-plan-commit',
    pose: {
      classWeights: [1, 1, 1, 1, 1],
      rows: Array.from({ length: 8 }, (_, index) => ({
        participant,
        y: index % 5,
        x: new Float64Array(65).fill(index),
      })),
    },
    motion17: {
      classWeights: [1, 1, 1, 1, 1, 1],
      rows: Array.from({ length: 8 }, (_, index) => ({
        participant,
        y: index % 6,
        x: new Float64Array(17).fill(index),
      })),
    },
    motionSeq: {
      classWeights: [1, 1, 1, 1, 1, 1],
      rows: Array.from({ length: 8 }, (_, index) => ({
        participant,
        y: index % 6,
        x: new Float64Array(88).fill(index),
      })),
    },
  };
}

function trainingFold(input = foldInput()): TrainingFoldData {
  return {
    input,
    takes: [],
    poseSamples: [],
    motionSamples: [],
    poseStandardizer: { mean: new Array<number>(65).fill(0), std: new Array<number>(65).fill(1) },
    motionStandardizer: { mean: new Array<number>(17).fill(0), std: new Array<number>(17).fill(1) },
    sequenceStandardizer: { mean: new Array<number>(8).fill(0), std: new Array<number>(8).fill(1) },
    poseX: input.pose.rows.map((row) => new Float64Array(row.x)),
    motionX: [],
    sequenceX: input.motionSeq.rows.map((row) => new Float64Array(row.x)),
  };
}

function torchExport(
  meta: FoldMeta,
  candidate: TorchCandidate,
  seed: number,
  rows: readonly Float64Array[],
) {
  const goldenX = rows.slice(0, 8).map((row) => Array.from(row));
  const common = {
    format: 'simlab-gesture-torch' as const,
    version: 1 as const,
    fold: meta.fold,
    seed,
    featuresHash: meta.featuresHash,
    featureVersion: 1 as const,
    torch: 'synthetic',
    device: 'synthetic',
    epochs: candidate === 'pose-mlp' ? 400 : 300,
    trainLoss: 0,
  };
  if (candidate === 'pose-mlp') {
    const weights = {
      W1: Array.from({ length: 32 }, () => new Array<number>(65).fill(0)),
      b1: new Array<number>(32).fill(0),
      W2: Array.from({ length: 5 }, () => new Array<number>(32).fill(0)),
      b2: new Array<number>(5).fill(0),
    };
    const model = {
      trainer: 'torch' as const,
      mean: new Array<number>(65).fill(0),
      std: new Array<number>(65).fill(1),
      ...weights,
      pinchOn: 0.7,
      pinchOff: 0.3,
    };
    return {
      ...common,
      candidate,
      weights,
      golden: { x: goldenX, probs: goldenX.map((row) => Array.from(mlpProbs(row, model))) },
    };
  }
  const weights = {
    Wih: Array.from({ length: 48 }, () => new Array<number>(8).fill(0)),
    Whh: Array.from({ length: 48 }, () => new Array<number>(16).fill(0)),
    bih: new Array<number>(48).fill(0),
    bhh: new Array<number>(48).fill(0),
    Wo: Array.from({ length: 6 }, () => new Array<number>(16).fill(0)),
    bo: new Array<number>(6).fill(0),
  };
  const model = {
    kind: 'gru' as const,
    trainer: 'torch' as const,
    mean: new Array<number>(8).fill(0),
    std: new Array<number>(8).fill(1),
    hidden: 16 as const,
    ...weights,
    theta: 0.5,
    consecutive: 3,
    refractoryMs: 1000,
  };
  return {
    ...common,
    candidate,
    weights,
    golden: { x: goldenX, probs: goldenX.map((row) => Array.from(gruProbs(row, model))) },
  };
}

function result(lines: string[]): EvaluationResult {
  return {
    verdict: 'synthetic',
    dataHash: hashLines(lines),
    planFile: 'docs/gesture-eval/plan-v1.md',
    planCommit: 'a'.repeat(40),
    adopted: { pose: false, motion: false },
    winner: { pose: false, motion: false },
    mapping: { P1: 'A' },
    pose: [],
    motion: [],
    stability: [],
    handSideMacroF1: [],
    ruleChangeProposed: false,
    classifierMsPerFrame: 0,
    foldMeta: [],
    invalidSessionCount: 0,
  };
}

describe('gesture file I/O', () => {
  test('requires a real .git directory before choosing the data folder', async () => {
    await writeFile(join(folder, '.git'), 'gitdir: elsewhere');
    await expect(assertMainCheckout(folder)).rejects.toThrow('main checkout');
    await rm(join(folder, '.git'));
    await mkdir(join(folder, '.git'));
    expect(await assertMainCheckout(folder)).toBe(
      join(folder, 'scripts', 'data', 'gesture_training'),
    );
  });

  test('reads synthetic sessions and replaces path-bearing read failures', async () => {
    const dataFolder = join(folder, 'scripts', 'data', 'gesture_training');
    await mkdir(join(dataFolder, 'raw', 'P1'), { recursive: true });
    await writeFile(join(dataFolder, 'raw', 'P1', 'S1.jsonl'), sessionText());
    const loaded = await readSessions(dataFolder);
    expect(loaded.sessions).toHaveLength(1);
    expect(loaded.sessions[0]?.takes[0]?.label).toBe('open');
    expect(loaded.invalidSessionCount).toBe(1);
    const missing = join(folder, 'missing-data-folder');
    await expect(readSessions(missing)).rejects.toThrow('Unable to read gesture sessions.');
    await expect(readSessions(missing)).rejects.not.toThrow(missing);
  });

  test('reads pilot data from a parameterized temporary folder', async () => {
    const dataFolder = join(folder, 'pilot-data');
    await mkdir(join(dataFolder, 'pilot', 'P1'), { recursive: true });
    await writeFile(join(dataFolder, 'pilot', 'P1', 'S1.jsonl'), sessionText());
    expect((await readPilotSessions(dataFolder)).sessions).toHaveLength(1);
  });

  test('replaces a missing registered plan error with aggregate text', async () => {
    await expect(readRegisteredPlan(folder)).rejects.toThrow(
      'No registered gesture evaluation plan is available.',
    );
    await expect(readRegisteredPlan(folder)).rejects.not.toThrow(folder);
  });

  test('writes and verifies prepared fold files under the supplied data folder', async () => {
    const dataFolder = join(folder, 'gesture-data');
    const fold = trainingFold();
    await writeFoldToData(dataFolder, fold.input);
    const meta = await checkPreparedFold(dataFolder, fold);
    expect(meta.fold).toBe('all');
    await writeFile(
      join(dataFolder, 'derived', 'features', 'fold-all', 'meta.json'),
      JSON.stringify({ ...meta, featuresHash: 'stale' }),
    );
    await expect(checkPreparedFold(dataFolder, fold)).rejects.toThrow('hash is stale');
  });

  test('refuses missing torch exports without exposing the path', async () => {
    const dataFolder = join(folder, 'torch-data');
    const meta = await writeFoldToData(dataFolder, foldInput());
    const rows = [new Float64Array(65)];
    await expect(readTorchExportFile(dataFolder, meta, 'pose-mlp', 1, rows)).rejects.toThrow(
      'missing or invalid',
    );
    await expect(readTorchExportsForFold(dataFolder, meta, trainingFold())).rejects.toThrow(
      'missing or invalid',
    );
    await expect(readTorchExportFile(dataFolder, meta, 'pose-mlp', 1, rows)).rejects.not.toThrow(
      dataFolder,
    );
  });

  test('loads synthetic torch exports with their own standardised fold rows', async () => {
    const dataFolder = join(folder, 'torch-data');
    const fold = trainingFold();
    const meta = await writeFoldToData(dataFolder, fold.input);
    const exportFolder = join(dataFolder, 'derived', 'torch', 'fold-all');
    await mkdir(exportFolder, { recursive: true });
    for (const candidate of ['pose-mlp', 'motion-gru'] as const) {
      const rows = candidate === 'pose-mlp' ? fold.poseX : fold.sequenceX;
      for (const seed of [1, 2, 3]) {
        await writeFile(
          join(exportFolder, `${candidate}.seed${seed}.json`),
          JSON.stringify(torchExport(meta, candidate, seed, rows)),
        );
      }
    }
    const loaded = await readTorchExportsForFold(dataFolder, meta, fold);
    expect(loaded).toHaveLength(6);
    expect(loaded.map(({ candidate, seed }) => `${candidate}:${seed}`)).toEqual([
      'pose-mlp:1',
      'pose-mlp:2',
      'pose-mlp:3',
      'motion-gru:1',
      'motion-gru:2',
      'motion-gru:3',
    ]);
    await writeFile(
      join(exportFolder, 'pose-mlp.seed2.json'),
      JSON.stringify(torchExport(meta, 'pose-mlp', 3, fold.poseX)),
    );
    await expect(readTorchExportFile(dataFolder, meta, 'pose-mlp', 2, fold.poseX)).rejects.toThrow(
      'does not match its file name',
    );
    await writeFile(
      join(exportFolder, 'motion-gru.seed2.json'),
      JSON.stringify(torchExport(meta, 'pose-mlp', 2, fold.poseX)),
    );
    await expect(
      readTorchExportFile(dataFolder, meta, 'motion-gru', 2, fold.poseX),
    ).rejects.toThrow('does not match its file name');
  });

  test('writes aggregate-only report, eval JSON, and generated model into temporary folders', async () => {
    const lines = [sessionText()];
    const seed = anonymousSeed(lines);
    const evaluation = result(lines);
    evaluation.pose = [
      {
        name: 'pose.rules.tuned',
        people: {
          P1: {
            macroF1: 0.5,
            falsePerMinute: 0,
            pinchRecall: 0.5,
            confusion: [],
            minutes: 1,
            trueSupport: [],
          },
        },
      },
    ];
    await writeEvaluationArtifacts(join(folder, 'gesture-data'), folder, evaluation);
    const report = await readFile(join(folder, 'docs', 'GESTURE_EVAL.md'), 'utf8');
    const evalJson = await readFile(join(folder, 'gesture-data', 'derived', 'eval.json'), 'utf8');
    expect(report).toContain('| pose.rules.tuned | A |');
    expect(`${report}${evalJson}`).not.toMatch(/P[1-9]/);
    expect(`${report}${evalJson}`).not.toContain(String(seed));
    expect(`${report}${evalJson}`).not.toContain(seed.toString(16));
    await writeEvaluationArtifacts(join(folder, 'gesture-data'), folder, evaluation);
    expect(await readFile(join(folder, 'docs', 'gesture-eval', 'run-1.md'), 'utf8')).toBe(report);
    await writeFile(
      join(folder, 'gesture-data', 'derived', 'eval.json'),
      `${JSON.stringify({
        adopted: evaluation.adopted,
        winner: evaluation.winner,
        dataHash: evaluation.dataHash,
        planFile: evaluation.planFile,
        planCommit: evaluation.planCommit,
      })}\n`,
    );
    expect((await readEvaluationDecision(join(folder, 'gesture-data'))).dataHash).toBe(
      evaluation.dataHash,
    );
    const generatedModel = {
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
      adopted: evaluation.adopted,
      pose: null,
      motion: null,
      golden: { hands: [], windows: [] },
      dataHash: evaluation.dataHash,
      planFile: evaluation.planFile,
      planCommit: evaluation.planCommit,
      seed: 1,
    } satisfies GestureModelFile;
    await writeGestureModel(join(folder, 'scripts', 'data', 'gesture_training'), generatedModel);
    const modelText = await readFile(join(folder, 'data', 'gesture_model.json'), 'utf8');
    expect(modelText).toContain('simlab-gesture-model');
    expect(modelText).not.toMatch(/P[1-9]/);
    expect(modelText).not.toContain(String(seed));
    expect(modelText).not.toContain(seed.toString(16));
  });

  test('forgets only a requested synthetic participant and refuses linked paths', async () => {
    await mkdir(join(folder, '.git'));
    const base = join(folder, 'scripts', 'data', 'gesture_training');
    await mkdir(join(base, 'raw', 'P1'), { recursive: true });
    await mkdir(join(base, 'raw', 'P2'), { recursive: true });
    await mkdir(join(base, 'derived'), { recursive: true });
    await mkdir(join(base, 'pilot'), { recursive: true });
    await writeFile(join(base, 'raw', 'P1', 'S1.jsonl'), sessionText());
    await writeFile(join(base, 'raw', 'P2', 'S1.jsonl'), sessionText('P2'));
    await writeFile(join(base, 'pilot', 'note.txt'), 'synthetic');
    await writeFile(join(base, 'derived', 'note.txt'), 'synthetic');
    await forgetParticipant(folder, 'P1');
    await expect(readFile(join(base, 'raw', 'P1', 'S1.jsonl'))).rejects.toThrow();
    expect(await readFile(join(base, 'raw', 'P2', 'S1.jsonl'), 'utf8')).toContain('P2');
    expect(await readFile(join(base, 'pilot', 'note.txt'), 'utf8')).toBe('synthetic');
    await expect(readFile(join(base, 'derived', 'note.txt'))).rejects.toThrow();
    await expect(forgetParticipant(folder, 'P10')).rejects.toThrow('exactly one participant code');
  });

  test('refuses to delete through a symlink or junction', async () => {
    await mkdir(join(folder, '.git'));
    const base = join(folder, 'scripts', 'data', 'gesture_training');
    const outside = join(folder, 'synthetic-outside');
    await mkdir(join(base, 'raw'), { recursive: true });
    await mkdir(outside);
    await writeFile(join(outside, 'S1.jsonl'), sessionText());
    await symlink(outside, join(base, 'raw', 'P1'), 'junction');
    await expect(forgetParticipant(folder, 'P1')).rejects.toThrow('path component');
    expect(await readFile(join(outside, 'S1.jsonl'), 'utf8')).toContain('P1');
  });
});
