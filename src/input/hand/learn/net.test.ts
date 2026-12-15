import { describe, expect, it } from 'vitest';
import { rng } from '../../../biology/genetics/stats';
import { handFeatures } from '../features';
import { makeFistHand, makeOpenHand, makePinchedHand, makePointingHand } from '../testing';
import { initializeNet, netLossAndGradients, netProbs, trainNet, type DenseNetModel } from './net';

function argmax(values: ArrayLike<number>): number {
  let index = 0;
  for (let candidate = 1; candidate < values.length; candidate++) {
    if (
      (values[candidate] ?? Number.NEGATIVE_INFINITY) > (values[index] ?? Number.NEGATIVE_INFINITY)
    ) {
      index = candidate;
    }
  }
  return index;
}

describe('gesture dense trainer', () => {
  it('matches finite-difference gradients for a 4 to 3 to 2 network', () => {
    const model: DenseNetModel = {
      hidden: 3,
      inputSize: 4,
      classes: 2,
      W1: [
        [0.12, -0.08, 0.21, 0.05],
        [-0.17, 0.09, 0.04, -0.11],
        [0.03, 0.16, -0.07, 0.14],
      ],
      b1: [0.04, -0.03, 0.02],
      W2: [
        [0.18, -0.13, 0.07],
        [-0.09, 0.15, -0.2],
      ],
      b2: [0.01, -0.02],
    };
    const x = [
      [0.2, -0.4, 0.7, 0.1],
      [-0.3, 0.6, 0.2, -0.5],
      [0.8, 0.1, -0.2, 0.3],
    ];
    const y = [0, 1, 0];
    const classWeights = [1.4, 0.6];
    const l2 = 0.17;
    const analytic = netLossAndGradients(x, y, model, classWeights, l2);
    const epsilon = 1e-6;
    const pairs: { values: number[]; derivatives: number[] }[] = [
      ...model.W1.map((row, index) => ({
        values: row,
        derivatives: analytic.gradients.W1[index] ?? [],
      })),
      { values: model.b1, derivatives: analytic.gradients.b1 },
      ...model.W2.map((row, index) => ({
        values: row,
        derivatives: analytic.gradients.W2[index] ?? [],
      })),
      { values: model.b2, derivatives: analytic.gradients.b2 },
    ];
    const errors: number[] = [];

    for (const pair of pairs) {
      for (let index = 0; index < pair.values.length; index++) {
        const original = pair.values[index];
        if (original === undefined) throw new Error('Expected a finite-difference parameter.');
        pair.values[index] = original + epsilon;
        const plus = netLossAndGradients(x, y, model, classWeights, l2).loss;
        pair.values[index] = original - epsilon;
        const minus = netLossAndGradients(x, y, model, classWeights, l2).loss;
        pair.values[index] = original;
        const numerical = (plus - minus) / (2 * epsilon);
        const expected = pair.derivatives[index] ?? 0;
        errors.push(
          Math.abs(numerical - expected) / Math.max(1e-8, Math.abs(numerical), Math.abs(expected)),
        );
      }
    }

    expect(Math.max(...errors)).toBeLessThan(1e-6);
  });

  it('uses the seed for Xavier weights and starts biases at zero', () => {
    const first = initializeNet(2, 2, 32, 17);
    const same = initializeNet(2, 2, 32, 17);
    const different = initializeNet(2, 2, 32, 18);

    expect(first.W1).toEqual(same.W1);
    expect(first.W2).toEqual(same.W2);
    expect(first.W1).not.toEqual(different.W1);
    expect(first.b1.every((value) => value === 0)).toBe(true);
    expect(first.b2.every((value) => value === 0)).toBe(true);
    const firstRandom = rng(17)();
    const expectedFirstWeight = (firstRandom * 2 - 1) * Math.sqrt(6 / (32 + 2));
    expect(first.W1[0]?.[0]).toBeCloseTo(expectedFirstWeight, 15);
  });

  it.each([0, 32] as const)('trains like a reference Adam, hidden %i', (hidden) => {
    const x = [
      [1, -2],
      [0.5, 3],
      [-1, 0.2],
    ];
    const y = [0, 1, 1];
    const classWeights = [1.5, 0.5];
    const [lr, l2, epochs, seed] = [0.03, 0.1, 5, 7];
    const trained = trainNet({ x, y, hidden, lr, l2, epochs, seed, classWeights });

    const model = initializeNet(2, 2, hidden, seed);
    const parameters = [...model.W1, model.b1, ...model.W2, model.b2];
    const m = parameters.map((p) => p.map(() => 0));
    const v = parameters.map((p) => p.map(() => 0));
    const at = (rows: number[][], r: number, c: number) => rows[r]?.[c] ?? Number.NaN;
    for (let t = 1; t <= epochs; t++) {
      const { W1, b1, W2, b2 } = netLossAndGradients(x, y, model, classWeights, l2).gradients;
      const gradients = [...W1, b1, ...W2, b2];
      parameters.forEach((p, r) => {
        const [mr, vr] = [m[r] ?? [], v[r] ?? []];
        p.forEach((value, c) => {
          const g = at(gradients, r, c);
          mr[c] = 0.9 * at(m, r, c) + 0.1 * g;
          vr[c] = 0.999 * at(v, r, c) + 0.001 * g * g;
          const step = mr[c] / (1 - 0.9 ** t) / (Math.sqrt(vr[c] / (1 - 0.999 ** t)) + 1e-8);
          p[c] = value - lr * step;
        });
      });
    }
    const { W1, b1, W2, b2 } = trained.model;
    const got = [...W1, b1, ...W2, b2].flat();
    const expected = parameters.flat();
    expect(got).toHaveLength(expected.length);
    expect(Math.max(...got.map((value, i) => Math.abs(value - (expected[i] ?? NaN))))).toBeLessThan(
      1e-12,
    );
    expect(trained.loss).toBeCloseTo(netLossAndGradients(x, y, model, classWeights, l2).loss, 12);
  });

  it('gives the probabilities computed by hand, also for large logits', () => {
    const small: DenseNetModel = {
      hidden: 1,
      inputSize: 1,
      classes: 2,
      W1: [[1]],
      b1: [0],
      W2: [[1], [0]],
      b2: [0, 0],
    };
    expect(netProbs([2], small)[0]).toBeCloseTo(1 / (1 + Math.exp(-Math.tanh(2))), 12);
    const large: DenseNetModel = {
      hidden: 0,
      inputSize: 1,
      classes: 2,
      W1: [[1000], [999]],
      b1: [0, 0],
      W2: [],
      b2: [],
    };
    expect(netProbs([1], large)[0]).toBeCloseTo(1 / (1 + Math.exp(-1)), 12);
  });

  it('classifies jittered synthetic open, fist, point and pinch hands', () => {
    const random = rng(91);
    const examples = [
      { hand: makePinchedHand(), label: 0 },
      { hand: makeFistHand(), label: 1 },
      { hand: makePointingHand(), label: 2 },
      { hand: makeOpenHand(), label: 3 },
    ];
    const x: Float64Array[] = [];
    const y: number[] = [];
    for (const example of examples) {
      const base = handFeatures(example.hand.world, example.hand.handedness);
      if (!base) throw new Error('Synthetic hands must have valid features.');
      for (let copy = 0; copy < 32; copy++) {
        const jittered = Float64Array.from(base);
        for (let index = 0; index < 60; index++) {
          jittered[index] = (jittered[index] ?? 0) + (random() - 0.5) * 0.04;
        }
        x.push(jittered);
        y.push(example.label);
      }
    }
    const trained = trainNet({
      x,
      y,
      hidden: 32,
      lr: 0.01,
      l2: 0.001,
      epochs: 400,
      seed: 1,
      classWeights: [1, 1, 1, 1],
    });
    const correct = x.reduce(
      (count, row, index) => count + (argmax(netProbs(row, trained.model)) === y[index] ? 1 : 0),
      0,
    );

    expect(correct / x.length).toBeGreaterThanOrEqual(0.95);
  });

  it('fits a linearly separable logistic regression set', () => {
    const x = [[-2], [-1], [-0.5], [0.5], [1], [2]];
    const y = [0, 0, 0, 1, 1, 1];
    const trained = trainNet({
      x,
      y,
      hidden: 0,
      lr: 0.05,
      l2: 0.001,
      epochs: 300,
      seed: 1,
      classWeights: [1, 1],
    });

    expect(x.every((row, index) => argmax(netProbs(row, trained.model)) === y[index])).toBe(true);
  });

  it('computes weighted cross entropy divided by n and regularizes weights only', () => {
    const model: DenseNetModel = {
      hidden: 0,
      inputSize: 2,
      classes: 2,
      W1: [
        [0.2, -0.1],
        [-0.2, 0.1],
      ],
      b1: [0.3, -0.3],
      W2: [],
      b2: [],
    };
    const loss = netLossAndGradients(
      [
        [1, -1],
        [-1, 1],
      ],
      [0, 1],
      model,
      [2, 1],
      0.2,
    ).loss;
    const expected = (2 * Math.log(1 + Math.exp(-1.2)) + Math.log(2)) / 2 + 0.01;

    expect(loss).toBeCloseTo(expected, 12);
  });
});
