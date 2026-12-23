export interface GesturePlan {
  planVersion: number;
  minPeople: number;
  minSessionsPerPerson: number;
  pose: {
    f1GainOverTunedRules: number;
    falsePressesPerMinNotWorse: boolean;
    pinchRecallMaxDrop: number;
  };
  motion: { minMacroF1: number; maxFalseTriggersPerMin: number; modelGainOverRule: number };
  trainerSanityMaxF1Gap: number;
  simplicityOrder: PlanCandidate[];
  complexMustBeatSimplerBy: number;
}

/** The plan's short names and the candidates they stand for. */
export const PLAN_CANDIDATES = {
  rule: 'motion.rule',
  'logreg.ts': 'motion.logreg.ts',
  'mlp.ts': 'pose.mlp.ts',
  'mlp.torch': 'pose.mlp.torch',
  'gru.torch': 'motion.gru.torch',
} as const;
export type PlanCandidate = keyof typeof PLAN_CANDIDATES;

/** Leave-one-person-out is defined for five people: folds 0 to 4, each with its PyTorch exports. */
export const PLAN_PEOPLE = 5;

const above = (value: unknown): boolean => Number.isFinite(value) && (value as number) > 0;
const notNegative = (value: unknown): boolean => Number.isFinite(value) && (value as number) >= 0;

const PLAN_FILE = /(?:^|[\\/])plan-v([1-9]\d*)\.md$/;

export function parsePlanBlock(fileName: string, markdown: string): GesturePlan {
  const version = PLAN_FILE.exec(fileName)?.[1];
  if (!version) throw new RangeError('Plan filename must use plan-v<n>.md.');
  const blocks = [...markdown.matchAll(/```json\s*([\s\S]*?)```/g)];
  if (blocks.length !== 1) throw new RangeError('Plan must contain exactly one json block.');
  let value: unknown;
  try {
    value = JSON.parse(blocks[0]?.[1] ?? '') as unknown;
  } catch {
    throw new RangeError('Plan json block is invalid.');
  }
  if (typeof value !== 'object' || value === null) {
    throw new RangeError('Plan json block must be an object.');
  }
  const plan = value as Partial<GesturePlan>;
  const valid =
    plan.planVersion === Number(version) &&
    plan.minPeople === PLAN_PEOPLE &&
    Number.isInteger(plan.minSessionsPerPerson) &&
    (plan.minSessionsPerPerson ?? 0) >= 2 &&
    // A margin of 0 or less would adopt a model that is no better.
    above(plan.pose?.f1GainOverTunedRules) &&
    typeof plan.pose?.falsePressesPerMinNotWorse === 'boolean' &&
    notNegative(plan.pose.pinchRecallMaxDrop) &&
    above(plan.motion?.minMacroF1) &&
    notNegative(plan.motion?.maxFalseTriggersPerMin) &&
    above(plan.motion?.modelGainOverRule) &&
    notNegative(plan.trainerSanityMaxF1Gap) &&
    above(plan.complexMustBeatSimplerBy);
  if (!valid) throw new RangeError('Plan version or required values are invalid.');
  // A misspelt name would silently take that candidate out of the decision.
  const order: unknown = plan.simplicityOrder;
  const names = Object.keys(PLAN_CANDIDATES);
  if (
    !Array.isArray(order) ||
    order.length !== names.length ||
    !names.every((name) => order.includes(name))
  ) {
    throw new RangeError('Plan simplicityOrder must name each of the five candidates once.');
  }
  return plan as GesturePlan;
}

export function validatePlanRegistration(
  statusPorcelain: string,
  commits: readonly string[],
): string {
  if (statusPorcelain.trim() !== '') throw new RangeError('Plan has uncommitted changes.');
  if (commits.length !== 1 || !commits[0]) {
    throw new RangeError('Plan must have exactly one commit.');
  }
  return commits[0];
}
