import { describe, expect, test } from 'vitest';
import type { EvaluationResult } from './evaluate';
import type { PoseMetrics } from './metrics';
import { decisionBlock, decisionIn, generateGestureReport } from './report';

const confusion = [
  [30, 0, 0, 10, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 7, 0, 0],
  [0, 0, 0, 1, 2],
  [0, 0, 0, 0, 5],
];
const score = (macroF1: number): PoseMetrics => ({
  macroF1,
  falsePerMinute: 0.2467,
  confusion,
  pinchRecall: 0.75,
  noHandFraction: 0.125,
  mainHand: confusion,
  otherHand: confusion,
});

const ruleScore = (hits: number) => ({
  macroF1: 0.7,
  falsePerMinute: 1,
  confusion: [[hits, 0, 0, 0, 0, 20 - hits]],
  mainHand: [],
  otherHand: [],
});

const result: EvaluationResult = {
  verdict: 'synthetic',
  dataHash: 'd'.repeat(64),
  planFile: 'docs/gesture-eval/plan-v1.md',
  planCommit: 'c'.repeat(40),
  adopted: { pose: true, motion: 'rule' },
  winner: { pose: 'pose.mlp.ts', motion: 'motion.rule' },
  ruleChangeProposed: false,
  pose: [{ name: 'pose.mlp.ts', people: { A: score(0.8), B: score(0.9) } }],
  motion: [{ name: 'motion.rule', people: { A: ruleScore(19), B: ruleScore(11) } }],
  stability: [{ name: 'pose.mlp.ts.seed2', people: { A: score(0.79) } }],
  handSideMacroF1: [{ candidate: 'pose.mlp.ts', mainHand: 0.85, otherHand: 0.65 }],
  classifierMsPerFrame: { pose: 0.0123, motion: 0.0456 },
  latencyMedianMs: { A: 31, B: 47 },
};
const run = { invalidSessions: 2, runtimeSeconds: 61.6 };

describe('gesture report', () => {
  const report = generateGestureReport(result, run);

  test('shows the scores, the run and the decision', () => {
    for (const line of [
      'Verdict: synthetic.',
      '- Invalid sessions left out: 2',
      '- Run time: 62 s',
      '| pose.mlp.ts | A | 0.80 | ≤ 1 | 0.75 | 0.13 |',
      '| motion.rule | A | 0.70 | ≤ 1 | — | — |',
      '| pose.mlp.ts.seed2 | A | 0.79 | ≤ 1 | 0.75 | 0.13 |',
      '| pose.mlp.ts | 0.850 | 0.650 |',
      'pose 0.0123 ms a frame, motion 0.0456 ms a frame',
      '- The tuned pinch rules do not clear the pose bar',
    ]) {
      expect(report).toContain(line);
    }
    expect(generateGestureReport({ ...result, ruleChangeProposed: true }, run)).toContain(
      'a separate change to `gestures.ts` is proposed',
    );
  });

  test('confusions are shares of a row, never the counts that tell what somebody recorded', () => {
    expect(report).toContain('| pinch | 0.75 | 0.00 | 0.00 | 0.25 | 0.00 |');
    expect(report).toContain('| grab | — | — | — | — | — |');
    expect(report).toContain('| open | 0.00 | 0.00 | 0.00 | 0.33 | 0.67 |');
    expect(report).not.toMatch(/\| (30|10|7) \|/);
  });

  test('motion confusions are pooled: the shares of few takes would tell how many there were', () => {
    expect(report).toContain('### motion.rule · everybody');
    expect(report).not.toMatch(/### motion\.rule · [A-E]\n/);
    const [, pooled = ''] = report.split('### motion.rule · everybody');
    expect(pooled).toMatch(/\| 0\.75 \| 0\.00 \| 0\.00 \| 0\.00 \| 0\.00 \| 0\.25 \|/);
  });

  test('pose confusions are pooled: an empty row would show who skipped a pose', () => {
    expect(report).toContain('### pose.mlp.ts · everybody');
    expect(report).not.toMatch(/### .* · [A-E]\n/);
  });

  test('false events are whole numbers rounded up, so that a bar of 1 a minute can be read', () => {
    const rows = [0, 0.08, 1, 1.01].map((falsePerMinute) => {
      const people = { A: { ...score(0.8), falsePerMinute } };
      const text = generateGestureReport({ ...result, pose: [{ name: 'p', people }] }, run);
      return /\| p \| A \| 0\.80 \| ([^|]+) \|/.exec(text)?.[1];
    });
    expect(rows).toEqual(['0', '≤ 1', '≤ 1', '≤ 2']);
  });

  test('a decision that differs from what the report shows is refused', () => {
    expect(decisionIn(report)).toMatchObject({ winner: result.winner });
    expect(decisionIn(report.replaceAll('\n', '\r\n'))).toMatchObject({ winner: result.winner });
    const none = generateGestureReport({ ...result, winner: { pose: false, motion: false } }, run);
    const swapped = none.replace('"pose": false', '"pose": "pose.mlp.ts"');
    expect(swapped).not.toBe(none);
    expect(() => decisionIn(swapped)).toThrow('other winners');
    const shown = `- Pose: ${String(result.winner.pose)}\n- Motion: ${String(result.winner.motion)}\n`;
    const hidden = report.replace(shown, `- Pose: none\n- Motion: none\n<!--\n${shown}-->\n`);
    expect(hidden).not.toBe(report);
    expect(() => decisionIn(hidden)).toThrow('other winners');
    const twice = `<!--\n## Result\n\n${shown}-->\n${hidden}`;
    expect(() => decisionIn(twice)).toThrow('other winners');
    const block = `\`\`\`json\n${decisionBlock(result)}\n\`\`\`\n`;
    for (const changed of [block + report, report + block, `${report}more\n`, '']) {
      expect(() => decisionIn(changed)).toThrow('its one decision');
    }
  });

  test('latency a person is for the console only', () => {
    expect(report).not.toMatch(/latency/i);
    expect(report).not.toMatch(/\b(31|47)\b/);
  });

  test('without enough data it claims no result', () => {
    const empty = generateGestureReport(
      { ...result, pose: [], motion: [], stability: [], handSideMacroF1: [] },
      run,
    );
    expect(empty).toContain('Verdict: synthetic.');
    expect(empty).toContain(decisionBlock(result));
    expect(empty).not.toMatch(/Macro-F1|ms a frame|pinch rules|## Pose|## Stability/);
  });

  test('ends with the decision that the export and the shipped model must agree with', () => {
    const block = /```json\n([\s\S]*?)\n```/.exec(report)?.[1];
    expect(block).toBe(decisionBlock(result));
    expect(JSON.parse(block ?? '')).toEqual({
      planFile: result.planFile,
      planCommit: result.planCommit,
      dataHash: result.dataHash,
      adopted: result.adopted,
      winner: result.winner,
    });
  });
});
