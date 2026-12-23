import { beforeAll, describe, expect, test } from 'vitest';
import { gruProbs, logregProbs, mlpProbs, parseGestureModel } from '../classifier';
import { createMotionBuffer, handFeatures, motionFeatures, motionSequence } from '../features';
import { buildTrainingFold, type TrainingFold } from './candidates';
import type { Take } from './dataset';
import { adoptionOf } from './decide';
import type { Trainers } from './evaluate';
import { buildGestureModel, type ExportDecision } from './exportModel';
import {
  handFrames,
  handWithPinchRatio,
  makeTake,
  motionFrames,
  personTakes,
  pinchModel,
  swipeModel,
  torchExport,
} from './testData';
import type { LoadedTorchExport } from './torchFold';

const PEOPLE = ['P1', 'P2', 'P3', 'P4', 'P5'];
const trainers: Trainers = { pose: () => pinchModel(), motion: () => swipeModel() };

function decision(pose: string | false, motion: string | false): ExportDecision {
  return {
    adopted: adoptionOf({ pose, motion }),
    winner: { pose, motion },
    dataHash: 'synthetic',
    planFile: 'docs/gesture-eval/plan-v1.md',
    planCommit: 'c'.repeat(40),
  };
}

describe('gesture model export', () => {
  let fold: TrainingFold;
  let exports: LoadedTorchExport[];
  beforeAll(() => {
    fold = buildTrainingFold(
      PEOPLE.slice(0, 2).flatMap((person) => personTakes(person)),
      PEOPLE,
      'all',
      'data',
      'commit',
    );
    const meta = { fold: 'all' as const, featuresHash: 'hash' };
    exports = [
      torchExport(meta, 'pose-mlp', 1, fold.poseX),
      torchExport(meta, 'motion-gru', 1, fold.sequenceX),
    ] as LoadedTorchExport[];
  });

  test.each([
    ['pose.mlp.ts', 'motion.rule', 'rule'],
    ['pose.mlp.torch', 'motion.gru.torch', 'model'],
    [false, 'motion.logreg.ts', 'model'],
    ['pose.mlp.ts', false, false],
  ] as const)(
    'pose %s and motion %s: the app can read the file, and its golden cases hold',
    (pose, motion, adopted) => {
      const file = buildGestureModel(decision(pose, motion), fold, exports, trainers);
      const text = JSON.stringify(file);
      expect(text).not.toMatch(/P[1-9]/);
      const model = parseGestureModel(JSON.parse(text));
      if (!model) throw new Error('The app refuses the exported model.');
      expect(model.adopted).toEqual({ pose: pose !== false, motion: adopted });
      expect(model.pose?.trainer ?? false).toBe(pose && pose.split('.').at(-1));
      expect(model.motion?.kind ?? false).toBe(motion && motion.split('.')[1]);

      const { hands, windows } = file.golden;
      expect(new Set(hands.map(({ world, handedness }) => handedness + String(world))).size).toBe(
        20,
      );
      expect(windows).toHaveLength(10);
      expect(windows.some(({ samples }) => samples.some(({ s }) => s === null))).toBe(true);
      for (const { world, handedness, probs } of hands) {
        const points = Array.from({ length: 21 }, (_, index) => {
          const [x = 0, y = 0, z = 0] = world.slice(index * 3, index * 3 + 3);
          return { x, y, z };
        });
        const features = handFeatures(points, handedness);
        if (!features) throw new Error('A golden hand has no features.');
        if (model.pose) expectClose(mlpProbs(features, model.pose), probs);
        else expect([...probs].sort()).toEqual([0, 0, 0, 0, 1]);
      }
      const labels = new Set<number>();
      for (const { samples, probs } of windows) {
        const buffer = createMotionBuffer();
        for (const { t, s } of samples) buffer.push(t, s);
        const window = buffer.windowAt(1000);
        if (!window) throw new Error('A golden window is incomplete.');
        labels.add(probs.indexOf(Math.max(...probs)));
        if (model.motion?.kind === 'logreg') {
          expectClose(logregProbs(motionFeatures(window), model.motion), probs);
        } else if (model.motion?.kind === 'gru') {
          expectClose(gruProbs(motionSequence(window), model.motion), probs);
        } else {
          expect([...probs].sort()).toEqual([0, 0, 0, 0, 0, 1]);
        }
      }
      if (motion === 'motion.rule') expect(labels.size).toBeGreaterThan(2);
    },
    60_000,
  );

  function expectClose(actual: ArrayLike<number>, expected: readonly number[]): void {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((value, index) => {
      expect(Math.abs((actual[index] ?? Number.NaN) - value)).toBeLessThan(1e-9);
    });
  }

  test('nothing adopted or an unknown winner writes no model', () => {
    const build = (of: ExportDecision) => () => buildGestureModel(of, fold, exports, trainers);
    expect(build(decision(false, false))).toThrow('No gesture candidate was adopted');
    expect(build(decision('pose.rules.tuned', false))).toThrow('pose candidate is unknown');
    expect(build(decision(false, 'pose.mlp.ts'))).toThrow('motion candidate is unknown');
  });

  test.each([
    ['nothing', { pose: false, motion: false }],
    ['a rule', { pose: false, motion: 'rule' }],
    ['a pose model', { pose: true, motion: 'model' }],
  ] as const)('winners are refused when %s was adopted instead', (_, adopted) => {
    const changed = { ...decision(false, 'motion.gru.torch'), adopted };
    expect(() => buildGestureModel(changed, fold, exports, trainers)).toThrow('do not agree');
  });

  test('a winner that no threshold keeps quiet is not exported', () => {
    const swipes = makeTake({
      task: 'idle',
      label: 'idle.talk',
      frames: motionFrames('swipeRight', 2),
    });
    const presses = makeTake({
      task: 'idle',
      label: 'idle.desk',
      // One press for the rules (0.1), two for a model that always answers "pinch".
      frames: handFrames([handWithPinchRatio(0.42), null, handWithPinchRatio(0.1)], 0),
    });
    const noisy = { ...fold, takes: [...fold.takes, ...new Array<Take>(6).fill(swipes)] };
    for (const winner of ['motion.rule', 'motion.logreg.ts']) {
      expect(() => buildGestureModel(decision(false, winner), noisy, exports, trainers)).toThrow(
        'false-event limit',
      );
    }
    const loud = { ...pinchModel(), b1: [1, ...new Array<number>(31).fill(0)] };
    expect(() =>
      buildGestureModel(
        decision('pose.mlp.ts', false),
        { ...fold, takes: [...fold.takes, presses] },
        exports,
        { ...trainers, pose: () => loud },
      ),
    ).toThrow('false-event limit');
  }, 60_000);
});
