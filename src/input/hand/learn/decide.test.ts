import { describe, expect, test } from 'vitest';
import { decide } from './decide';
import type { CandidateMetrics, PoseMetrics } from './metrics';
import { PLAN } from './testData';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
type Score = { f1: number; false?: number; recall?: number };

/** The same score for everybody, except what `e` changes for the fifth person. */
function pose(name: string, score: Score, e: Partial<Score> = {}): CandidateMetrics<PoseMetrics> {
  return {
    name,
    people: Object.fromEntries(
      LETTERS.map((letter) => {
        const own = { false: 1, recall: 0.8, ...score, ...(letter === 'E' ? e : {}) };
        return [
          letter,
          {
            macroF1: own.f1,
            falsePerMinute: own.false,
            pinchRecall: own.recall,
            confusion: [[1]],
            noHandFraction: 0,
            mainHand: [],
            otherHand: [],
          },
        ];
      }),
    ),
  };
}
const motion = (name: string, score: Score, e?: Partial<Score>): CandidateMetrics =>
  pose(name, { false: 0.5, ...score }, e);

const shipped = pose('pose.rules.shipped', { f1: 0.6 });
const tuned = pose('pose.rules.tuned', { f1: 0.6 });
const decidePose = (
  ts: CandidateMetrics<PoseMetrics>,
  torch: CandidateMetrics<PoseMetrics>,
  rules = tuned,
  today = shipped,
) =>
  decide(
    [today, rules, ts, torch],
    [
      motion('motion.rule', { f1: 0 }),
      motion('motion.logreg.ts', { f1: 0 }),
      motion('motion.gru.torch', { f1: 0 }),
    ],
    PLAN,
  );
const decideMotion = (rule: CandidateMetrics, logreg: CandidateMetrics, gru: CandidateMetrics) =>
  decide(
    [shipped, tuned, pose('pose.mlp.ts', { f1: 0 }), pose('pose.mlp.torch', { f1: 0 })],
    [rule, logreg, gru],
    PLAN,
  );

describe('pose decision', () => {
  test('adopts a model that clears every bar for every person', () => {
    const decision = decidePose(
      pose('pose.mlp.ts', { f1: 0.66, false: 1, recall: 0.781 }),
      pose('pose.mlp.torch', { f1: 0.66, false: 1.1 }),
    );
    expect(decision).toEqual({
      verdict: 'ĐÁNH GIÁ HOÀN TẤT',
      adopted: { pose: true, motion: false },
      winner: { pose: 'pose.mlp.ts', motion: false },
      ruleChangeProposed: false,
    });
  });

  test.each([
    ['macro-F1 gains less than 0.05', { f1: 0.649 }],
    ['there are more false presses', { false: 1.001 }],
    ['pinch recall drops more than 0.02', { recall: 0.779 }],
  ])('adopts nothing when, for one person only, %s', (_, e) => {
    const good = { f1: 0.66, false: 1, recall: 0.79 };
    const decision = decidePose(pose('pose.mlp.ts', good, e), pose('pose.mlp.torch', good, e));
    expect(decision.winner.pose).toBe(false);
    expect(decision.adopted.pose).toBe(false);
  });

  test('a model must also beat the rules in use today, not only the tuned ones', () => {
    // Tuned on other people, the rules came out worse (0.5) than the shipped ones (0.6).
    const worse = pose('pose.rules.tuned', { f1: 0.5 });
    const winner = (e: number) =>
      decidePose(
        pose('pose.mlp.ts', { f1: 0.66 }, { f1: e }),
        pose('pose.mlp.torch', { f1: 0.66 }, { f1: e }),
        worse,
      ).winner.pose;
    expect(winner(0.64)).toBe(false);
    expect(winner(0.66)).toBe('pose.mlp.ts');
  });

  test('a pose that somebody never showed is no pass: 0 is "not worse" than 0', () => {
    const rules = pose('pose.rules.tuned', { f1: 0.6 }, { recall: 0 });
    const models = ['pose.mlp.ts', 'pose.mlp.torch'].map((name) =>
      pose(name, { f1: 0.8 }, { recall: 0 }),
    );
    const today = pose('pose.rules.shipped', { f1: 0.6 }, { recall: 0 });
    const [ts, torch] = models;
    if (!ts || !torch) throw new Error('No models.');
    expect(decidePose(ts, torch, rules, today).winner.pose).toBe('pose.mlp.ts');
    for (const model of models) {
      const last = model.people.E;
      if (last) last.confusion = [[1], [0]];
    }
    expect(decidePose(ts, torch, rules, today).winner.pose).toBe(false);
  });

  test('a score exactly on a bar passes, whatever floating point makes of it', () => {
    // 0.8 - 0.75 and 0.65 + 0.05 both come out a hair too large.
    const close = decidePose(
      pose('pose.mlp.ts', { f1: 0.8 }),
      pose('pose.mlp.torch', { f1: 0.8 }, { f1: 0.75 }),
    );
    expect(close.winner.pose).toBe('pose.mlp.ts');
    const gain = decideMotion(
      motion('motion.rule', { f1: 0.65 }),
      motion('motion.logreg.ts', { f1: 0.7 }),
      motion('motion.gru.torch', { f1: 0.1 }),
    );
    expect(gain.winner.motion).toBe('motion.logreg.ts');
  });

  test('two trainers more than 0.05 apart for one person veto both models', () => {
    const apart = decidePose(
      pose('pose.mlp.ts', { f1: 0.8 }),
      pose('pose.mlp.torch', { f1: 0.8 }, { f1: 0.74 }),
    );
    expect(apart.verdict).toBe('HAI TRÌNH HUẤN LUYỆN LỆCH NHAU');
    expect(apart.winner.pose).toBe(false);
    const close = decidePose(
      pose('pose.mlp.ts', { f1: 0.8 }),
      pose('pose.mlp.torch', { f1: 0.8 }, { f1: 0.76 }),
    );
    expect(close.winner.pose).toBe('pose.mlp.ts');
  });

  test('the PyTorch model wins only when the simpler one fails or is beaten by the margin', () => {
    const ts = pose('pose.mlp.ts', { f1: 0.7 });
    const winner = (torch: CandidateMetrics<PoseMetrics>, simpler = ts) =>
      decidePose(simpler, torch).winner.pose;
    expect(winner(pose('pose.mlp.torch', { f1: 0.74 }))).toBe('pose.mlp.torch');
    expect(winner(pose('pose.mlp.torch', { f1: 0.74 }, { f1: 0.72 }))).toBe('pose.mlp.ts');
    expect(
      winner(pose('pose.mlp.torch', { f1: 0.7 }), pose('pose.mlp.ts', { f1: 0.7 }, { f1: 0.649 })),
    ).toBe(false);
    expect(
      winner(
        pose('pose.mlp.torch', { f1: 0.7 }, { f1: 0.66 }),
        pose('pose.mlp.ts', { f1: 0.7 }, { f1: 0.64 }),
      ),
    ).toBe('pose.mlp.torch');
  });

  test('a person missing from a candidate is a failure, not a pass', () => {
    const ts = pose('pose.mlp.ts', { f1: 0.8 });
    delete ts.people.E;
    expect(decidePose(ts, pose('pose.mlp.torch', { f1: 0.8 })).winner.pose).toBe(false);
    const torch = pose('pose.mlp.torch', { f1: 0.8 });
    delete torch.people.E;
    expect(decidePose(pose('pose.mlp.ts', { f1: 0.8 }), torch).winner.pose).toBe(false);
  });

  test('tuned rules that clear the pose bar are proposed, never adopted', () => {
    const none = [pose('pose.mlp.ts', { f1: 0 }), pose('pose.mlp.torch', { f1: 0 })] as const;
    const better = decidePose(...none, pose('pose.rules.tuned', { f1: 0.66 }));
    expect(better.ruleChangeProposed).toBe(true);
    expect(better.adopted.pose).toBe(false);
    const worseForOne = decidePose(...none, pose('pose.rules.tuned', { f1: 0.66 }, { f1: 0.6 }));
    expect(worseForOne.ruleChangeProposed).toBe(false);
  });
});

describe('motion decision', () => {
  const noLogreg = motion('motion.logreg.ts', { f1: 0.1 });
  const noGru = motion('motion.gru.torch', { f1: 0.1 });

  test('the rule is adopted when it meets the minimum and no model beats it', () => {
    const decision = decideMotion(motion('motion.rule', { f1: 0.7, false: 1 }), noLogreg, noGru);
    expect(decision.adopted.motion).toBe('rule');
    expect(decision.winner.motion).toBe('motion.rule');
  });

  test('a model is adopted when it clears every bar', () => {
    const decision = decideMotion(
      motion('motion.rule', { f1: 0.6 }),
      motion('motion.logreg.ts', { f1: 0.7, false: 1 }),
      noGru,
    );
    expect(decision.adopted.motion).toBe('model');
    expect(decision.winner.motion).toBe('motion.logreg.ts');
  });

  test.each([
    ['macro-F1 under 0.7', { f1: 0.699 }, {}],
    ['more than one false trigger a minute', { false: 1.001 }, {}],
    ['less than 0.05 over the rule', {}, { f1: 0.67 }],
  ])('a model fails with, for one person only, %s', (_, e, ruleE) => {
    const decision = decideMotion(
      motion('motion.rule', { f1: 0.6 }, ruleE),
      motion('motion.logreg.ts', { f1: 0.71 }, e),
      noGru,
    );
    expect(decision.adopted.motion).toBe(false);
  });

  test.each([
    ['macro-F1 under 0.7', { f1: 0.699 }],
    ['more than one false trigger a minute', { false: 1.001 }],
  ])('the rule fails with, for one person only, %s', (_, e) => {
    const rule = motion('motion.rule', { f1: 0.75 }, e);
    expect(decideMotion(rule, noLogreg, noGru).adopted.motion).toBe(false);
  });

  test('a model must have no more false triggers than a rule that passed', () => {
    const rule = motion('motion.rule', { f1: 0.75, false: 0.4 });
    const winner = (falsePerMinute: number) =>
      decideMotion(rule, motion('motion.logreg.ts', { f1: 0.85, false: falsePerMinute }), noGru)
        .winner.motion;
    expect(winner(0.4)).toBe('motion.logreg.ts');
    expect(winner(0.41)).toBe('motion.rule');
  });

  test('the GRU replaces the simpler model only by 0.03 for everybody', () => {
    const rule = motion('motion.rule', { f1: 0.6 });
    const logreg = motion('motion.logreg.ts', { f1: 0.75 });
    const winner = (gru: CandidateMetrics) => decideMotion(rule, logreg, gru).winner.motion;
    expect(winner(motion('motion.gru.torch', { f1: 0.79 }))).toBe('motion.gru.torch');
    expect(winner(motion('motion.gru.torch', { f1: 0.79 }, { f1: 0.77 }))).toBe('motion.logreg.ts');
  });
});

test('a registered candidate without scores stops the decision', () => {
  expect(() => decide([shipped, tuned], [], PLAN)).toThrow('not scored');
});
