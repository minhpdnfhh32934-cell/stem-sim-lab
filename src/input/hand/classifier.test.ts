import { describe, expect, it } from 'vitest';
import { makeFistHand, makeOpenHand, makePinchedHand, makePointingHand } from './testing';
import { FEATURE_VERSION, HAND_FEATURES_LENGTH, MOTION_FEATURES_LENGTH } from './features';
import { createPinch, classifyHand, pinchRatio } from './gestures';
import { MOTION_LABELS, POSE_LABELS } from './gestureProtocol';
import {
  createGestureClassifier,
  gruProbs,
  logregProbs,
  mlpProbs,
  parseGestureModel,
  rulesClassifier,
  type GestureClassifier,
  type GruMotionModel,
  type LogregMotionModel,
  type MotionModel,
  type PoseMlpModel,
  type RuleMotionModel,
} from './classifier';
import type { ArmMotion, ArmSample } from './types';
import torchGolden from '../../../tests/fixtures/gestures/torch-golden.json';

function zeroMatrix(rows: number, columns: number): number[][] {
  return Array.from({ length: rows }, () => Array<number>(columns).fill(0));
}

function poseModel(): PoseMlpModel {
  return {
    trainer: 'ts',
    mean: Array<number>(HAND_FEATURES_LENGTH).fill(0),
    std: Array<number>(HAND_FEATURES_LENGTH).fill(1),
    W1: zeroMatrix(32, HAND_FEATURES_LENGTH),
    b1: Array<number>(32).fill(0),
    W2: zeroMatrix(5, 32),
    b2: Array<number>(5).fill(0),
    pinchOn: 0.8,
    pinchOff: 0.2,
  };
}

function logregModel(): LogregMotionModel {
  return {
    kind: 'logreg',
    trainer: 'ts',
    mean: Array<number>(MOTION_FEATURES_LENGTH).fill(0),
    std: Array<number>(MOTION_FEATURES_LENGTH).fill(1),
    W: zeroMatrix(6, MOTION_FEATURES_LENGTH),
    b: Array<number>(6).fill(0),
    theta: 0.5,
    consecutive: 3,
    refractoryMs: 1000,
  };
}

function gruModel(): GruMotionModel {
  return {
    kind: 'gru',
    trainer: 'torch',
    mean: Array<number>(8).fill(0),
    std: Array<number>(8).fill(1),
    hidden: 16,
    Wih: zeroMatrix(48, 8),
    Whh: zeroMatrix(48, 16),
    bih: Array<number>(48).fill(0),
    bhh: Array<number>(48).fill(0),
    Wo: zeroMatrix(6, 16),
    bo: Array<number>(6).fill(0),
    theta: 0.5,
    consecutive: 3,
    refractoryMs: 1000,
  };
}

function model(pose: PoseMlpModel | null = poseModel()): Record<string, unknown> {
  return {
    format: 'simlab-gesture-model',
    version: 1,
    generator: 'tests/gestures/export.gestures.ts',
    review_status: 'pending',
    featureVersion: FEATURE_VERSION,
    handFeatures: 65,
    motionFeatures: 17,
    motionSteps: 11,
    motionStepInputs: 8,
    windowMs: 1000,
    gridHz: 10,
    poseLabels: [...POSE_LABELS],
    motionLabels: [...MOTION_LABELS],
    adopted: { pose: pose !== null, motion: false },
    pose,
    motion: null,
    golden: { hands: [], windows: [] },
    dataHash: 'sha256',
    planFile: 'docs/gesture-eval/plan-v1.md',
    planCommit: 'hash',
    seed: 1,
  };
}

function ruleModel(): RuleMotionModel {
  return {
    kind: 'rule',
    rule: { swipe: 0.3, raise: 0.3, push: 0.2 },
    consecutive: 3,
    refractoryMs: 1000,
  };
}

function withMotion(motion: MotionModel, adopted: 'model' | 'rule'): Record<string, unknown> {
  const candidate = model(null);
  candidate.adopted = { pose: false, motion: adopted };
  candidate.motion = motion;
  return candidate;
}

const STILL_ARM: ArmSample = { wx: 0.1, wy: 0, wz: 0, ex: 0, ey: 0, hs: 0, reach: 0.5 };

/** Feeds one sample every 100 ms over [fromMs, toMs]; returns the times at which a motion fired. */
function feed(
  classifier: GestureClassifier,
  fromMs: number,
  toMs: number,
  sample: (tMs: number) => ArmSample = () => STILL_ARM,
): Array<[number, ArmMotion]> {
  const fired: Array<[number, ArmMotion]> = [];
  for (let t = fromMs; t <= toMs; t += 100) {
    const motion = classifier.motion(sample(t), t);
    if (motion !== null) {
      fired.push([t, motion]);
    }
  }
  return fired;
}

function biasedLogreg(labelIndex: number): GestureClassifier {
  const motion = logregModel();
  motion.b[labelIndex] = 5; // p = e^5 / (e^5 + 5) ≈ 0.97 ≥ theta 0.5
  return createGestureClassifier({ adopted: { pose: false, motion: 'model' }, pose: null, motion });
}

function handWithPinchRatio(ratio: number): ReturnType<typeof makeOpenHand> {
  const hand = makeOpenHand();
  hand.world[4] = { x: 0, y: 0.1, z: 0 };
  hand.world[8] = { x: ratio * 0.1, y: 0.1, z: 0 };
  return hand;
}

describe('parseGestureModel', () => {
  it('accepts a correctly shaped gesture model', () => {
    expect(parseGestureModel(model())).not.toBeNull();
  });

  it('rejects wrong version, feature version, shapes, non-finite weights, and label order', () => {
    const wrongVersion = model();
    wrongVersion.version = 2;
    expect(parseGestureModel(wrongVersion)).toBeNull();

    const wrongFeatureVersion = model();
    wrongFeatureVersion.featureVersion = FEATURE_VERSION + 1;
    expect(parseGestureModel(wrongFeatureVersion)).toBeNull();

    const wrongShape = model();
    (wrongShape.pose as PoseMlpModel).W1.pop();
    expect(parseGestureModel(wrongShape)).toBeNull();

    const nonFinite = model();
    (nonFinite.pose as PoseMlpModel).b2[0] = Number.NaN;
    expect(parseGestureModel(nonFinite)).toBeNull();

    const wrongLabels = model();
    wrongLabels.poseLabels = ['grab', 'pinch', 'point', 'open', 'none'];
    expect(parseGestureModel(wrongLabels)).toBeNull();
  });

  it('rejects an unknown motion kind', () => {
    const candidate = model(null);
    candidate.adopted = { pose: false, motion: 'model' };
    candidate.motion = { kind: 'unknown' };
    expect(parseGestureModel(candidate)).toBeNull();
  });

  it('accepts a logreg, a GRU and a rule motion model with the matching adopted.motion', () => {
    const cases: Array<[MotionModel, 'model' | 'rule']> = [
      [logregModel(), 'model'],
      [gruModel(), 'model'],
      [ruleModel(), 'rule'],
    ];
    for (const [motion, adopted] of cases) {
      const parsed = parseGestureModel(withMotion(motion, adopted));
      expect(parsed?.adopted.motion).toBe(adopted);
      expect(parsed?.motion?.kind).toBe(motion.kind);
    }
  });

  it('rejects a wrong shape in each motion matrix and vector', () => {
    const logregBreaks: Array<(m: LogregMotionModel) => void> = [
      (m) => m.mean.pop(),
      (m) => m.std.push(1),
      (m) => m.W.pop(),
      (m) => m.W[2]!.pop(),
      (m) => m.b.pop(),
    ];
    for (const breakIt of logregBreaks) {
      const motion = logregModel();
      breakIt(motion);
      expect(parseGestureModel(withMotion(motion, 'model'))).toBeNull();
    }
    const gruBreaks: Array<(m: GruMotionModel) => void> = [
      (m) => m.mean.pop(),
      (m) => m.std.pop(),
      (m) => m.Wih.pop(),
      (m) => m.Wih[0]!.push(0),
      (m) => (m.Whh = zeroMatrix(48, 8)),
      (m) => m.Whh.pop(),
      (m) => m.bih.pop(),
      (m) => m.bhh.pop(),
      (m) => m.Wo.pop(),
      (m) => m.Wo[0]!.pop(),
      (m) => m.bo.pop(),
    ];
    for (const breakIt of gruBreaks) {
      const motion = gruModel();
      breakIt(motion);
      expect(parseGestureModel(withMotion(motion, 'model'))).toBeNull();
    }
  });

  it('rejects a NaN motion weight and reordered motion labels', () => {
    const nan = gruModel();
    nan.Whh[3]![2] = Number.NaN;
    expect(parseGestureModel(withMotion(nan, 'model'))).toBeNull();

    const reordered = withMotion(logregModel(), 'model');
    reordered.motionLabels = ['pull', 'push', 'swipeLeft', 'swipeRight', 'raise', 'none'];
    expect(parseGestureModel(reordered)).toBeNull();
  });

  it('rejects adopted.motion that does not match the motion model', () => {
    expect(parseGestureModel(withMotion(logregModel(), 'rule'))).toBeNull();
    expect(parseGestureModel(withMotion(ruleModel(), 'model'))).toBeNull();
    const noMotion = model(null);
    noMotion.adopted = { pose: false, motion: 'model' };
    expect(parseGestureModel(noMotion)).toBeNull();
  });
});

describe('model forward passes', () => {
  it('computes what PyTorch computes, within 1e-9', () => {
    const { mlp, gru } = torchGolden;
    const scale = (size: number) => ({
      mean: new Array<number>(size).fill(0),
      std: new Array<number>(size).fill(1),
    });
    const pose = { ...poseModel(), ...scale(HAND_FEATURES_LENGTH), ...mlp.weights };
    // Smaller than the app's 16 units, which is all the type allows.
    const motion = {
      ...scale(8),
      ...gru.weights,
      hidden: 4,
    } as unknown as GruMotionModel;
    const gaps = [
      ...mlp.x.map((input, row) => ({ actual: mlpProbs(input, pose), expected: mlp.probs[row] })),
      ...gru.x.map((input, row) => ({ actual: gruProbs(input, motion), expected: gru.probs[row] })),
    ].flatMap(({ actual, expected }) =>
      Array.from(actual, (value, index) => Math.abs(value - (expected?.[index] ?? Number.NaN))),
    );
    expect(gaps).toHaveLength(5 * 5 + 5 * 6);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1e-9);
  });

  it('computes hand-built MLP probabilities', () => {
    const candidate = poseModel();
    candidate.b1[0] = Math.atanh(0.5);
    candidate.W2[0]![0] = 2;
    const probabilities = mlpProbs(new Float64Array(HAND_FEATURES_LENGTH), candidate);
    const expected = Math.E / (Math.E + 4);
    expect(probabilities[0]).toBeCloseTo(expected, 14);
    for (let index = 1; index < probabilities.length; index++) {
      expect(probabilities[index]).toBeCloseTo(1 / (Math.E + 4), 14);
    }
  });

  it('runs the PyTorch GRU equations over all 11 steps (r, z, b_hn inside r, Whh)', () => {
    // Only hidden unit 0 is wired; PyTorch row order: r = row 0, z = row 16, n = row 32.
    const candidate = gruModel();
    candidate.mean[0] = 1;
    candidate.std[0] = 4; // channel 0: (x - 1) / 4
    candidate.std[1] = 0; // channel 1: (x - 0) / max(0, 1e-6)
    candidate.Wih[0]![0] = 0.4;
    candidate.Wih[0]![1] = -0.7;
    candidate.bih[0] = 0.3;
    candidate.Whh[0]![0] = 0.9;
    candidate.bhh[0] = -0.1;
    candidate.Wih[16]![0] = -0.6;
    candidate.Wih[16]![1] = 0.5;
    candidate.bih[16] = -0.2;
    candidate.Whh[16]![0] = -0.8;
    candidate.bhh[16] = 0.25;
    candidate.Wih[32]![0] = 1.2;
    candidate.Wih[32]![1] = 0.8;
    candidate.bih[32] = 0.1;
    candidate.Whh[32]![0] = 1.5;
    candidate.bhh[32] = -0.6;
    candidate.Wo[0]![0] = 2;
    candidate.Wo[1]![0] = -1;
    candidate.bo[0] = 0.1;
    candidate.bo[5] = -0.3;

    const sequence = new Float64Array(88);
    const raw0 = (step: number): number => (step % 2 === 0 ? 3 : -1);
    const raw1 = 2e-7;
    for (let step = 0; step < 11; step++) {
      sequence[step * 8] = raw0(step);
      sequence[step * 8 + 1] = raw1;
    }

    const sigma = (v: number): number => 1 / (1 + Math.exp(-v));
    let h = 0;
    for (let step = 0; step < 11; step++) {
      const a = (raw0(step) - 1) / 4; // 0.5 on even steps, -0.5 on odd ones
      const b = raw1 / 1e-6; // 0.2: the std floor
      const r = sigma(0.4 * a - 0.7 * b + 0.3 + (0.9 * h - 0.1));
      const z = sigma(-0.6 * a + 0.5 * b - 0.2 + (-0.8 * h + 0.25));
      const n = Math.tanh(1.2 * a + 0.8 * b + 0.1 + r * (1.5 * h - 0.6));
      h = (1 - z) * n + z * h;
    }
    expect(h).not.toBeCloseTo(0, 3);
    const logits = [2 * h + 0.1, -h, 0, 0, 0, -0.3];
    const total = logits.reduce((sum, logit) => sum + Math.exp(logit), 0);
    const probabilities = gruProbs(sequence, candidate);
    logits.forEach((logit, index) => {
      expect(probabilities[index]).toBeCloseTo(Math.exp(logit) / total, 12);
    });
  });

  it('standardises MLP inputs as (x - mean) / max(std, 1e-6)', () => {
    const candidate = poseModel();
    candidate.mean[60] = 0.5;
    candidate.std[60] = 0.25;
    candidate.std[61] = 0;
    candidate.W1[0]![60] = 0.5;
    candidate.W1[0]![61] = 1;
    candidate.W2[0]![0] = 2;
    const features = new Float64Array(HAND_FEATURES_LENGTH);
    features[60] = 0.9;
    features[61] = 3e-7;
    // hidden 0 = tanh(0.5 * (0.9 - 0.5) / 0.25 + 1 * 3e-7 / 1e-6) = tanh(0.8 + 0.3)
    const logit = 2 * Math.tanh(0.5 * ((0.9 - 0.5) / 0.25) + 3e-7 / 1e-6);
    const probabilities = mlpProbs(features, candidate);
    expect(probabilities[0]).toBeCloseTo(Math.exp(logit) / (Math.exp(logit) + 4), 12);
    expect(probabilities[1]).toBeCloseTo(1 / (Math.exp(logit) + 4), 12);
  });

  it('standardises logistic-regression inputs as (x - mean) / max(std, 1e-6)', () => {
    const candidate = logregModel();
    candidate.mean[0] = 1;
    candidate.std[0] = 2;
    candidate.std[1] = 0;
    candidate.W[0]![0] = 1;
    candidate.W[0]![1] = 1;
    candidate.W[1]![1] = -1;
    const features = new Float64Array(MOTION_FEATURES_LENGTH);
    features[0] = 5;
    features[1] = 4e-7;
    const x0 = (5 - 1) / 2; // 2
    const x1 = 4e-7 / 1e-6; // 0.4, the std floor
    const logits = [x0 + x1, -x1, 0, 0, 0, 0];
    const total = logits.reduce((sum, logit) => sum + Math.exp(logit), 0);
    const probabilities = logregProbs(features, candidate);
    logits.forEach((logit, index) => {
      expect(probabilities[index]).toBeCloseTo(Math.exp(logit) / total, 12);
    });
  });

  it('uses a stable softmax for large logits', () => {
    const candidate = logregModel();
    candidate.b = [10000, 0, -10000, 0, 0, 0];
    const probabilities = logregProbs(new Float64Array(MOTION_FEATURES_LENGTH), candidate);
    expect(Array.from(probabilities).every(Number.isFinite)).toBe(true);
    expect(Array.from(probabilities).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 14);
    expect(probabilities[0]).toBeCloseTo(1, 14);
  });
});

describe('gesture classifiers', () => {
  it('applies pinch hysteresis to 1 minus the pinch probability', () => {
    const candidate = poseModel();
    candidate.mean[60] = 0.5;
    candidate.W1[0]![60] = 10;
    candidate.W2[0]![0] = -5;
    // 'open' (index 3) wins among the other four once the fingers part; at the middle ratio the
    // hidden unit is 0, so this changes nothing there.
    candidate.W2[3]![0] = 1;
    const classifier = createGestureClassifier({
      adopted: { pose: true, motion: false },
      pose: candidate,
      motion: null,
    });
    const pinched = handWithPinchRatio(0.1);
    const middle = handWithPinchRatio(0.5);
    const open = handWithPinchRatio(1.1);
    expect(classifier.hand(pinched.world, pinched.handedness)).toEqual({
      pose: 'pinch',
      pressed: true,
    });
    expect(classifier.hand(middle.world, middle.handedness)).toEqual({
      pose: 'pinch',
      pressed: true,
    });
    expect(classifier.hand(open.world, open.handedness)).toEqual({ pose: 'open', pressed: false });
    expect(classifier.hand([], 'Right')).toEqual({ pose: 'none', pressed: false });
  });

  it('returns none and resets the pinch latch when feature extraction fails', () => {
    const candidate = poseModel();
    candidate.mean[60] = 0.5;
    candidate.W1[0]![60] = 10;
    candidate.W2[0]![0] = -5;
    const classifier = createGestureClassifier({
      adopted: { pose: true, motion: false },
      pose: candidate,
      motion: null,
    });
    const pinched = makePinchedHand();
    expect(classifier.hand(pinched.world, pinched.handedness).pressed).toBe(true);
    expect(classifier.hand(pinched.world.slice(0, 20), pinched.handedness)).toEqual({
      pose: 'none',
      pressed: false,
    });
    const middle = handWithPinchRatio(0.5);
    expect(classifier.hand(middle.world, middle.handedness).pressed).toBe(false);
  });

  it('matches classifyHand plus createPinch for every testing hand', () => {
    const hands = [makeOpenHand(), makeFistHand(), makePointingHand(), makePinchedHand()];
    for (const hand of hands) {
      const classifier = rulesClassifier();
      const pinch = createPinch();
      const pressed = pinch.update(pinchRatio(hand.world));
      expect(classifier.hand(hand.world, hand.handedness)).toEqual({
        pose: classifyHand(hand.world, pressed),
        pressed,
      });
    }
  });

  it('matches the rule latch through pinch-ratio entry and exit sequences', () => {
    const ratios = [0.1, 0.3, 0.4, 0.3, 0.1, 0.35, 0.36];
    const classifier = rulesClassifier();
    const pinch = createPinch();
    for (const ratio of ratios) {
      const hand = handWithPinchRatio(ratio);
      const pressed = pinch.update(pinchRatio(hand.world));
      expect(classifier.hand(hand.world, hand.handedness)).toEqual({
        pose: classifyHand(hand.world, pressed),
        pressed,
      });
    }
  });

  // Samples every 100 ms from t = 0: the window ending at t has 11 grid points at
  // t - 1000 + 100 i; a point before t = 0 is missing, so t = 700 is the first
  // window with ≤ 3 missing (8 valid) and the model fires on the 3rd valid frame, t = 900.
  it('fires a biased logreg label on the 3rd valid frame, then stays silent for 1000 ms', () => {
    const classifier = biasedLogreg(MOTION_LABELS.indexOf('push'));
    // 900 + 1000 ms refractory → evaluations restart at 1900; 3 more wins → 2100.
    expect(feed(classifier, 0, 2100)).toEqual([
      [900, 'push'],
      [2100, 'push'],
    ]);
  });

  it('never fires when the argmax is none', () => {
    const classifier = biasedLogreg(MOTION_LABELS.indexOf('none'));
    expect(feed(classifier, 0, 3000)).toEqual([]);
  });

  it('fires the rule model on a swipe fed through motion()', () => {
    const classifier = createGestureClassifier({
      adopted: { pose: false, motion: 'rule' },
      pose: null,
      motion: ruleModel(),
    });
    // wx grows 1 per second. The rule needs a valid fraction ≥ 0.8, i.e. ≥ 9 of 11 points: first
    // at t = 800 (Δwx = 0.8 > 0.3, Δwy = 0); 3rd such frame t = 1000; refractory until 2000.
    const swipe = (t: number): ArmSample => ({ ...STILL_ARM, wx: t / 1000 });
    expect(feed(classifier, 0, 1900, swipe)).toEqual([[1000, 'swipeRight']]);
  });

  it('resets the firing streak on a null window', () => {
    const classifier = biasedLogreg(MOTION_LABELS.indexOf('push'));
    expect(feed(classifier, 0, 800)).toEqual([]); // two wins: t = 700, 800
    // Jump to 5000: windows stay null until 5700 (8 points ≥ 5000), so 3 new wins end at 5900.
    expect(feed(classifier, 5000, 5900)).toEqual([[5900, 'push']]);
  });

  it('reset() clears the motion buffer and the refractory period', () => {
    const classifier = biasedLogreg(MOTION_LABELS.indexOf('push'));
    expect(feed(classifier, 0, 900)).toEqual([[900, 'push']]);
    classifier.reset();
    // From 950 on, the first window with 8 valid points ends at 1650; 3rd win at 1850, before the
    // old refractory end (900 + 1000 = 1900).
    expect(feed(classifier, 950, 1850)).toEqual([[1850, 'push']]);
  });
});
