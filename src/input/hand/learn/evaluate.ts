import { createHash } from 'node:crypto';
import { rulesClassifier, type GestureClassifier } from '../classifier';
import type { Take } from './dataset';
import {
  lopoFold,
  motionClassifier,
  poseClassifier,
  torchMotionGru,
  torchPoseMlp,
  trainMotionLogreg,
  trainPoseMlp,
  tuneMotion,
  tuneMotionRule,
  tunePose,
  tunePoseRules,
} from './candidates';
import { decide, NOT_ENOUGH_DATA, type Decision } from './decide';
import {
  median,
  motionMetrics,
  pooledMacroF1,
  poseMetrics,
  type CandidateMetrics,
  type PersonMetrics,
  type PoseMetrics,
} from './metrics';
import { PLAN_PEOPLE, type GesturePlan } from './plan';
import type { LoadedTorchExport } from './torchFold';

/**
 * `people` is keyed by fold and stays in memory: the decision needs everybody, but only figures
 * pooled over all five are written or printed. With five people, anybody who knows them could
 * recognise a row (user decision 15/12/2026).
 */
export interface EvaluationResult extends Decision {
  dataHash: string;
  planFile: string;
  planCommit: string;
  pose: CandidateMetrics<PoseMetrics>[];
  motion: CandidateMetrics[];
  /** Seeds 2 and 3 of every trained candidate; they never take part in the decision. */
  stability: CandidateMetrics[];
  handSideMacroF1: Array<{
    candidate: string;
    mainHand: number | null;
    otherHand: number | null;
  }>;
  classifierMsPerFrame: { pose: number; motion: number };
  /** Null without enough people: it could be one person's. */
  latencyMedianMs: number | null;
}

export interface EvaluateInput {
  /** The takes of valid sessions only. */
  takes: readonly Take[];
  rawLines: readonly string[];
  plan: GesturePlan;
  planFile: string;
  planCommit: string;
  torchByFold: ReadonlyMap<number, readonly LoadedTorchExport[]>;
}

export interface Trainers {
  pose: typeof trainPoseMlp;
  motion: typeof trainMotionLogreg;
}

export function hashLines(lines: readonly string[]): string {
  return createHash('sha256')
    .update([...lines].sort().join('\n'))
    .digest('hex');
}

/** People with enough valid sessions, sorted by code: fold k holds out the k-th. */
export function eligibleParticipants(takes: readonly Take[], minSessions: number): string[] {
  const sessions = new Map<string, Set<number>>();
  for (const { participant, session } of takes) {
    sessions.set(participant, (sessions.get(participant) ?? new Set()).add(session));
  }
  return [...sessions]
    .filter(([, recorded]) => recorded.size >= minSessions)
    .map(([participant]) => participant)
    .sort();
}

function createScores<M extends PersonMetrics>() {
  const scores = new Map<string, Map<string, M>>();
  return {
    add(name: string, fold: number, metrics: M): void {
      scores.set(name, (scores.get(name) ?? new Map<string, M>()).set(String(fold), metrics));
    },
    list: (): CandidateMetrics<M>[] =>
      [...scores].map(([name, people]) => ({ name, people: Object.fromEntries(people) })),
  };
}

function createStopwatch() {
  let ms = 0;
  let calls = 0;
  return {
    time<T>(work: () => T): T {
      const started = performance.now();
      const result = work();
      ms += performance.now() - started;
      calls++;
      return result;
    },
    mean: (): number => (calls === 0 ? 0 : ms / calls),
  };
}

export const SEEDS = [1, 2, 3];

/** Leave one person out: everything is trained and tuned on four people and scored on the fifth. */
export function evaluateLopo(
  { takes, rawLines, plan, planFile, planCommit, torchByFold }: EvaluateInput,
  trainers: Trainers = { pose: trainPoseMlp, motion: trainMotionLogreg },
): EvaluationResult {
  const eligible = eligibleParticipants(takes, plan.minSessionsPerPerson);
  const dataHash = hashLines(rawLines);
  const takesOf = (participant: string) => takes.filter((take) => take.participant === participant);
  const registered = { dataHash, planFile, planCommit };
  if (eligible.length < plan.minPeople) {
    return {
      ...registered,
      ...NOT_ENOUGH_DATA,
      pose: [],
      motion: [],
      stability: [],
      handSideMacroF1: [],
      classifierMsPerFrame: { pose: 0, motion: 0 },
      latencyMedianMs: null,
    };
  }
  if (eligible.length > PLAN_PEOPLE) {
    throw new RangeError('The evaluation is registered for five people, not more.');
  }

  const pose = createScores<PoseMetrics>();
  const motion = createScores<PersonMetrics>();
  const stability = createScores<PersonMetrics>();
  const poseWatch = createStopwatch();
  const motionWatch = createStopwatch();

  for (const [index, heldOut] of eligible.entries()) {
    const fold = lopoFold(takes, eligible, index, dataHash, planCommit);
    const exports = torchByFold.get(index) ?? [];
    const testTakes = takesOf(heldOut);
    const scorePose = (classifier: GestureClassifier): PoseMetrics =>
      poseMetrics(testTakes, {
        ...classifier,
        hand: (world, handedness) => poseWatch.time(() => classifier.hand(world, handedness)),
      });
    const scoreMotion = (classifier: GestureClassifier): PersonMetrics =>
      motionMetrics(testTakes, {
        ...classifier,
        motion: (sample, sentAtMs) => motionWatch.time(() => classifier.motion(sample, sentAtMs)),
      });

    const rules = tunePoseRules(fold);
    pose.add('pose.rules.shipped', index, scorePose(rulesClassifier()));
    pose.add('pose.rules.tuned', index, scorePose(rulesClassifier(rules.setting)));
    motion.add('motion.rule', index, scoreMotion(motionClassifier(tuneMotionRule(fold).setting)));
    for (const seed of SEEDS) {
      for (const [name, model] of [
        ['pose.mlp.ts', trainers.pose(fold, seed)],
        ['pose.mlp.torch', torchPoseMlp(fold, exports, seed)],
      ] as const) {
        const score = scorePose(
          poseClassifier(tunePose(fold, model, rules.falsePerMinute).setting),
        );
        if (seed === 1) pose.add(name, index, score);
        else stability.add(`${name}.seed${seed}`, index, score);
      }
      for (const [name, model] of [
        ['motion.logreg.ts', trainers.motion(fold, seed)],
        ['motion.gru.torch', torchMotionGru(fold, exports, seed)],
      ] as const) {
        const score = scoreMotion(motionClassifier(tuneMotion(fold, model).setting));
        if (seed === 1) motion.add(name, index, score);
        else stability.add(`${name}.seed${seed}`, index, score);
      }
    }
  }

  const poseScores = pose.list();
  const motionScores = motion.list();
  return {
    ...registered,
    ...decide(poseScores, motionScores, plan),
    pose: poseScores,
    motion: motionScores,
    stability: stability.list(),
    handSideMacroF1: [...poseScores, ...motionScores].map(({ name, people }) => ({
      candidate: name,
      mainHand: pooledMacroF1(Object.values(people).map((score) => score.mainHand)),
      otherHand: pooledMacroF1(Object.values(people).map((score) => score.otherHand)),
    })),
    classifierMsPerFrame: { pose: poseWatch.mean(), motion: motionWatch.mean() },
    latencyMedianMs: median(eligible.flatMap(takesOf).map((take) => take.latencyMs)),
  };
}
