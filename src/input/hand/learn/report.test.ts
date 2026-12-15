import { describe, expect, test } from 'vitest';
import { hashLines, type EvaluationResult } from './evaluate';
import { anonymousSeed, generateGestureReport, serializePublicEvaluation } from './report';

describe('gesture report', () => {
  test('uses anonymous letters in Markdown and eval JSON', () => {
    const lines = ['synthetic session line'];
    const result: EvaluationResult = {
      verdict: 'synthetic',
      dataHash: hashLines(lines),
      planFile: 'docs/gesture-eval/plan-v1.md',
      planCommit: 'c'.repeat(40),
      adopted: { pose: true, motion: 'rule' },
      winner: { pose: 'pose.mlp.ts', motion: 'motion.rule' },
      mapping: { P7: 'A' },
      pose: [
        {
          name: 'pose.mlp.ts',
          people: {
            P7: {
              macroF1: 0.8,
              falsePerMinute: 0.5,
              pinchRecall: 0.9,
              confusion: [
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 1, 0],
                [0, 0, 0, 0, 0],
              ],
              minutes: 1,
              trueSupport: [],
            },
          },
        },
      ],
      motion: [],
      stability: [],
      handSideMacroF1: [],
      ruleChangeProposed: false,
      classifierMsPerFrame: 0,
      foldMeta: [],
      invalidSessionCount: 0,
    };
    const report = generateGestureReport(result);
    const evaluation = serializePublicEvaluation(result);
    const seed = anonymousSeed(lines);
    expect(report).toContain('| pose.mlp.ts | A |');
    expect(report).toContain('## Pose confusion matrices');
    expect(report).toContain('| open | 0 | 0 | 0 | 1 | 0 |');
    expect(evaluation).toContain('"A"');
    expect(`${report}${evaluation}`).not.toMatch(/P[1-9]/);
    expect(`${report}${evaluation}`).not.toContain(String(seed));
    expect(`${report}${evaluation}`).not.toContain(seed.toString(16));
    expect(evaluation).not.toContain('mapping');
  });
});
