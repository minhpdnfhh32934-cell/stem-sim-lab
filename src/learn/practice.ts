import { z } from 'zod';
import { buildDraft, type Draft } from '@/ai/draft';
import { QuantitySchema } from '@/ai/spec';
import { loadDataset, ReviewStatusSchema } from '@/core/data/dataset';
import { fromSI, getUnit, sameDimension, toSI, unitsFor } from '@/core/units';
import type { Answer, PhysicsScene } from '@/physics/types';
import { parseField } from '@/ui/fieldText';

/**
 * Practice problems with typed answers (#477): no AI anywhere. The file holds what each problem's
 * text gives and which answers it asks for, never a result: right or wrong comes from the scene's
 * own `solve()`.
 */
const ProblemSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  /** Vietnamese only. */
  text: z.string().min(1),
  quantities: z.array(QuantitySchema).min(1),
  /** Ids of the scene's answers the text asks for, one number box each. */
  asks: z.array(z.string()).min(1),
  review_status: ReviewStatusSchema,
});
export type PracticeProblem = z.infer<typeof ProblemSchema>;

let dataset: Promise<PracticeProblem[]> | null = null;

/** The problems of a library topic. The file loads the first time: it is not in the first bundle. */
export async function practiceFor(topic: string): Promise<PracticeProblem[]> {
  dataset ??= import('@data/practice_physics.json').then(
    (m) => loadDataset('practice_physics', ProblemSchema, m.default).items,
  );
  try {
    return (await dataset).filter((p) => p.topic === topic);
  } catch (e) {
    dataset = null; // the next open tries again
    throw e;
  }
}

/** The problem's inputs, read by the code that checks an AI's reading of a typed problem. */
export function setUp(scene: PhysicsScene, problem: PracticeProblem, gravity: number): Draft {
  return buildDraft(
    scene,
    {
      quantities: problem.quantities,
      questions: problem.asks,
      assumptions: [],
      unsupported_parts: [],
      clarifications: [],
    },
    problem.text,
    gravity,
  );
}

export type Verdict =
  /** `unit`: right if the number is in that other unit. */
  { kind: 'right' | 'sign' | 'wrong' | 'missing' | 'unreadable' } | { kind: 'unit'; unit: string };

const TOLERANCE = 0.01;
const TOLERANCE_MAX = 0.05;

/** Half a unit of the last digit typed: "2,0" → 0,05; "4e5" → 50 000. */
function halfDigit(text: string): number {
  const [mantissa = '', exponent = '0'] = text.trim().toLowerCase().split('e');
  const decimals = mantissa.split(/[.,]/)[1]?.length ?? 0;
  return 0.5 * 10 ** (Number(exponent) - decimals);
}

/**
 * Largest size (SI) of the quantity among the problem's own numbers and results: what an answer of
 * 0, which has no size of its own, is measured against.
 */
export function scaleOf(
  scene: PhysicsScene,
  draft: Draft,
  answers: readonly Answer[],
  unit: string,
): number {
  const { dim, group } = getUnit(unit);
  const same = (u: string) => sameDimension(getUnit(u).dim, dim) && getUnit(u).group === group;
  const given = scene.params
    .filter((d) => draft.sources[d.key] === 'problem' && d.unit && same(d.unit))
    .map((d) => draft.params[d.key] ?? 0);
  const solved = answers.filter((a) => same(a.unit)).map((a) => a.value);
  return Math.max(0, ...[...given, ...solved].map(Math.abs));
}

/** Angles share the empty dimension with plain numbers and percentages but are never those. */
const isAngle = (unit: string) => unit === 'deg' || unit === 'rad';

/** What the text typed for `answer`, in the answer's own unit, is worth. */
export function checkTyped(text: string, answer: Answer, scale: number): Verdict {
  const verdict = judge(text, answer, scale);
  // "3.600" may be 3600 written as the app writes it: that reading counts when it fits better.
  if (verdict.kind === 'right' || !/^\s*[-−]?[1-9]\d{0,2}([.,]\d{3})+\s*$/.test(text))
    return verdict;
  const grouped = judge(text.replace(/[.,]/g, ''), answer, scale);
  return grouped.kind === 'right' || grouped.kind === 'sign' ? grouped : verdict;
}

function judge(text: string, answer: Answer, scale: number): Verdict {
  if (text.trim() === '') return { kind: 'missing' };
  const typed = parseField(text);
  if (Number.isNaN(typed)) return { kind: 'unreadable' };

  // A count of things (maxima, loops) is a whole number: 13,1 is not 13.
  if (answer.unit === '1' && Number.isInteger(answer.value)) {
    if (typed === answer.value) return { kind: 'right' };
    return { kind: typed === -answer.value ? 'sign' : 'wrong' };
  }
  if (Math.abs(answer.value) <= 1e-9 * scale) {
    const near = typed === 0 || Math.abs(toSI(typed, answer.unit)) < TOLERANCE * scale;
    return { kind: near ? 'right' : 'wrong' };
  }
  /** Relative gap to `want`, or null beyond the tolerance (the last factor is for round-off). */
  const gap = (want: number) => {
    const size = Math.abs(want);
    const tol = Math.min(TOLERANCE_MAX * size, Math.max(TOLERANCE * size, halfDigit(text)));
    return Math.abs(typed - want) <= tol * (1 + 1e-9) ? Math.abs(typed - want) / size : null;
  };
  const want = fromSI(answer.value, answer.unit);
  if (gap(want) !== null) return { kind: 'right' };
  if (gap(-want) !== null) return { kind: 'sign' };

  // The nearest one: 1,2 is 120 kPa in bar, but within a digit of it in atm too.
  const { dim, group } = getUnit(answer.unit);
  const other = unitsFor(dim, group)
    .filter((unit) => isAngle(unit) === isAngle(answer.unit))
    .map((unit) => ({ unit, gap: gap(fromSI(answer.value, unit)) }))
    .filter((u): u is { unit: string; gap: number } => u.gap !== null)
    .sort((a, b) => a.gap - b.gap)[0];
  return other ? { kind: 'unit', unit: other.unit } : { kind: 'wrong' };
}
