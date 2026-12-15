import { createHash } from 'node:crypto';
import { describe, expect, test, vi } from 'vitest';
import { createGestureClassifier, type PoseMlpModel, type LogregMotionModel } from '../classifier';
import { MOTION_TASK_LABELS, POSE_LABELS, type MotionLabel } from '../gestureProtocol';
import { makeOpenHand, makePinchedHand, makePoseFrame } from '../testing';
import { POSE } from '../types';
import type { Take } from './dataset';
import type { FoldId } from './folds';
import {
  allPeoplePass,
  buildTrainingFold,
  buildGestureModelForExport,
  evaluateLopo,
  falseTriggersPerMinute,
  hashLines,
  macroF1,
  motionModelPasses,
  motionRulePasses,
  motionTakePrediction,
  parsePlanBlock,
  poseMetrics,
  posePasses,
  selectSimpleWinner,
  trainerSanityVeto,
  tuneRuleMotion,
  tuneRulePose,
  tunePoseModel,
  tuneTheta,
  validatePlanRegistration,
  type EvaluateInput,
  type EvaluateHooks,
  type GesturePlan,
  type TrainingFoldData,
  type PersonMetrics,
} from './evaluate';
import { anonymizeParticipants, anonymousSeed } from './report';

const plan: GesturePlan = {
  planVersion: 1,
  minPeople: 5,
  minSessionsPerPerson: 2,
  pose: { f1GainOverTunedRules: 0.05, falsePressesPerMinNotWorse: true, pinchRecallMaxDrop: 0.02 },
  motion: { minMacroF1: 0.7, maxFalseTriggersPerMin: 1, modelGainOverRule: 0.05 },
  trainerSanityMaxF1Gap: 0.05,
  simplicityOrder: ['rule', 'logreg.ts', 'mlp.ts', 'mlp.torch', 'gru.torch'],
  complexMustBeatSimplerBy: 0.03,
};

function take(
  options: {
    participant?: string;
    session?: number;
    n?: number;
    task?: Take['task'];
    label?: Take['label'];
    frames?: Take['frames'];
    durationMs?: number;
    cueMs?: number | null;
  } = {},
): Take {
  const task = options.task ?? 'pose';
  return {
    participant: options.participant ?? 'P1',
    session: options.session ?? 1,
    n: options.n ?? 1,
    task,
    label: options.label ?? (task === 'pose' ? 'open' : task === 'motion' ? 'push' : 'idle.talk'),
    hand: 'main',
    durationMs: options.durationMs ?? (task === 'motion' ? 3000 : task === 'idle' ? 15000 : 8000),
    cueMs: options.cueMs === undefined ? (task === 'motion' ? 1200 : null) : options.cueMs,
    hz: 0,
    aspect: 1.333,
    latencyMs: 11,
    frames: options.frames ?? [],
  };
}

function sampleFrame(t: number, centerX = 0.55) {
  const hand = makeOpenHand({ center: { x: centerX, y: 0.55 } });
  const wrist = hand.image[0];
  if (!wrist) throw new Error('synthetic test hand missing wrist');
  const pose = makePoseFrame({
    [POSE.LEFT_ELBOW]: { x: wrist.x - 0.04, y: wrist.y - 0.04, z: 0, visibility: 1 },
    [POSE.LEFT_WRIST]: { ...wrist, visibility: 1 },
  });
  return { t, hand, pose };
}

function participantTakes(participant: string, variant = 0): Take[] {
  const takes: Take[] = [];
  for (const session of [1, 2]) {
    let n = 1;
    for (const label of POSE_LABELS) {
      const hand =
        variant >= 50
          ? makePinchedHand({ center: { x: 0.55 + variant * 0.001, y: 0.55 } })
          : makeOpenHand({ center: { x: 0.55 + variant * 0.001, y: 0.55 } });
      const frames = Array.from({ length: variant >= 50 ? 25 : 1 }, (_, index) => ({
        t: 600 + index,
        hand,
        pose: null,
      }));
      takes.push(
        take({
          participant,
          session,
          n: n++,
          task: 'pose',
          label,
          frames,
        }),
      );
    }
    for (const label of MOTION_TASK_LABELS) {
      const frames = Array.from({ length: 31 }, (_, index) => {
        const t = index * 100;
        const progress = t < 1200 ? 0 : Math.min(1, (t - 1200) / 400);
        return sampleFrame(t, 0.55 + variant * 0.001 + progress * 0.12);
      });
      takes.push(
        take({ participant, session, n: n++, task: 'motion', label: label as MotionLabel, frames }),
      );
    }
  }
  return takes;
}

function dummyFold(
  takes: readonly Take[],
  participants: readonly string[],
  foldId: FoldId,
  dataHash: string,
  planCommit: string,
  heldOutParticipant: string,
): TrainingFoldData {
  const poseRows = POSE_LABELS.map((_, y) => ({
    participant: participants[0] ?? '',
    y,
    x: new Float64Array(65).fill(y),
  }));
  const motionRows = Array.from({ length: 6 }, (_, y) => ({
    participant: participants[0] ?? '',
    y,
    x: new Float64Array(17).fill(y),
  }));
  const sequenceRows = Array.from({ length: 6 }, (_, y) => ({
    participant: participants[0] ?? '',
    y,
    x: new Float64Array(88).fill(y),
  }));
  const input = {
    fold: foldId,
    heldOutParticipant,
    trainingParticipants: [...participants],
    dataHash,
    planCommit,
    pose: { rows: poseRows, classWeights: [1, 1, 1, 1, 1] },
    motion17: { rows: motionRows, classWeights: [1, 1, 1, 1, 1, 1] },
    motionSeq: { rows: sequenceRows, classWeights: [1, 1, 1, 1, 1, 1] },
  };
  return {
    input,
    takes: takes.filter((entry) => participants.includes(entry.participant)),
    poseSamples: [],
    motionSamples: [],
    poseStandardizer: { mean: new Array<number>(65).fill(0), std: new Array<number>(65).fill(1) },
    motionStandardizer: { mean: new Array<number>(17).fill(0), std: new Array<number>(17).fill(1) },
    sequenceStandardizer: { mean: new Array<number>(8).fill(0), std: new Array<number>(8).fill(1) },
    poseX: [],
    motionX: [],
    sequenceX: [],
  };
}

function poseModel(): PoseMlpModel {
  return {
    trainer: 'ts',
    mean: new Array<number>(65).fill(0),
    std: new Array<number>(65).fill(1),
    W1: Array.from({ length: 32 }, () => new Array<number>(65).fill(0)),
    b1: new Array<number>(32).fill(0),
    W2: Array.from({ length: 5 }, () => new Array<number>(32).fill(0)),
    b2: new Array<number>(5).fill(0),
    pinchOn: 0.7,
    pinchOff: 0.3,
  };
}

function motionModel(): LogregMotionModel {
  return {
    kind: 'logreg',
    trainer: 'ts',
    mean: new Array<number>(17).fill(0),
    std: new Array<number>(17).fill(1),
    W: Array.from({ length: 6 }, () => new Array<number>(17).fill(0)),
    b: new Array<number>(6).fill(0),
    theta: 0.5,
    consecutive: 3,
    refractoryMs: 1000,
  };
}

function metrics(overrides: Partial<PersonMetrics> = {}): PersonMetrics {
  return {
    macroF1: 0.7,
    falsePerMinute: 1,
    pinchRecall: 0.8,
    confusion: [],
    minutes: 1,
    trueSupport: [],
    ...overrides,
  };
}

describe('gesture evaluation', () => {
  test('the held-out person never reaches training, tuning, or fold writing', () => {
    const takes = Array.from({ length: 5 }, (_, personIndex) => {
      const person = `P${personIndex + 1}`;
      return [take({ participant: person, session: 1 }), take({ participant: person, session: 2 })];
    }).flat();
    const train = vi.fn((fold: TrainingFoldData) => {
      expect(fold.takes.every((entry) => entry.participant !== fold.input.heldOutParticipant)).toBe(
        true,
      );
      return poseModel();
    });
    const trainMotion = vi.fn((fold: TrainingFoldData) => {
      expect(fold.takes.every((entry) => entry.participant !== fold.input.heldOutParticipant)).toBe(
        true,
      );
      return motionModel();
    });
    const tune = vi.fn((_kind: 'pose' | 'motion', fold: TrainingFoldData) => {
      expect(fold.takes.every((entry) => entry.participant !== fold.input.heldOutParticipant)).toBe(
        true,
      );
    });
    const writeFold = vi.fn((fold: TrainingFoldData['input']) => {
      expect(fold.trainingParticipants).not.toContain(fold.heldOutParticipant);
      expect(
        [...fold.pose.rows, ...fold.motion17.rows, ...fold.motionSeq.rows].every(
          (row) => row.participant !== fold.heldOutParticipant,
        ),
      ).toBe(true);
    });
    const input: EvaluateInput = {
      takes,
      validParticipants: ['P1', 'P2', 'P3', 'P4', 'P5'],
      rawLines: ['synthetic one', 'synthetic two'],
      plan,
      planFile: 'docs/gesture-eval/plan-v1.md',
      planCommit: 'c'.repeat(40),
    };
    evaluateLopo(input, { buildFold: dummyFold, trainPose: train, trainMotion, tune, writeFold });
    expect(train).toHaveBeenCalledTimes(15);
    expect(trainMotion).toHaveBeenCalledTimes(15);
    expect(tune).toHaveBeenCalled();
    expect(writeFold).toHaveBeenCalledTimes(5);
    expect(
      tune.mock.calls.every(([, fold]) =>
        fold.takes.every((entry) => entry.participant !== fold.input.heldOutParticipant),
      ),
    ).toBe(true);
  });

  test('fold rows and tuned thresholds ignore all held-out samples', () => {
    const ordinary = [
      ...participantTakes('P1'),
      ...['P2', 'P3', 'P4', 'P5'].flatMap((person) => participantTakes(person)),
    ];
    const changedHeldOut = [
      ...participantTakes('P1', 100),
      ...['P2', 'P3', 'P4', 'P5'].flatMap((person) => participantTakes(person)),
    ];
    const training = ['P2', 'P3', 'P4', 'P5'];
    const first = buildTrainingFold(ordinary, training, 0, 'data', 'commit', 'P1');
    const second = buildTrainingFold(changedHeldOut, training, 0, 'data', 'commit', 'P1');
    expect(
      first.takes.map(({ participant, session, n }) => `${participant}/${session}/${n}`),
    ).toEqual(
      [...first.takes]
        .sort(
          (left, right) =>
            left.participant.localeCompare(right.participant) ||
            left.session - right.session ||
            left.n - right.n,
        )
        .map(({ participant, session, n }) => `${participant}/${session}/${n}`),
    );
    const rows = (fold: TrainingFoldData) =>
      fold.input.pose.rows.map((row) => [...Array.from(row.x), row.y, row.participant]);
    expect(rows(first)).toEqual(rows(second));
    expect(first.input.pose.classWeights).toEqual(second.input.pose.classWeights);
    expect(first.input.motion17.classWeights).toEqual(second.input.motion17.classWeights);
    expect(first.input.motion17.rows.map((row) => [...Array.from(row.x), row.y])).toEqual(
      second.input.motion17.rows.map((row) => [...Array.from(row.x), row.y]),
    );
    expect(first.input.motionSeq.rows.map((row) => [...Array.from(row.x), row.y])).toEqual(
      second.input.motionSeq.rows.map((row) => [...Array.from(row.x), row.y]),
    );
    expect(tuneRulePose(first.takes)).toEqual(tuneRulePose(second.takes));
    expect(tuneRuleMotion(first.takes)).toEqual(tuneRuleMotion(second.takes));
    expect(tunePoseModel(first.takes, first, poseModel(), 0.5)).toEqual(
      tunePoseModel(second.takes, second, poseModel(), 0.5),
    );
    expect(tuneTheta(first.takes, motionModel())).toBe(tuneTheta(second.takes, motionModel()));
  });

  test('macro-F1 includes an absent class as zero', () => {
    expect(macroF1([0, 0, 1], [0, 1, 1], 3)).toBeCloseTo(4 / 9, 12);
  });

  test('no-hand frames count as none in pose replay', () => {
    const example = take({
      task: 'pose',
      label: 'open',
      frames: [{ t: 500, hand: null, pose: null }],
    });
    const score = poseMetrics([example], createGestureClassifier(null));
    expect(score.noHandFraction).toBe(1);
    expect(score.confusion[POSE_LABELS.indexOf('open')]?.[POSE_LABELS.indexOf('none')]).toBe(1);
  });

  test('a motion take is wrong with two events; events outside cue bounds do not count', () => {
    const example = take({ task: 'motion', label: 'push', cueMs: 1200, durationMs: 3000 });
    expect(
      motionTakePrediction(example, [
        { t: 1300, label: 'push' },
        { t: 1400, label: 'pull' },
      ]),
    ).toBe('none');
    expect(
      motionTakePrediction(example, [
        { t: 1199, label: 'pull' },
        { t: 1300, label: 'push' },
        { t: 3201, label: 'pull' },
      ]),
    ).toBe('push');
    expect(
      motionTakePrediction(example, [
        { t: 1199, label: 'push' },
        { t: 3201, label: 'push' },
      ]),
    ).toBe('none');
  });

  test('false triggers per minute uses the takes’ actual duration', () => {
    const negatives = [
      take({ task: 'idle', label: 'idle.talk', durationMs: 15000 }),
      take({ task: 'pose', label: 'open', durationMs: 45000 }),
    ];
    expect(falseTriggersPerMinute(1, negatives)).toBe(1);
  });

  test('each pose bar fails by itself on one person', () => {
    const baseline = metrics();
    const cases = [
      metrics({ macroF1: 0.749 }),
      metrics({ macroF1: 0.8, falsePerMinute: 1.001 }),
      metrics({ macroF1: 0.8, pinchRecall: 0.779 }),
    ];
    for (const candidate of cases) expect(posePasses(candidate, baseline, plan)).toBe(false);
    const baselinePeople = Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E'].map((person) => [person, baseline]),
    );
    const passingPeople = Object.fromEntries(
      ['A', 'B', 'C', 'D'].map((person) => [
        person,
        metrics({ macroF1: 0.8, falsePerMinute: 0.5, pinchRecall: 0.9 }),
      ]),
    );
    for (const candidate of cases) {
      const score = { name: 'candidate', people: { ...passingPeople, E: candidate } };
      const reference = { name: 'rules', people: baselinePeople };
      expect(allPeoplePass(score, reference, plan, posePasses)).toBe(false);
    }
  });

  test('each motion model bar fails by itself on one person', () => {
    const passingRule = metrics({ macroF1: 0.6, falsePerMinute: 0 });
    const basePeople = Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E'].map((person) => [person, passingRule]),
    );
    const failures: Array<[PersonMetrics, PersonMetrics]> = [
      [metrics({ macroF1: 0.699, falsePerMinute: 0 }), passingRule],
      [metrics({ macroF1: 0.7, falsePerMinute: 0 }), metrics({ macroF1: 0.66, falsePerMinute: 0 })],
      [metrics({ macroF1: 0.7, falsePerMinute: 1.001 }), passingRule],
    ];
    for (const [failed, baseline] of failures) {
      const reference = {
        name: 'motion.rule',
        people: { ...basePeople, E: baseline },
      };
      const candidate = {
        name: 'motion.logreg.ts',
        people: {
          ...Object.fromEntries(
            ['A', 'B', 'C', 'D'].map((person) => [person, metrics({ macroF1: 0.75 })]),
          ),
          E: failed,
        },
      };
      expect(allPeoplePass(candidate, reference, plan, motionModelPasses)).toBe(false);
    }
    expect(motionModelPasses(metrics({ macroF1: 0.7, falsePerMinute: 1 }), passingRule, plan)).toBe(
      true,
    );
    expect(motionRulePasses(metrics({ macroF1: 0.7, falsePerMinute: 1 }), plan)).toBe(true);
  });

  test('simplicity order keeps the simpler model when one person misses the 0.03 margin', () => {
    const byPeople = (name: string, values: number[]) => ({
      name,
      people: Object.fromEntries(
        values.map((value, index) => [
          `P${index + 1}`,
          metrics({ macroF1: value, falsePerMinute: 0.5 }),
        ]),
      ),
    });
    const selected = selectSimpleWinner(
      [
        byPeople('rule', [0.7, 0.7, 0.7, 0.7, 0.7]),
        byPeople('logreg.ts', [0.73, 0.73, 0.73, 0.73, 0.73]),
        byPeople('mlp.ts', [0.77, 0.77, 0.77, 0.77, 0.759]),
        byPeople('gru.torch', [0.81, 0.81, 0.81, 0.81, 0.759]),
      ],
      plan.simplicityOrder,
      0.03,
    );
    expect(selected).toBe('logreg.ts');
  });

  test('trainer sanity vetoes MLP adoption for one held-out gap above 0.05', () => {
    const ts = { name: 'pose.mlp.ts', people: { A: metrics({ macroF1: 0.8 }), B: metrics() } };
    const torch = {
      name: 'pose.mlp.torch',
      people: { A: metrics({ macroF1: 0.749 }), B: metrics() },
    };
    expect(trainerSanityVeto(ts, torch, ['A', 'B'], plan.trainerSanityMaxF1Gap)).toBe(true);
    expect(trainerSanityVeto(ts, undefined, ['A', 'B'], plan.trainerSanityMaxF1Gap)).toBe(false);
  });

  test('fewer than five people or fewer than two sessions is insufficient', () => {
    const calls = vi.fn(
      (..._args: Parameters<NonNullable<EvaluateHooks['buildFold']>>): TrainingFoldData => {
        throw new Error('insufficient data must stop before fold creation');
      },
    );
    const base = {
      takes: [],
      rawLines: ['synthetic'],
      plan,
      planFile: 'docs/gesture-eval/plan-v1.md',
      planCommit: 'a'.repeat(40),
    };
    const four = evaluateLopo(
      { ...base, validParticipants: ['P1', 'P2', 'P3', 'P4'] },
      { buildFold: calls },
    );
    expect(four.verdict).toBe('KHÔNG ĐỦ DỮ LIỆU');
    const oneSession = ['P1', 'P2', 'P3', 'P4', 'P5'].map((participant) =>
      take({ participant, session: 1 }),
    );
    const sessions = evaluateLopo({
      ...base,
      takes: oneSession,
      validParticipants: ['P1', 'P2', 'P3', 'P4', 'P5'],
    });
    expect(sessions.verdict).toBe('KHÔNG ĐỦ DỮ LIỆU');
    expect(calls).not.toHaveBeenCalled();
  });

  test('parses the single fenced plan block and enforces registration history', () => {
    const markdown = `Registered\n\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``;
    expect(parsePlanBlock('docs/gesture-eval/plan-v1.md', markdown)).toEqual(plan);
    expect(() => parsePlanBlock('docs/gesture-eval/plan-v2.md', markdown)).toThrow(
      'version or required values',
    );
    expect(() => validatePlanRegistration('plan-v1.md', plan, '', ['a', 'b'])).toThrow(
      'exactly one commit',
    );
    expect(() => validatePlanRegistration('plan-v1.md', plan, ' M plan-v1.md', ['a'])).toThrow(
      'uncommitted changes',
    );
    expect(() =>
      validatePlanRegistration('plan-v1.md', { ...plan, planVersion: 2 }, '', ['a']),
    ).toThrow('version');
    expect(validatePlanRegistration('plan-v1.md', plan, '', ['single-commit'])).toBe(
      'single-commit',
    );
  });

  test('anonymous mapping is deterministic, a permutation, and uses its separate seed', () => {
    const lines = ['synthetic line b', 'synthetic line a'];
    const manualSeed = Number.parseInt(
      createHash('sha256')
        .update('anon:synthetic line a\nsynthetic line b')
        .digest('hex')
        .slice(0, 8),
      16,
    );
    expect(anonymousSeed(lines)).toBe(manualSeed);
    expect(anonymousSeed(lines)).not.toBe(Number.parseInt(hashLines(lines).slice(0, 8), 16));
    const first = anonymizeParticipants(['P1', 'P2', 'P3', 'P4', 'P5'], lines);
    expect(anonymizeParticipants(['P1', 'P2', 'P3', 'P4', 'P5'], lines)).toEqual(first);
    expect(new Set(Object.values(first))).toEqual(new Set(['A', 'B', 'C', 'D', 'E']));
  });

  test('export model golden inputs are synthetic and have complete probability vectors', () => {
    const fold = dummyFold([], ['P1', 'P2', 'P3', 'P4', 'P5'], 0, 'synthetic', 'commit', 'P6');
    const model = buildGestureModelForExport(
      {
        adopted: { pose: false, motion: false },
        winner: { pose: false, motion: false },
        dataHash: 'synthetic-hash',
        planFile: 'docs/gesture-eval/plan-v1.md',
        planCommit: 'commit',
      },
      fold,
      [],
    );
    expect(model.golden.hands).toHaveLength(20);
    expect(model.golden.windows).toHaveLength(10);
    expect(
      model.golden.hands.every((hand) => hand.world.length === 63 && hand.probs.length === 5),
    ).toBe(true);
    expect(
      model.golden.windows.every(
        (window) => window.samples.length === 11 && window.probs.length === 6,
      ),
    ).toBe(true);
  });
});
