import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { link, mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { forgetParticipant } from '../../scripts/gestures/forget.mjs';
import { withGestureLock } from '../../scripts/gestures/lock.mjs';
import {
  MEDIAPIPE_VERSION,
  POSE_LABELS,
  MOTION_LABELS,
} from '../../src/input/hand/gestureProtocol';
import type { TrainingFold } from '../../src/input/hand/learn/candidates';
import type { EvaluationResult } from '../../src/input/hand/learn/evaluate';
import { PLAN, torchExport } from '../../src/input/hand/learn/testData';
import type { FoldInput } from '../../src/input/hand/learn/folds';
import {
  assertMainCheckout,
  assertNoLinks,
  checkPreparedFold,
  readEvaluationDecision,
  readRegisteredPlan,
  readSessions,
  readTorchExportFile,
  readTorchExportsForFold,
  writeEvaluationReport,
  writeFoldToData,
} from './io';

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'simlab-gesture-io-'));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function sessionText(participant = 'P1', session = 1): string {
  const header = {
    kind: 'session',
    format: 'simlab-gestures',
    version: 1,
    protocol: 1,
    participant,
    session,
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

function trainingFold(input = foldInput()): TrainingFold {
  return {
    input,
    takes: [],
    poseY: [],
    motionY: [],
    poseStandardizer: { mean: new Array<number>(65).fill(0), std: new Array<number>(65).fill(1) },
    motionStandardizer: { mean: new Array<number>(17).fill(0), std: new Array<number>(17).fill(1) },
    sequenceStandardizer: { mean: new Array<number>(8).fill(0), std: new Array<number>(8).fill(1) },
    poseX: input.pose.rows.map((row) => new Float64Array(row.x)),
    motionX: [],
    sequenceX: input.motionSeq.rows.map((row) => new Float64Array(row.x)),
  };
}

const evaluation: EvaluationResult = {
  verdict: 'synthetic',
  dataHash: 'd'.repeat(64),
  planFile: 'docs/gesture-eval/plan-v1.md',
  planCommit: 'a'.repeat(40),
  adopted: { pose: false, motion: 'rule' },
  winner: { pose: false, motion: 'motion.rule' },
  ruleChangeProposed: false,
  pose: [],
  motion: [
    {
      name: 'motion.rule',
      people: {
        0: { macroF1: 0.8, falsePerMinute: 0.5, confusion: [], mainHand: [], otherHand: [] },
      },
    },
  ],
  stability: [],
  handSideMacroF1: [],
  classifierMsPerFrame: { pose: 0, motion: 0 },
  latencyMedianMs: 0,
};
const RUN = { invalidSessions: 0, runtimeSeconds: 1 };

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

  test.each([
    ['a linked prepared folder', 'scripts/data/gesture_training/derived', 'junction'],
    ['a linked participant', 'scripts/data/gesture_training/raw/P1', 'junction'],
    ['a linked archive', 'docs/gesture-eval', 'junction'],
    ['a report that is a second name of another file', 'docs/GESTURE_EVAL.md', 'file'],
    ['a model that is a second name of another file', 'data/gesture_model.json', 'file'],
  ])('refuses %s', async (_, path, kind) => {
    const outside = join(folder, 'outside');
    await mkdir(outside);
    await writeFile(join(outside, 'note.txt'), 'synthetic');
    const target = join(folder, ...path.split('/'));
    await mkdir(join(target, '..'), { recursive: true });
    await expect(assertNoLinks(folder)).resolves.toBeUndefined();
    if (kind === 'file') await link(join(outside, 'note.txt'), target);
    else await symlink(outside, target, 'junction');
    await expect(assertNoLinks(folder)).rejects.toThrow('is a link');
  });

  test('one gesture command at a time, and the lock goes when it ends or fails', async () => {
    const lock = join(folder, 'running.lock');
    const nested = () => withGestureLock(folder, () => Promise.resolve('done'));
    await withGestureLock(folder, async () => {
      await expect(nested()).rejects.toThrow('Another gesture command is running');
    });
    expect(await nested()).toBe('done');
    await expect(
      withGestureLock(folder, () => Promise.reject(new Error('failed'))),
    ).rejects.toThrow('failed');
    expect(await readdir(folder)).toEqual([]);
    // Left by a command that was killed: refused until a person deletes it.
    await writeFile(lock, '');
    await expect(nested()).rejects.toThrow('delete scripts/data/gesture_training/running.lock');
    expect(await readdir(folder)).toEqual(['running.lock']);
  });

  test('nobody is forgotten while another command still holds their recordings', async () => {
    const base = join(folder, 'scripts', 'data', 'gesture_training');
    await mkdir(join(folder, '.git'));
    await mkdir(join(base, 'raw', 'P1'), { recursive: true });
    await writeFile(join(base, 'raw', 'P1', 'S1.jsonl'), sessionText());
    await withGestureLock(base, async () => {
      await expect(forgetParticipant(folder, 'P1')).rejects.toThrow('is running');
    });
    expect(await readdir(join(base, 'raw', 'P1'))).toEqual(['S1.jsonl']);
  });

  test('reads synthetic sessions and replaces path-bearing read failures', async () => {
    const dataFolder = join(folder, 'scripts', 'data', 'gesture_training');
    await mkdir(join(dataFolder, 'raw', 'P1'), { recursive: true });
    await writeFile(join(dataFolder, 'raw', 'P1', 'S1.jsonl'), sessionText());
    const loaded = await readSessions(dataFolder, 'raw');
    expect(loaded.sessions).toHaveLength(1);
    expect(loaded.sessions[0]?.takes[0]?.label).toBe('open');
    expect(loaded.invalidSessionCount).toBe(1);
    // An unfinished session is not used, so it must not change the data hash either.
    expect(loaded.rawLines).toEqual([]);
    expect(loaded.largestLineBytes).toBeGreaterThan(100);
    const missing = join(folder, 'missing-data-folder');
    await expect(readSessions(missing, 'raw')).rejects.toThrow('Unable to read gesture sessions.');
    await expect(readSessions(missing, 'raw')).rejects.not.toThrow(missing);
  });

  test.each([
    ['a copied folder', 'P3 - Copy', 'S1.jsonl', 'no header'],
    ['the file of another person', 'P4', 'S1.jsonl', sessionText('P3')],
    ['the file of another session', 'P3', 'S2.jsonl', sessionText('P3', 1)],
  ])('refuses %s without naming it', async (_, name, file, text) => {
    const dataFolder = join(folder, 'data');
    await mkdir(join(dataFolder, 'raw', name), { recursive: true });
    await writeFile(join(dataFolder, 'raw', name, file), text);
    const refusal = await readSessions(dataFolder, 'raw').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(RangeError);
    expect(String(refusal)).toMatch(/not named after|does not match/);
    expect(String(refusal)).not.toMatch(/P[1-9]/);
  });

  test('reads pilot data from a parameterized temporary folder', async () => {
    const dataFolder = join(folder, 'pilot-data');
    await mkdir(join(dataFolder, 'pilot', 'P1'), { recursive: true });
    await writeFile(join(dataFolder, 'pilot', 'P1', 'S1.jsonl'), sessionText());
    // A second trial is not in the consent form: it is never read.
    await writeFile(join(dataFolder, 'pilot', 'P1', 'S2.jsonl'), sessionText());
    expect((await readSessions(dataFolder, 'pilot')).sessions).toHaveLength(1);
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
    await expect(checkPreparedFold(dataFolder, fold)).rejects.toThrow('are stale');
    // The hash covers the binary files only: PyTorch also reads the class weights and sizes.
    const pose = { ...meta.pose, classWeights: [9, 1, 1, 1, 1] };
    for (const changed of [{ pose }, { motion17: { ...meta.motion17, n: 1 } }]) {
      await writeFile(
        join(dataFolder, 'derived', 'features', 'fold-all', 'meta.json'),
        JSON.stringify({ ...meta, ...changed }),
      );
      await expect(checkPreparedFold(dataFolder, fold)).rejects.toThrow('are stale');
    }
    await writeFoldToData(dataFolder, fold.input);
    for (const other of [{ dataHash: 'other data' }, { planCommit: 'other plan' }]) {
      const changed = { ...fold, input: { ...fold.input, ...other } };
      await expect(checkPreparedFold(dataFolder, changed)).rejects.toThrow('are stale');
    }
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

  test('keeps the last report, and the export reads back the decision', async () => {
    const report = () => readFile(join(folder, 'docs', 'GESTURE_EVAL.md'), 'utf8');
    const archived = (run: number) =>
      readFile(join(folder, 'docs', 'gesture-eval', `run-${run}.md`), 'utf8');
    await writeEvaluationReport(folder, evaluation, RUN);
    const first = await report();
    await expect(archived(1)).rejects.toThrow();
    const second = { ...evaluation, verdict: 'second' };
    await writeEvaluationReport(folder, second, RUN);
    await writeEvaluationReport(folder, evaluation, RUN);
    expect(await archived(1)).toBe(first);
    expect(await archived(2)).toContain('Verdict: second.');
    expect(await report()).toBe(first);
    expect(await readEvaluationDecision(folder)).toEqual({
      adopted: evaluation.adopted,
      winner: evaluation.winner,
      dataHash: evaluation.dataHash,
      planFile: evaluation.planFile,
      planCommit: evaluation.planCommit,
    });
  });

  test('refuses an evaluation decision that is missing or damaged', async () => {
    await expect(readEvaluationDecision(folder)).rejects.toThrow('missing or invalid');
    await mkdir(join(folder, 'docs'));
    const write = (changes: object) =>
      writeFile(
        join(folder, 'docs', 'GESTURE_EVAL.md'),
        `## Result\n\n- Pose: none\n- Motion: motion.rule\n\`\`\`json\n${JSON.stringify({ ...evaluation, ...changes })}\n\`\`\`\n`,
      );
    await write({ adopted: { pose: 'yes', motion: false } });
    await expect(readEvaluationDecision(folder)).rejects.toThrow('invalid adoption');
    await write({ dataHash: undefined });
    await expect(readEvaluationDecision(folder)).rejects.toThrow('missing required fields');
  });

  test('takes the newest registered plan, committed exactly once and unchanged', async () => {
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
        { cwd: folder, encoding: 'utf8' },
      ).trim();
    const plans = join(folder, 'docs', 'gesture-eval');
    const write = (version: number, note = '') =>
      writeFile(
        join(plans, `plan-v${version}.md`),
        `${note}\n\`\`\`json\n${JSON.stringify({ ...PLAN, planVersion: version })}\n\`\`\`\n`,
      );
    git('init', '--quiet');
    git('commit', '--quiet', '--no-gpg-sign', '--allow-empty', '-m', 'start');
    await mkdir(plans, { recursive: true });
    await write(2);
    await write(10);
    await expect(readRegisteredPlan(folder)).rejects.toThrow('not committed exactly once');
    git('add', '.');
    git('commit', '--quiet', '--no-gpg-sign', '-m', 'plans');
    const commit = git('rev-parse', 'HEAD');
    expect(await readRegisteredPlan(folder)).toEqual({
      file: 'docs/gesture-eval/plan-v10.md',
      plan: { ...PLAN, planVersion: 10 },
      commit,
    });
    // Without v10, the older bar must not come back.
    await rm(join(plans, 'plan-v10.md'));
    await expect(readRegisteredPlan(folder)).rejects.toThrow('not committed exactly once');
    await write(10, 'moved bar');
    await expect(readRegisteredPlan(folder)).rejects.toThrow('not committed exactly once');
    git('commit', '--quiet', '--no-gpg-sign', '-am', 'moved');
    await expect(readRegisteredPlan(folder)).rejects.toThrow('not committed exactly once');
    await writeFile(join(plans, 'plan-v11.md'), 'no block');
    await expect(readRegisteredPlan(folder)).rejects.toThrow('plan is invalid');
  }, 30_000);

  test('forgets only a requested synthetic participant and refuses linked paths', async () => {
    await mkdir(join(folder, '.git'));
    const base = join(folder, 'scripts', 'data', 'gesture_training');
    await mkdir(join(base, 'raw', 'P1'), { recursive: true });
    await mkdir(join(base, 'raw', 'P2'), { recursive: true });
    await mkdir(join(base, 'derived'), { recursive: true });
    await mkdir(join(base, 'pilot', 'P1'), { recursive: true });
    await mkdir(join(base, 'pilot', 'P2'), { recursive: true });
    await writeFile(join(base, 'raw', 'P1', 'S1.jsonl'), sessionText());
    await writeFile(join(base, 'raw', 'P2', 'S1.jsonl'), sessionText('P2'));
    for (const code of ['P1', 'P2']) {
      await writeFile(join(base, 'pilot', code, 'S1.jsonl'), sessionText(code));
    }
    await writeFile(join(base, 'derived', 'note.txt'), 'synthetic');
    expect(await forgetParticipant(folder, 'P1')).toBe(true);
    await expect(readFile(join(base, 'raw', 'P1', 'S1.jsonl'))).rejects.toThrow();
    expect(await readFile(join(base, 'raw', 'P2', 'S1.jsonl'), 'utf8')).toContain('P2');
    expect(await readdir(join(base, 'pilot'))).toEqual(['P2']);
    await expect(readFile(join(base, 'derived', 'note.txt'))).rejects.toThrow();
    // Nothing under that code: the caller must be able to say so (a mistyped code).
    expect(await forgetParticipant(folder, 'P1')).toBe(false);
    await mkdir(join(base, 'raw', 'P1'));
    expect(await forgetParticipant(folder, 'P1')).toBe(false);
    // After the trial's checks: every trial goes, the recordings and the derived files stay.
    await mkdir(join(base, 'derived'));
    expect(await forgetParticipant(folder, 'pilot')).toBe(true);
    expect(await forgetParticipant(folder, 'pilot')).toBe(false);
    expect((await readdir(base)).sort()).toEqual(['derived', 'raw']);
    expect(await readdir(join(base, 'raw'))).toContain('P2');
    for (const wrong of ['P10', 'P0', '..', '', 'raw', 'derived']) {
      await expect(forgetParticipant(folder, wrong)).rejects.toThrow(
        'exactly one participant code',
      );
    }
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

  test('refuses to delete in a linked worktree or through a linked derived folder', async () => {
    const base = join(folder, 'scripts', 'data', 'gesture_training');
    const outside = join(folder, 'synthetic-outside');
    await mkdir(join(base, 'raw', 'P1'), { recursive: true });
    await mkdir(outside);
    await writeFile(join(outside, 'note.txt'), 'synthetic');
    await writeFile(join(folder, '.git'), 'gitdir: elsewhere');
    await expect(forgetParticipant(folder, 'P1')).rejects.toThrow('main checkout');
    await rm(join(folder, '.git'));
    await mkdir(join(folder, '.git'));
    await symlink(outside, join(base, 'derived'), 'junction');
    await expect(forgetParticipant(folder, 'P1')).rejects.toThrow('path component');
    expect(await readdir(join(base, 'raw'))).toEqual(['P1']);
    expect(await readFile(join(outside, 'note.txt'), 'utf8')).toBe('synthetic');
  });
});
