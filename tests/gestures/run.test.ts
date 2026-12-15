import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parseGestureModel } from '../../src/input/hand/classifier';
import {
  IDLE_LABELS,
  MEDIAPIPE_VERSION,
  MOTION_LABELS,
  MOTION_TASK_LABELS,
  POSE_LABELS,
  PROTOCOL_1,
} from '../../src/input/hand/gestureProtocol';
import type { DatasetFrame } from '../../src/input/hand/learn/dataset';
import type { FoldMeta } from '../../src/input/hand/learn/folds';
import { motionFrames, personTakes, PLAN, torchExport } from '../../src/input/hand/learn/testData';
import { makeOpenHand, makePoseFrame } from '../../src/input/hand/testing';
import { POSE, type Point3 } from '../../src/input/hand/types';
import { readSessions } from './io';
import {
  aggregatesOnly,
  runGestureEval,
  runGestureExport,
  runGesturePilot,
  runGesturePrepare,
} from './run';

const PEOPLE = ['P2', 'P3', 'P5', 'P7', 'P9'];
const ASPECT = 1.333;

/** A frame as the recorder page writes it. */
function frameLine({ t, hand, pose }: DatasetFrame) {
  const numbers = (points: readonly (Point3 | undefined)[]) =>
    points.flatMap((point) => [point?.x ?? 0, point?.y ?? 0, point?.z ?? 0]);
  const arm = pose?.image.slice(POSE.LEFT_SHOULDER, POSE.RIGHT_WRIST + 1);
  return {
    t,
    h: hand && { s: hand.handedness[0], w: numbers(hand.world), i: numbers(hand.image) },
    a: arm ? { p: numbers(arm), v: arm.map((point) => point.visibility ?? 1) } : null,
  };
}

type Task = 'pose' | 'motion' | 'idle';
function takeLine(
  n: number,
  task: Task,
  label: string,
  hand: 'main' | 'other',
  latencyMs: number,
  frames: readonly DatasetFrame[],
  aspect = ASPECT,
): string {
  const { durationMs } = PROTOCOL_1[task];
  return JSON.stringify({
    kind: 'take',
    n,
    task,
    label,
    hand,
    durationMs,
    cueMs: task === 'motion' ? PROTOCOL_1.motion.cueMs : null,
    hz: Math.round((frames.length * 1000) / durationMs),
    aspect,
    latencyMs,
    frames: frames.map(frameLine),
  });
}

const headerLine = (participant: string, session: number) =>
  JSON.stringify({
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
  });

/** A complete protocol session; only the first take of each label has frames, to stay quick. */
function sessionLines(participant: string, session: number): string {
  const recorded = personTakes(participant, PEOPLE.indexOf(participant) % 4);
  const lines = [headerLine(participant, session)];
  const latencyMs = 10 + PEOPLE.indexOf(participant);
  const add = (task: Task, label: string, hand: 'main' | 'other', count: number) => {
    for (let repetition = 0; repetition < count; repetition++) {
      const take = recorded.find(
        (entry) => entry.session === session && entry.task === task && entry.label === label,
      );
      const frames = repetition === 0 && hand === 'main' ? (take?.frames ?? []) : [];
      lines.push(takeLine(lines.length, task, label, hand, latencyMs, frames));
    }
  };
  for (const label of POSE_LABELS) {
    add('pose', label, 'main', PROTOCOL_1.pose.mainHandRepetitions);
    add('pose', label, 'other', PROTOCOL_1.pose.otherHandRepetitions);
  }
  for (const label of MOTION_TASK_LABELS) {
    add('motion', label, 'main', PROTOCOL_1.motion.mainHandRepetitions);
    add('motion', label, 'other', PROTOCOL_1.motion.otherHandRepetitions);
  }
  for (const label of IDLE_LABELS) add('idle', label, 'main', PROTOCOL_1.idle.repetitions);
  return `${lines.join('\n')}\n`;
}

const folders: string[] = [];
async function makeFolder(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'simlab-gesture-run-'));
  folders.push(folder);
  return folder;
}
afterAll(() => Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true }))));

const dataOf = (root: string) => join(root, 'scripts', 'data', 'gesture_training');

/** What `torch_train.py` does: reads the rows back from the prepared files, writes the exports. */
async function writeTorchExports(root: string): Promise<void> {
  for (const fold of [0, 1, 2, 3, 4, 'all']) {
    const features = join(dataOf(root), 'derived', 'features', `fold-${fold}`);
    const meta = JSON.parse(await readFile(join(features, 'meta.json'), 'utf8')) as FoldMeta;
    const target = join(dataOf(root), 'derived', 'torch', `fold-${fold}`);
    await mkdir(target, { recursive: true });
    for (const [candidate, file, width] of [
      ['pose-mlp', 'pose.x.f64', 65],
      ['motion-gru', 'motionSeq.x.f64', 88],
    ] as const) {
      const bytes = await readFile(join(features, file));
      const rows = Array.from({ length: 8 }, (_, row) =>
        Array.from({ length: width }, (__, column) =>
          bytes.readDoubleLE((row * width + column) * 8),
        ),
      );
      for (const seed of [1, 2, 3]) {
        await writeFile(
          join(target, `${candidate}.seed${seed}.json`),
          JSON.stringify(torchExport(meta, candidate, seed, rows)),
        );
      }
    }
  }
}

describe('gesture runners on a synthetic checkout', () => {
  let root: string;
  let prepared: Awaited<ReturnType<typeof runGesturePrepare>>;
  let evaluated: Awaited<ReturnType<typeof runGestureEval>>;

  beforeAll(async () => {
    root = await makeFolder();
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
        { cwd: root },
      );
    git('init', '--quiet');
    await mkdir(join(root, 'docs', 'gesture-eval'), { recursive: true });
    await writeFile(
      join(root, 'docs', 'gesture-eval', 'plan-v1.md'),
      `\`\`\`json\n${JSON.stringify(PLAN)}\n\`\`\`\n`,
    );
    git('add', '.');
    git('commit', '--quiet', '--no-gpg-sign', '-m', 'plan');
    for (const person of PEOPLE) {
      await mkdir(join(dataOf(root), 'raw', person), { recursive: true });
      for (const session of [1, 2]) {
        await writeFile(
          join(dataOf(root), 'raw', person, `S${session}.jsonl`),
          sessionLines(person, session),
        );
      }
    }
    // A session that stopped early: counted and left out.
    await writeFile(join(dataOf(root), 'raw', 'P2', 'S3.jsonl'), `${headerLine('P2', 3)}\n`);
    prepared = await runGesturePrepare(root);
    await expect(runGestureEval(root)).rejects.toThrow('PyTorch gesture export is missing');
    await writeTorchExports(root);
    evaluated = await runGestureEval(root);
  }, 300_000);

  test('prepare writes six folds; the evaluation scores five people', async () => {
    expect(prepared).toEqual({ foldsWritten: 6, invalidSessions: 1, invalidLines: 0 });
    expect(evaluated).toMatchObject({
      planFile: 'docs/gesture-eval/plan-v1.md',
      seeds: [1, 2, 3],
      invalidSessions: 1,
      torchVersions: ['2.14.1+cu130'],
      devices: ['NVIDIA synthetic'],
    });
    expect(Object.keys(evaluated.latencyMedianMs)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(Object.values(evaluated.latencyMedianMs).sort()).toEqual([10, 11, 12, 13, 14]);
    expect(evaluated.stabilityMacroF1).toHaveLength(8);
    const report = await readFile(join(root, 'docs', 'GESTURE_EVAL.md'), 'utf8');
    expect(report).toContain(`Verdict: ${evaluated.verdict}.`);
    expect(report).toContain('- Invalid sessions left out: 1');
    expect(report).toContain('| pose.mlp.ts | E |');
  });

  test('no participant code and no seed of the letters is printed or written', async () => {
    const metas = [0, 1, 2, 3, 4, 'all'].map((fold) =>
      readFile(join(dataOf(root), 'derived', 'features', `fold-${fold}`, 'meta.json'), 'utf8'),
    );
    const texts = [
      JSON.stringify([prepared, evaluated]),
      await readFile(join(root, 'docs', 'GESTURE_EVAL.md'), 'utf8'),
      ...(await Promise.all(metas)),
    ];
    const { rawLines } = await readSessions(dataOf(root), 'raw');
    const seed = createHash('sha256')
      .update(`anon:${rawLines.join('\n')}`)
      .digest('hex')
      .slice(0, 8);
    for (const text of texts) {
      expect(text).not.toMatch(/P[1-9]/);
      expect(text).not.toContain(seed);
      expect(text).not.toContain(String(Number.parseInt(seed, 16)));
    }
  });

  test('the export needs a decision of the same data, and writes a model the app reads', async () => {
    const reportFile = join(root, 'docs', 'GESTURE_EVAL.md');
    const report = await readFile(reportFile, 'utf8');
    const block = /```json\n([\s\S]*?)\n```/.exec(report)?.[1] ?? '';
    const decide = (changes: {
      adopted: object;
      dataHash?: string;
      winner: { pose: string | false; motion: string | false };
    }) =>
      writeFile(
        reportFile,
        report
          .replace(block, JSON.stringify({ ...(JSON.parse(block) as object), ...changes }))
          .replace(/^- Pose: .*$/m, `- Pose: ${changes.winner.pose || 'none'}`)
          .replace(/^- Motion: .*$/m, `- Motion: ${changes.winner.motion || 'none'}`),
      );
    const modelFile = join(root, 'data', 'gesture_model.json');

    const none = { pose: false, motion: false } as const;
    await decide({ adopted: none, winner: none });
    await expect(runGestureExport(root)).rejects.toThrow('No gesture candidate was adopted');
    const won = {
      adopted: { pose: true, motion: 'model' },
      winner: { pose: 'pose.mlp.torch', motion: 'motion.gru.torch' },
    };
    for (const stale of [
      { dataHash: 'other' },
      { planCommit: 'other' },
      { planFile: 'D:/raw/P3/S1.jsonl' },
    ]) {
      await decide({ ...won, ...stale });
      await expect(runGestureExport(root)).rejects.toThrow('evaluation is stale');
    }
    await expect(readFile(modelFile)).rejects.toThrow();

    await decide(won);
    expect((await runGestureExport(root)).adopted).toEqual(won.adopted);
    const text = await readFile(modelFile, 'utf8');
    expect(text).not.toMatch(/P[1-9]/);
    const model = parseGestureModel(JSON.parse(text));
    expect(model?.pose?.trainer).toBe('torch');
    expect(model?.motion?.kind).toBe('gru');
  }, 120_000);

  test('features prepared from other data are refused; four people are not enough', async () => {
    const copy = await makeFolder();
    await cp(root, copy, { recursive: true });
    const file = join(dataOf(copy), 'raw', 'P2', 'S1.jsonl');
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.replace('"latencyMs":10', '"latencyMs":11'));
    await expect(runGestureEval(copy)).rejects.toThrow('are stale');
    await rm(join(dataOf(copy), 'raw', 'P9'), { recursive: true });
    await expect(runGesturePrepare(copy)).rejects.toThrow('requires five participants');
    const few = await runGestureEval(copy);
    expect(few.verdict).toBe('KHÔNG ĐỦ DỮ LIỆU');
    expect(few.winner).toEqual({ pose: false, motion: false });
  }, 120_000);
});

describe('pilot checks', () => {
  /** A left hand `dy` image heights under the pose wrist of one side; the other wrist is far. */
  function pilotFrame(
    t: number,
    dy: number,
    { shoulder = 1, side = 'left' }: { shoulder?: number; side?: 'left' | 'right' } = {},
  ): DatasetFrame {
    const hand = makeOpenHand({ handedness: 'Left', center: { x: 0.5, y: 0.4 } });
    const wrist = hand.image[0];
    if (!wrist) throw new Error('The synthetic hand has no wrist.');
    const near = { x: wrist.x, y: wrist.y - dy, z: 0, visibility: 1 };
    const far = { x: wrist.x, y: wrist.y + 5, z: 0, visibility: 1 };
    const pose = makePoseFrame({
      [POSE.LEFT_WRIST]: side === 'left' ? near : far,
      [POSE.RIGHT_WRIST]: side === 'left' ? far : near,
      [POSE.LEFT_SHOULDER]: { x: 0.6, y: 0.5, z: 0, visibility: shoulder },
    });
    return { t, hand, pose };
  }

  test('reports where the arm is found, as the app measures it, and no code', async () => {
    const root = await makeFolder();
    await mkdir(join(root, '.git'));
    await mkdir(join(dataOf(root), 'pilot', 'P4'), { recursive: true });
    // Shoulders 0.2 of the width apart and aspect 2: one shoulder width = 0.4 image heights.
    const frames = [
      pilotFrame(600, 0.02), // 0.05
      pilotFrame(700, 0.08), // 0.2
      pilotFrame(800, 0.12), // 0.3; 0.6 without the aspect
      pilotFrame(900, 0.18, { shoulder: 0.4 }), // 0.45, one shoulder hardly seen
      pilotFrame(1000, 0.24, { side: 'right' }), // 0.6: the app would not take this arm
      { t: 1100, hand: null, pose: null },
    ];
    const swipe = motionFrames('swipeRight', 0.6);
    await writeFile(
      join(dataOf(root), 'pilot', 'P4', 'S1.jsonl'),
      `${[
        headerLine('P4', 1),
        takeLine(1, 'pose', 'open', 'main', 30, frames, 2),
        takeLine(2, 'motion', 'swipeRight', 'main', 50, swipe),
        takeLine(3, 'idle', 'idle.talk', 'main', 40, []),
        'not json',
      ].join('\n')}\n`,
    );
    const pilot = await runGesturePilot(root);
    expect(JSON.stringify(pilot)).not.toMatch(/P[1-9]/);
    expect(pilot).toMatchObject({
      takes: 3,
      latencyMedianMs: 40,
      minDistanceEdges: [0.1, 0.25, 0.5],
      // The 31 motion frames have the hand on the wrist.
      minDistanceBins: [1 + 31, 1, 2, 1],
      rulesLabelAgreementFraction: 1,
      swipeRightPositiveWxFraction: 1,
      invalidLines: 1,
    });
    expect(pilot.handSeenFraction).toBeCloseTo(36 / 37, 12);
    expect(pilot.shouldersSeenFraction).toBeCloseTo(35 / 37, 12);
    // The motion hands are Right ones on the left arm; one of the five pose hands is on the right.
    expect(pilot.sideAgreementFraction).toBeCloseTo(4 / 36, 12);
  });
});

describe('what a runner may print', () => {
  test('only our own fixed refusals keep their text', async () => {
    const thrown = (error: Error) => aggregatesOnly(() => Promise.reject(error));
    await expect(thrown(new RangeError('A fixed refusal.'))).rejects.toThrow('A fixed refusal.');
    const leak: unknown = await thrown(new TypeError('raw/P3/S1.jsonl')).catch(
      (error: unknown) => error,
    );
    if (!(leak instanceof Error)) throw new Error('The runner did not fail.');
    expect(leak.message).toContain('withheld');
    expect(`${leak.message}${leak.stack}${String(leak.cause)}`).not.toContain('P3');
  });

  test('every runner refuses links, and a checkout where another command runs', async () => {
    const root = await makeFolder();
    const outside = await makeFolder();
    await mkdir(join(root, '.git'));
    await mkdir(dataOf(root), { recursive: true });
    const runners = [runGesturePilot, runGesturePrepare, runGestureEval, runGestureExport];
    await writeFile(join(dataOf(root), 'running.lock'), String(process.pid));
    for (const run of runners) await expect(run(root)).rejects.toThrow('is running');
    await symlink(outside, join(dataOf(root), 'derived'), 'junction');
    for (const run of runners) await expect(run(root)).rejects.toThrow('is a link');
  });

  test('every runner refuses a linked worktree', async () => {
    const root = await makeFolder();
    await writeFile(join(root, '.git'), 'gitdir: elsewhere');
    for (const run of [runGesturePilot, runGesturePrepare, runGestureEval, runGestureExport]) {
      await expect(run(root)).rejects.toThrow('main checkout');
    }
  });
});

test('two people who swap their takes change the data hash', async () => {
  const root = await makeFolder();
  const bodies = ['P2', 'P3'].map((person) => sessionLines(person, 1).split('\n').slice(1));
  const linesOf = async (...order: number[]) => {
    for (const [index, person] of ['P2', 'P3'].entries()) {
      await mkdir(join(dataOf(root), 'raw', person), { recursive: true });
      await writeFile(
        join(dataOf(root), 'raw', person, 'S1.jsonl'),
        [headerLine(person, 1), ...(bodies[order[index] ?? 0] ?? [])].join('\n'),
      );
    }
    return (await readSessions(dataOf(root), 'raw')).rawLines;
  };
  const before = await linesOf(0, 1);
  const after = await linesOf(1, 0);
  const withoutOwner = (lines: string[]) =>
    lines.map((line) => line.slice(line.indexOf(':') + 1)).sort();
  expect(withoutOwner(after)).toEqual(withoutOwner(before));
  expect(after).not.toEqual(before);
});

test('forget.mjs says what it deleted and what it did not, also through a junction', async () => {
  const root = await makeFolder();
  await mkdir(join(root, '.git'));
  await mkdir(join(root, 'scripts', 'gestures'), { recursive: true });
  await cp(
    join(import.meta.dirname, '..', '..', 'scripts', 'gestures', 'forget.mjs'),
    join(root, 'scripts', 'gestures', 'forget.mjs'),
  );
  await cp(
    join(import.meta.dirname, '..', '..', 'scripts', 'gestures', 'lock.mjs'),
    join(root, 'scripts', 'gestures', 'lock.mjs'),
  );
  await mkdir(join(dataOf(root), 'raw', 'P6'), { recursive: true });
  await writeFile(join(dataOf(root), 'raw', 'P6', 'S1.jsonl'), headerLine('P6', 1));
  const linked = join(await makeFolder(), 'link');
  await symlink(root, linked, 'junction');
  const forget = (code: string) =>
    spawnSync(process.execPath, [join(linked, 'scripts', 'gestures', 'forget.mjs'), code], {
      encoding: 'utf8',
    });
  const first = forget('P6');
  expect(first.status).toBe(0);
  expect(first.stdout).toContain('Recordings under that code deleted.');
  expect(first.stdout).toContain('forget.mjs pilot');
  expect(first.stdout).toContain('data/gesture_model.json');
  expect(first.stdout).toContain('not pushed yet');
  expect(await readdir(join(dataOf(root), 'raw'))).toEqual([]);
  expect(forget('P6').stdout).toContain('NO recordings found');
  const wrong = forget('P66');
  expect(wrong.status).toBe(1);
  expect(wrong.stderr).toContain('exactly one participant code');
});
