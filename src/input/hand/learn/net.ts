import { rng } from '../../../biology/genetics/stats';

export interface DenseNetModel {
  hidden: number;
  inputSize: number;
  classes: number;
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
}

export interface DenseNetGradients {
  W1: number[][];
  b1: number[];
  W2: number[][];
  b2: number[];
}

export interface NetLossAndGradients {
  loss: number;
  gradients: DenseNetGradients;
}

export interface TrainNetOptions {
  x: readonly ArrayLike<number>[];
  y: readonly number[];
  hidden: 0 | 32;
  lr: number;
  l2: number;
  epochs: number;
  seed: number;
  classWeights: readonly number[];
}

export interface TrainNetResult {
  model: DenseNetModel;
  loss: number;
}

const ADAM_BETA_1 = 0.9;
const ADAM_BETA_2 = 0.999;
const ADAM_EPSILON = 1e-8;

function zeros(rows: number, columns: number): number[][] {
  return Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
}

function matrix(rows: number, columns: number, random: () => number): number[][] {
  const bound = Math.sqrt(6 / (rows + columns));
  return Array.from({ length: rows }, () =>
    Array.from({ length: columns }, () => (random() * 2 - 1) * bound),
  );
}

function assertFiniteMatrix(
  values: readonly ArrayLike<number>[],
  columns: number,
  name: string,
): void {
  if (values.length === 0) throw new RangeError(`${name} must contain at least one row.`);
  for (const row of values) {
    if (row.length !== columns) throw new RangeError(`${name} rows must have equal length.`);
    for (let column = 0; column < columns; column++) {
      const value = row[column];
      if (value === undefined || !Number.isFinite(value)) {
        throw new RangeError(`${name} values must be finite.`);
      }
    }
  }
}

function validateModel(model: DenseNetModel): void {
  if (
    !Number.isInteger(model.inputSize) ||
    model.inputSize < 1 ||
    !Number.isInteger(model.classes) ||
    model.classes < 2
  ) {
    throw new RangeError('Network dimensions are invalid.');
  }
  const hiddenSize = model.hidden;
  if (!Number.isInteger(hiddenSize) || hiddenSize < 0) {
    throw new RangeError('Network hidden size is invalid.');
  }
  if (hiddenSize === 0) {
    assertFiniteMatrix(model.W1, model.inputSize, 'W1');
    if (model.W1.length !== model.classes || model.b1.length !== model.classes) {
      throw new RangeError('Linear network parameter shapes do not match.');
    }
    if (model.W2.length !== 0 || model.b2.length !== 0) {
      throw new RangeError('Linear network must not have a second layer.');
    }
  } else {
    assertFiniteMatrix(model.W1, model.inputSize, 'W1');
    assertFiniteMatrix(model.W2, hiddenSize, 'W2');
    if (
      model.W1.length !== hiddenSize ||
      model.b1.length !== hiddenSize ||
      model.W2.length !== model.classes ||
      model.b2.length !== model.classes
    ) {
      throw new RangeError('Network parameter shapes do not match.');
    }
  }
  for (const value of [...model.b1, ...model.b2]) {
    if (!Number.isFinite(value)) throw new RangeError('Network biases must be finite.');
  }
}

function softmax(logits: ArrayLike<number>): Float64Array {
  if (logits.length === 0) throw new RangeError('Network must have at least one output.');
  let max = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < logits.length; index++) {
    const value = logits[index];
    if (value === undefined || !Number.isFinite(value)) {
      throw new RangeError('Network logits must be finite.');
    }
    max = Math.max(max, value);
  }
  const probabilities = new Float64Array(logits.length);
  let total = 0;
  for (let index = 0; index < logits.length; index++) {
    const probability = Math.exp((logits[index] ?? max) - max);
    probabilities[index] = probability;
    total += probability;
  }
  for (let index = 0; index < probabilities.length; index++) {
    probabilities[index] = (probabilities[index] ?? 0) / total;
  }
  return probabilities;
}

function logSumExp(logits: ArrayLike<number>): number {
  let maximum = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < logits.length; index++) {
    const value = logits[index];
    if (value === undefined || !Number.isFinite(value)) {
      throw new RangeError('Network logits must be finite.');
    }
    maximum = Math.max(maximum, value);
  }
  let total = 0;
  for (let index = 0; index < logits.length; index++) {
    total += Math.exp((logits[index] ?? maximum) - maximum);
  }
  return maximum + Math.log(total);
}

function matrixVector(
  weights: readonly (readonly number[])[],
  input: ArrayLike<number>,
  bias: readonly number[],
): Float64Array {
  const result = new Float64Array(weights.length);
  for (let row = 0; row < weights.length; row++) {
    const values = weights[row];
    if (!values) throw new RangeError('Network matrix has a missing row.');
    let sum = bias[row] ?? 0;
    for (let column = 0; column < input.length; column++) {
      sum += (values[column] ?? 0) * (input[column] ?? 0);
    }
    result[row] = sum;
  }
  return result;
}

export function netProbs(input: ArrayLike<number>, model: DenseNetModel): Float64Array {
  validateModel(model);
  if (input.length !== model.inputSize)
    throw new RangeError('Network input length does not match.');
  for (let index = 0; index < input.length; index++) {
    if (!Number.isFinite(input[index])) throw new RangeError('Network inputs must be finite.');
  }
  if (model.hidden === 0) return softmax(matrixVector(model.W1, input, model.b1));
  const hidden = matrixVector(model.W1, input, model.b1);
  for (let index = 0; index < hidden.length; index++) {
    hidden[index] = Math.tanh(hidden[index] ?? 0);
  }
  return softmax(matrixVector(model.W2, hidden, model.b2));
}

function validateTrainingData(
  x: readonly ArrayLike<number>[],
  y: readonly number[],
  classWeights: readonly number[],
): number {
  if (x.length === 0 || x.length !== y.length) {
    throw new RangeError('Training inputs and labels must have the same non-zero length.');
  }
  const inputSize = x[0]?.length ?? 0;
  if (!Number.isInteger(inputSize) || inputSize < 1) {
    throw new RangeError('Training inputs must have at least one feature.');
  }
  assertFiniteMatrix(x, inputSize, 'Training inputs');
  if (
    classWeights.length < 2 ||
    classWeights.some((weight) => !Number.isFinite(weight) || weight <= 0)
  ) {
    throw new RangeError('Class weights must be finite positive values.');
  }
  for (const label of y) {
    if (!Number.isInteger(label) || label < 0 || label >= classWeights.length) {
      throw new RangeError('Training labels must be valid class indexes.');
    }
  }
  return inputSize;
}

function createGradients(model: DenseNetModel): DenseNetGradients {
  return {
    W1: zeros(model.W1.length, model.inputSize),
    b1: new Array<number>(model.b1.length).fill(0),
    W2: zeros(model.W2.length, model.hidden),
    b2: new Array<number>(model.b2.length).fill(0),
  };
}

export function initializeNet(
  inputSize: number,
  classes: number,
  hidden: 0 | 32,
  seed: number,
): DenseNetModel {
  if (
    !Number.isInteger(inputSize) ||
    inputSize < 1 ||
    !Number.isInteger(classes) ||
    classes < 2 ||
    !Number.isInteger(seed)
  ) {
    throw new RangeError('Network initialization dimensions or seed are invalid.');
  }
  const random = rng(seed);
  return hidden === 0
    ? {
        hidden: 0,
        inputSize,
        classes,
        W1: matrix(classes, inputSize, random),
        b1: new Array<number>(classes).fill(0),
        W2: [],
        b2: [],
      }
    : {
        hidden: 32,
        inputSize,
        classes,
        W1: matrix(32, inputSize, random),
        b1: new Array<number>(32).fill(0),
        W2: matrix(classes, 32, random),
        b2: new Array<number>(classes).fill(0),
      };
}

export function netLossAndGradients(
  x: readonly ArrayLike<number>[],
  y: readonly number[],
  model: DenseNetModel,
  classWeights: readonly number[],
  l2: number,
): NetLossAndGradients {
  validateModel(model);
  const inputSize = validateTrainingData(x, y, classWeights);
  if (inputSize !== model.inputSize || classWeights.length !== model.classes) {
    throw new RangeError('Training data and network dimensions do not match.');
  }
  if (!Number.isFinite(l2) || l2 < 0) throw new RangeError('L2 must be finite and non-negative.');

  const gradients = createGradients(model);
  let crossEntropy = 0;
  for (let sample = 0; sample < x.length; sample++) {
    const input = x[sample];
    const label = y[sample];
    if (!input || label === undefined) throw new RangeError('Training row is missing.');
    const hidden = model.hidden === 0 ? null : matrixVector(model.W1, input, model.b1);
    if (hidden) {
      for (let unit = 0; unit < hidden.length; unit++) {
        hidden[unit] = Math.tanh(hidden[unit] ?? 0);
      }
    }
    const logits =
      model.hidden === 0
        ? matrixVector(model.W1, input, model.b1)
        : matrixVector(model.W2, hidden ?? [], model.b2);
    const probabilities = softmax(logits);
    crossEntropy +=
      (classWeights[label] ?? 0) * (logSumExp(logits) - (logits[label] ?? Number.NaN));
    const scale = (classWeights[label] ?? 0) / x.length;
    const outputGradient = new Float64Array(model.classes);
    for (let category = 0; category < model.classes; category++) {
      outputGradient[category] =
        scale * ((probabilities[category] ?? 0) - (category === label ? 1 : 0));
    }

    if (model.hidden === 0) {
      for (let category = 0; category < model.classes; category++) {
        const targetWeights = gradients.W1[category];
        if (!targetWeights) throw new RangeError('Gradient matrix has a missing row.');
        for (let feature = 0; feature < model.inputSize; feature++) {
          targetWeights[feature] =
            (targetWeights[feature] ?? 0) + (outputGradient[category] ?? 0) * (input[feature] ?? 0);
        }
        gradients.b1[category] = (gradients.b1[category] ?? 0) + (outputGradient[category] ?? 0);
      }
    } else {
      const hiddenGradient = new Float64Array(model.hidden);
      for (let category = 0; category < model.classes; category++) {
        const weights = model.W2[category];
        const targetWeights = gradients.W2[category];
        if (!weights || !targetWeights)
          throw new RangeError('Network output matrix has a missing row.');
        for (let unit = 0; unit < model.hidden; unit++) {
          targetWeights[unit] =
            (targetWeights[unit] ?? 0) + (outputGradient[category] ?? 0) * (hidden?.[unit] ?? 0);
          hiddenGradient[unit] =
            (hiddenGradient[unit] ?? 0) + (weights[unit] ?? 0) * (outputGradient[category] ?? 0);
        }
        gradients.b2[category] = (gradients.b2[category] ?? 0) + (outputGradient[category] ?? 0);
      }
      for (let unit = 0; unit < model.hidden; unit++) {
        const activation = hidden?.[unit] ?? 0;
        const delta = (hiddenGradient[unit] ?? 0) * (1 - activation * activation);
        const targetWeights = gradients.W1[unit];
        if (!targetWeights) throw new RangeError('Gradient matrix has a missing row.');
        for (let feature = 0; feature < model.inputSize; feature++) {
          targetWeights[feature] = (targetWeights[feature] ?? 0) + delta * (input[feature] ?? 0);
        }
        gradients.b1[unit] = (gradients.b1[unit] ?? 0) + delta;
      }
    }
  }

  const loss =
    crossEntropy / x.length +
    (l2 / 2) *
      [...model.W1, ...model.W2].reduce(
        (sum, row) => sum + row.reduce((rowSum, weight) => rowSum + weight * weight, 0),
        0,
      );
  for (const [weights, weightGradients] of [
    [model.W1, gradients.W1],
    [model.W2, gradients.W2],
  ] as const) {
    for (let row = 0; row < weights.length; row++) {
      for (let column = 0; column < (weights[row]?.length ?? 0); column++) {
        const current = weightGradients[row];
        if (current) current[column] = (current[column] ?? 0) + l2 * (weights[row]?.[column] ?? 0);
      }
    }
  }
  return { loss, gradients };
}

function adamUpdateVector(
  parameters: number[],
  gradients: number[],
  firstMoment: number[],
  secondMoment: number[],
  step: number,
  lr: number,
): void {
  for (let index = 0; index < parameters.length; index++) {
    const gradient = gradients[index] ?? 0;
    const first = ADAM_BETA_1 * (firstMoment[index] ?? 0) + (1 - ADAM_BETA_1) * gradient;
    const second =
      ADAM_BETA_2 * (secondMoment[index] ?? 0) + (1 - ADAM_BETA_2) * gradient * gradient;
    firstMoment[index] = first;
    secondMoment[index] = second;
    const correctedFirst = first / (1 - ADAM_BETA_1 ** step);
    const correctedSecond = second / (1 - ADAM_BETA_2 ** step);
    parameters[index] =
      (parameters[index] ?? 0) -
      (lr * correctedFirst) / (Math.sqrt(correctedSecond) + ADAM_EPSILON);
  }
}

function adamUpdateMatrix(
  parameters: number[][],
  gradients: number[][],
  firstMoment: number[][],
  secondMoment: number[][],
  step: number,
  lr: number,
): void {
  for (let row = 0; row < parameters.length; row++) {
    const values = parameters[row];
    const valueGradients = gradients[row];
    const first = firstMoment[row];
    const second = secondMoment[row];
    if (!values || !valueGradients || !first || !second) {
      throw new RangeError('Adam parameter rows do not match.');
    }
    adamUpdateVector(values, valueGradients, first, second, step, lr);
  }
}

export function trainNet(options: TrainNetOptions): TrainNetResult {
  const inputSize = validateTrainingData(options.x, options.y, options.classWeights);
  if (
    !Number.isFinite(options.lr) ||
    options.lr <= 0 ||
    !Number.isFinite(options.l2) ||
    options.l2 < 0 ||
    !Number.isInteger(options.epochs) ||
    options.epochs < 1 ||
    !Number.isInteger(options.seed)
  ) {
    throw new RangeError('Training hyperparameters are invalid.');
  }
  const classes = options.classWeights.length;
  const model = initializeNet(inputSize, classes, options.hidden, options.seed);
  const firstMoment: DenseNetGradients = createGradients(model);
  const secondMoment: DenseNetGradients = createGradients(model);

  for (let epoch = 1; epoch <= options.epochs; epoch++) {
    const { gradients } = netLossAndGradients(
      options.x,
      options.y,
      model,
      options.classWeights,
      options.l2,
    );
    adamUpdateMatrix(model.W1, gradients.W1, firstMoment.W1, secondMoment.W1, epoch, options.lr);
    adamUpdateVector(model.b1, gradients.b1, firstMoment.b1, secondMoment.b1, epoch, options.lr);
    adamUpdateMatrix(model.W2, gradients.W2, firstMoment.W2, secondMoment.W2, epoch, options.lr);
    adamUpdateVector(model.b2, gradients.b2, firstMoment.b2, secondMoment.b2, epoch, options.lr);
  }

  return {
    model,
    loss: netLossAndGradients(options.x, options.y, model, options.classWeights, options.l2).loss,
  };
}
