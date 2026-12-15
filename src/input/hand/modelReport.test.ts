import { describe, expect, test } from 'vitest';

const models = import.meta.glob<string>('../../../data/gesture_model.json', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const reports = import.meta.glob<string>('../../../docs/GESTURE_EVAL.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

describe('generated gesture model report tie', () => {
  test('model and generated report share the registered evaluation decision', () => {
    const modelText = Object.values(models)[0];
    if (modelText === undefined) {
      expect(Object.keys(models)).toHaveLength(0);
      return;
    }
    const model = JSON.parse(modelText) as {
      planCommit: string;
      dataHash: string;
      adopted: unknown;
      pose: { trainer: string } | null;
      motion: { kind: string; trainer?: string } | null;
    };
    const reportText = Object.values(reports)[0];
    expect(reportText).toBeDefined();
    const block = /```json\s*([\s\S]*?)```/.exec(reportText ?? '')?.[1];
    expect(block).toBeDefined();
    const decision = JSON.parse(block ?? '') as {
      planCommit: string;
      dataHash: string;
      adopted: unknown;
      winner: unknown;
    };
    expect(decision.planCommit).toBe(model.planCommit);
    expect(decision.dataHash).toBe(model.dataHash);
    expect(decision.adopted).toEqual(model.adopted);
    const { pose, motion } = model;
    expect(decision.winner).toEqual({
      pose: pose ? `pose.mlp.${pose.trainer}` : false,
      motion: motion ? ['motion', motion.kind, motion.trainer].filter(Boolean).join('.') : false,
    });
  });
});
