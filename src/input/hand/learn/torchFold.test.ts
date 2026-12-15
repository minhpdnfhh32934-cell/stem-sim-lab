import { describe, expect, it } from 'vitest';
import { rng } from '../../../biology/genetics/stats';
import { loadTorchExport } from './torchFold';
import type { FoldMeta } from './folds';

const meta: FoldMeta = {
  format: 'simlab-gesture-features',
  featureVersion: 1,
  fold: 2,
  featuresHash: 'fold-hash',
  dataHash: 'data-hash',
  planCommit: 'plan-commit',
  pose: { n: 8, d: 65, classes: 5, classWeights: [1, 1, 1, 1, 1] },
  motion17: { n: 8, d: 17, classes: 6, classWeights: [1, 1, 1, 1, 1, 1] },
  motionSeq: { n: 8, steps: 11, d: 8, classes: 6, classWeights: [1, 1, 1, 1, 1, 1] },
};

// Random weights, and the probabilities from a second forward pass written for this test only.
const random = rng(3);
const vector = (n: number) => Array.from({ length: n }, () => random() * 2 - 1);
const matrix = (rows: number, columns: number) =>
  Array.from({ length: rows }, () => vector(columns));
const at = (values: number[], i: number) => values[i] ?? Number.NaN;
const linear = (W: number[][], b: number[], x: number[]) =>
  W.map((row, r) => row.reduce((sum, w, i) => sum + w * at(x, i), at(b, r)));
const softmax = (z: number[]) => {
  const e = z.map(Math.exp);
  const total = e.reduce((sum, v) => sum + v, 0);
  return e.map((v) => v / total);
};
const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));

const poseWeights = { W1: matrix(32, 65), b1: vector(32), W2: matrix(5, 32), b2: vector(5) };
const poseRows = matrix(8, 65);
const poseProbs = poseRows.map((x) =>
  softmax(
    linear(
      poseWeights.W2,
      poseWeights.b2,
      linear(poseWeights.W1, poseWeights.b1, x).map((v) => Math.tanh(v)),
    ),
  ),
);
const gruWeights = {
  Wih: matrix(48, 8),
  Whh: matrix(48, 16),
  bih: vector(48),
  bhh: vector(48),
  Wo: matrix(6, 16),
  bo: vector(6),
};
const gruRows = matrix(8, 88);
const gruProbs = gruRows.map((sequence) => {
  let h = new Array<number>(16).fill(0);
  for (let step = 0; step < 11; step++) {
    const i = linear(gruWeights.Wih, gruWeights.bih, sequence.slice(step * 8, step * 8 + 8));
    const q = linear(gruWeights.Whh, gruWeights.bhh, h);
    h = h.map((old, u) => {
      const reset = sigmoid(at(i, u) + at(q, u));
      const update = sigmoid(at(i, 16 + u) + at(q, 16 + u));
      const next = Math.tanh(at(i, 32 + u) + reset * at(q, 32 + u));
      return (1 - update) * next + update * old;
    });
  }
  return softmax(linear(gruWeights.Wo, gruWeights.bo, h));
});

const common = {
  format: 'simlab-gesture-torch',
  version: 1,
  fold: 2,
  seed: 1,
  featuresHash: 'fold-hash',
  featureVersion: 1,
  torch: '2.14.1+cu130',
  device: 'NVIDIA RTX 5060',
  trainLoss: 0.2,
};
const poseExport = (overrides: Record<string, unknown> = {}) => ({
  ...common,
  candidate: 'pose-mlp',
  epochs: 400,
  weights: poseWeights,
  golden: { x: poseRows, probs: poseProbs },
  ...overrides,
});
const gruExport = (overrides: Record<string, unknown> = {}) => ({
  ...common,
  candidate: 'motion-gru',
  epochs: 300,
  weights: gruWeights,
  golden: { x: gruRows, probs: gruProbs },
  ...overrides,
});
const loadPose = (json: unknown) => loadTorchExport(json, meta, poseRows);
const loadGru = (json: unknown) => loadTorchExport(json, meta, gruRows);

describe('torch fold export loader', () => {
  it('accepts pose and GRU exports that match TS inference, weights unchanged', () => {
    expect(loadPose(poseExport()).weights).toEqual(poseWeights);
    expect(loadGru(gruExport()).weights).toEqual(gruWeights);
  });

  it('refuses a version or device that is more than one: both are printed', () => {
    for (const changed of [
      { torch: 'P3' },
      { torch: '2.14.1 D:/data/P3' },
      { torch: '2.14.1+P3' },
      { torch: '2.14.1+cu130_P3' },
      { device: 'cuda' },
      { device: 'NVIDIA RTX 5060 (P3)' },
      { device: 'NVIDIA RTX 5060 D:/data/P3' },
    ]) {
      expect(() => loadPose(poseExport(changed))).toThrow('training metadata is invalid');
    }
  });

  it('refuses a wrong weight shape or non-finite weight', () => {
    const { W1, b1 } = poseWeights;
    for (const wrong of [{ W1: W1.slice(1) }, { b1: [Number.NaN, ...b1.slice(1)] }]) {
      expect(() => loadPose(poseExport({ weights: { ...poseWeights, ...wrong } }))).toThrow(
        'pose MLP weights have invalid shapes or values.',
      );
    }
    for (const name of ['Wih', 'Whh', 'bih', 'bhh', 'Wo', 'bo'] as const) {
      const weights = { ...gruWeights, [name]: gruWeights[name].slice(1) };
      expect(() => loadGru(gruExport({ weights }))).toThrow(
        'motion GRU weights have invalid shapes or values.',
      );
    }
  });

  it.each([
    { format: 'other' },
    { version: 2 },
    { fold: 1 },
    { seed: 0 },
    { seed: 1.5 },
    { featuresHash: 'stale' },
    { featureVersion: 2 },
  ])('refuses %o', (wrong) => {
    expect(() => loadPose(poseExport(wrong))).toThrow(
      'format, fold, seed, feature hash, or training metadata is invalid.',
    );
  });

  it('refuses another schedule, an unknown candidate and golden rows of another shape', () => {
    expect(() => loadPose(poseExport({ epochs: 399 }))).toThrow('epoch count');
    expect(() => loadPose(poseExport({ candidate: 'pose-cnn' }))).toThrow('candidate is unknown');
    for (const x of [[], poseRows.slice(1), poseRows.map((row) => row.slice(1))]) {
      expect(() => loadPose(poseExport({ golden: { x, probs: poseProbs } }))).toThrow(
        'golden shapes or values are invalid.',
      );
    }
  });

  it('refuses a probability that is 2e-6 off in the last golden row', () => {
    const nudge = (probs: number[][]) =>
      probs.map((row, r) =>
        row.map((p, i) => (r < 7 ? p : i === 1 ? p + 2e-6 : i === 2 ? p - 2e-6 : p)),
      );
    const message = 'golden probabilities do not match the TypeScript inference path.';
    expect(() =>
      loadPose(poseExport({ golden: { x: poseRows, probs: nudge(poseProbs) } })),
    ).toThrow(message);
    expect(() => loadGru(gruExport({ golden: { x: gruRows, probs: nudge(gruProbs) } }))).toThrow(
      message,
    );
  });

  it('refuses an export that agrees with itself but not with the rows of the fold', () => {
    const message = 'golden inputs are not the first training rows of this fold.';
    const other = [...poseRows.slice(0, 7), vector(65)];
    expect(() => loadTorchExport(poseExport(), meta, other)).toThrow(message);
    expect(() => loadTorchExport(gruExport(), meta, gruRows.slice(0, 7))).toThrow(message);
  });
});
