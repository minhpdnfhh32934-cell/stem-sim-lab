import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { rulesClassifier } from '../classifier';
import type { Take } from './dataset';
import {
  anonymizeParticipants,
  eligibleParticipants,
  evaluateLopo,
  hashLines,
  type EvaluateInput,
  type EvaluationResult,
  type Trainers,
} from './evaluate';
import { lopoFold } from './candidates';
import { poseMetrics } from './metrics';
import { makeTake, personTakes, pinchModel, PLAN, swipeModel, torchExport } from './testData';
import type { LoadedTorchExport } from './torchFold';

const PEOPLE = ['P2', 'P3', 'P5', 'P7', 'P9'];
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const rawLines = ['synthetic line b', 'synthetic line a'];
// Everybody differs: other wrong pose takes (an "open" one cannot be wrong), another latency.
const takes = PEOPLE.flatMap((person, index) =>
  personTakes(person, [0, 1, 2, 3, 5][index], 10 + index),
);

const foldExports = (index: number): LoadedTorchExport[] => {
  const fold = lopoFold(takes, PEOPLE, index, 'data', 'commit');
  const meta = { fold: index, featuresHash: 'hash' };
  return [1, 2, 3].flatMap((seed) => [
    torchExport(meta, 'pose-mlp', seed, fold.poseX),
    torchExport(meta, 'motion-gru', seed, fold.sequenceX),
  ]);
};

const input: EvaluateInput = {
  takes,
  rawLines,
  plan: PLAN,
  planFile: 'docs/gesture-eval/plan-v1.md',
  planCommit: 'c'.repeat(40),
  torchByFold: new Map(PEOPLE.map((_, index) => [index, foldExports(index)])),
};
type Call = Parameters<Trainers['pose']>;
const calls: { pose: Call[]; motion: Call[] } = { pose: [], motion: [] };
const trainers: Trainers = {
  pose: (...call) => {
    calls.pose.push(call);
    return pinchModel();
  },
  motion: (...call) => {
    calls.motion.push(call);
    return swipeModel();
  },
};

describe('leave-one-person-out evaluation', () => {
  let result: EvaluationResult;
  beforeAll(() => {
    result = evaluateLopo(input, trainers);
  }, 120_000);

  test('each model is trained without the person it is scored on, with seeds 1 to 3', () => {
    for (const trained of [calls.pose, calls.motion]) {
      expect(trained.map(([fold, seed]) => [fold.input.heldOutParticipant, seed])).toEqual(
        PEOPLE.flatMap((person) => [1, 2, 3].map((seed) => [person, seed])),
      );
      for (const [{ takes: seen, input: fold }] of trained) {
        expect(seen.some((take) => take.participant === fold.heldOutParticipant)).toBe(false);
      }
    }
  });

  test('every candidate has a score for every person; seeds 2 and 3 stay apart', () => {
    expect(result.pose.map(({ name }) => name)).toEqual([
      'pose.rules.shipped',
      'pose.rules.tuned',
      'pose.mlp.ts',
      'pose.mlp.torch',
    ]);
    expect(result.motion.map(({ name }) => name)).toEqual([
      'motion.rule',
      'motion.logreg.ts',
      'motion.gru.torch',
    ]);
    expect(result.stability.map(({ name }) => name).sort()).toEqual(
      ['motion.gru.torch', 'motion.logreg.ts', 'pose.mlp.torch', 'pose.mlp.ts'].flatMap((name) => [
        `${name}.seed2`,
        `${name}.seed3`,
      ]),
    );
    expect(result.handSideMacroF1.map(({ candidate }) => candidate)).toEqual(
      [...result.pose, ...result.motion].map(({ name }) => name),
    );
    expect(result.classifierMsPerFrame.pose).toBeGreaterThan(0);
    expect(result.classifierMsPerFrame.motion).toBeGreaterThan(0);
  });

  test('people appear as letters, in letter order, each with their own scores', () => {
    const letters = anonymizeParticipants(PEOPLE, rawLines);
    // Otherwise this test could not see a list in the order of the codes.
    expect([...letters].map(([, letter]) => letter)).not.toEqual(
      PEOPLE.map((person) => letters.get(person)),
    );
    for (const { people } of [...result.pose, ...result.motion, ...result.stability]) {
      expect(Object.keys(people)).toEqual(LETTERS);
    }
    expect(Object.keys(result.latencyMedianMs)).toEqual(LETTERS);
    expect(JSON.stringify(result)).not.toMatch(/P[1-9]/);
    const shipped = result.pose[0]?.people ?? {};
    for (const [index, person] of PEOPLE.entries()) {
      const letter = letters.get(person) ?? '';
      expect(result.latencyMedianMs[letter]).toBe(10 + index);
      const own = takes.filter((take) => take.participant === person);
      expect(shipped[letter]).toEqual(poseMetrics(own, rulesClassifier()));
    }
    expect(new Set(Object.values(shipped).map((score) => score.macroF1)).size).toBe(5);
  });

  test('more people than the plan registers is refused, not silently cut', () => {
    const six = { ...input, takes: [...takes, ...personTakes('P8')] };
    expect(() => evaluateLopo(six, trainers)).toThrow('five people');
  });

  test.each([
    ['four people', takes.filter((take) => take.participant !== 'P9')],
    [
      'one person with a single session',
      takes.filter((take) => take.participant !== 'P9' || take.session === 1),
    ],
  ])('%s: not enough data, and nothing is trained', (_, some: Take[]) => {
    const pose = vi.fn();
    const few = evaluateLopo({ ...input, takes: some }, { pose, motion: pose });
    expect(few).toMatchObject({
      verdict: 'KHÔNG ĐỦ DỮ LIỆU',
      adopted: { pose: false, motion: false },
      pose: [],
      motion: [],
    });
    expect(Object.keys(few.latencyMedianMs)).toEqual(['A', 'B', 'C', 'D']);
    expect(pose).not.toHaveBeenCalled();
  });
});

describe('participants', () => {
  test('are eligible with enough sessions, sorted by code', () => {
    const sessions = [
      ['P4', 1],
      ['P1', 2],
      ['P4', 3],
      ['P1', 2],
    ] as const;
    const some = sessions.map(([participant, session]) =>
      makeTake({ participant, session, task: 'pose', label: 'open' }),
    );
    expect(eligibleParticipants(some, 2)).toEqual(['P4']);
    expect(eligibleParticipants(some, 1)).toEqual(['P1', 'P4']);
  });

  test('get letters from a permutation only the data gives', () => {
    const first = anonymizeParticipants(PEOPLE, rawLines);
    expect(anonymizeParticipants([...PEOPLE].reverse(), [...rawLines].reverse())).toEqual(first);
    // Computed apart from this code (Python), from the seed sha256("anon:" + the sorted lines): a
    // seed from the published data hash would give another order, and the letters away.
    expect([...first]).toEqual([
      ['P2', 'A'],
      ['P3', 'B'],
      ['P7', 'C'],
      ['P5', 'D'],
      ['P9', 'E'],
    ]);
    const orders = Array.from({ length: 20 }, (_, index) =>
      [...anonymizeParticipants(PEOPLE, [`other ${index}`]).keys()].join(),
    );
    expect(new Set(orders).size).toBeGreaterThan(10);
  });

  test('the data hash is of the sorted lines', () => {
    const expected = createHash('sha256').update('synthetic line a\nsynthetic line b');
    expect(hashLines(rawLines)).toBe(expected.digest('hex'));
  });
});
