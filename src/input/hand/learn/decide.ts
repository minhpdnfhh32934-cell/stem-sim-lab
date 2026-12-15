import type { CandidateMetrics, PersonMetrics, PoseMetrics } from './metrics';
import { PLAN_CANDIDATES, type GesturePlan } from './plan';

export interface Decision {
  verdict: string;
  adopted: { pose: boolean; motion: 'model' | 'rule' | false };
  winner: { pose: string | false; motion: string | false };
  ruleChangeProposed: boolean;
}

export const NOT_ENOUGH_DATA: Decision = {
  verdict: 'KHÔNG ĐỦ DỮ LIỆU',
  adopted: { pose: false, motion: false },
  winner: { pose: false, motion: false },
  ruleChangeProposed: false,
};

function named<M extends PersonMetrics>(
  candidates: readonly CandidateMetrics<M>[],
  name: string,
): CandidateMetrics<M> {
  const found = candidates.find((candidate) => candidate.name === name);
  if (!found) throw new RangeError('A registered candidate was not scored.');
  return found;
}

/** The bars are inclusive, and 0.65 + 0.05 is a hair over 0.7 in floating point. */
const atLeast = (value: number, bar: number): boolean => value >= bar - 1e-9;

export function adoptionOf(winner: Decision['winner']): Decision['adopted'] {
  return {
    pose: winner.pose !== false,
    motion: winner.motion === false ? false : winner.motion === 'motion.rule' ? 'rule' : 'model',
  };
}

/** Every person of both candidates must be scored and meet the check: one failure is a failure. */
function everyPerson<M extends PersonMetrics>(
  candidate: CandidateMetrics<M>,
  reference: CandidateMetrics<M>,
  check: (score: M, reference: M) => boolean,
): boolean {
  const people = Object.entries(reference.people);
  return (
    people.length > 0 &&
    people.length === Object.keys(candidate.people).length &&
    people.every(([person, base]) => {
      const score = candidate.people[person];
      return score !== undefined && check(score, base);
    })
  );
}

/**
 * The simplest candidate that passed, unless a more complex one beats it by the margin, with no
 * more false events, on every person.
 */
function simplestWinner<M extends PersonMetrics>(
  passed: readonly CandidateMetrics<M>[],
  plan: GesturePlan,
): string | false {
  let winner: CandidateMetrics<M> | undefined;
  for (const short of plan.simplicityOrder) {
    const next = passed.find((candidate) => candidate.name === PLAN_CANDIDATES[short]);
    if (!next) continue;
    if (
      !winner ||
      everyPerson(
        next,
        winner,
        (score, simpler) =>
          atLeast(score.macroF1, simpler.macroF1 + plan.complexMustBeatSimplerBy) &&
          atLeast(simpler.falsePerMinute, score.falsePerMinute),
      )
    ) {
      winner = next;
    }
  }
  return winner?.name ?? false;
}

/** The registered bars and the winner rule, from the scores alone. */
export function decide(
  pose: readonly CandidateMetrics<PoseMetrics>[],
  motion: readonly CandidateMetrics[],
  plan: GesturePlan,
): Decision {
  const clearsPoseBar = (score: PoseMetrics, base: PoseMetrics): boolean =>
    // A pose with no frame at all scores 0 for everybody, and 0 is "not worse" than 0.
    score.confusion.every((row) => row.some((frames) => frames > 0)) &&
    atLeast(score.macroF1, base.macroF1 + plan.pose.f1GainOverTunedRules) &&
    (!plan.pose.falsePressesPerMinNotWorse || atLeast(base.falsePerMinute, score.falsePerMinute)) &&
    atLeast(score.pinchRecall, base.pinchRecall - plan.pose.pinchRecallMaxDrop);
  const meetsMotionMinimum = (score: PersonMetrics): boolean =>
    atLeast(score.macroF1, plan.motion.minMacroF1) &&
    atLeast(plan.motion.maxFalseTriggersPerMin, score.falsePerMinute);

  const tunedRules = named(pose, 'pose.rules.tuned');
  // Tuned on other people, the rules can come out worse than the shipped ones: a model must beat both.
  const shippedRules = named(pose, 'pose.rules.shipped');
  const mlps = [named(pose, 'pose.mlp.ts'), named(pose, 'pose.mlp.torch')] as const;
  const trainersAgree = everyPerson(mlps[0], mlps[1], (ts, torch) =>
    atLeast(plan.trainerSanityMaxF1Gap, Math.abs(ts.macroF1 - torch.macroF1)),
  );
  const poseWinner =
    trainersAgree &&
    simplestWinner(
      mlps.filter((candidate) =>
        [tunedRules, shippedRules].every((rules) => everyPerson(candidate, rules, clearsPoseBar)),
      ),
      plan,
    );

  const rule = named(motion, 'motion.rule');
  // The rule takes part as the simplest candidate: a model must also beat it by the margin.
  const motionWinner = simplestWinner(
    [
      ...(everyPerson(rule, rule, meetsMotionMinimum) ? [rule] : []),
      ...[named(motion, 'motion.logreg.ts'), named(motion, 'motion.gru.torch')].filter(
        (candidate) =>
          everyPerson(
            candidate,
            rule,
            (score, base) =>
              meetsMotionMinimum(score) &&
              atLeast(score.macroF1, base.macroF1 + plan.motion.modelGainOverRule),
          ),
      ),
    ],
    plan,
  );

  const winner = { pose: poseWinner, motion: motionWinner };
  return {
    verdict: trainersAgree ? 'ĐÁNH GIÁ HOÀN TẤT' : 'HAI TRÌNH HUẤN LUYỆN LỆCH NHAU',
    adopted: adoptionOf(winner),
    winner,
    ruleChangeProposed: everyPerson(tunedRules, shippedRules, clearsPoseBar),
  };
}
