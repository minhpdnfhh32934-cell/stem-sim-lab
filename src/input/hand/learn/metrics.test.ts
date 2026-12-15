import { describe, expect, test } from 'vitest';
import { rulesClassifier } from '../classifier';
import { makeFistHand, makeOpenHand, makePinchedHand } from '../testing';
import { motionClassifier } from './candidates';
import {
  macroF1,
  median,
  motionMetrics,
  motionTakePrediction,
  pooledConfusion,
  pooledMacroF1,
  poseMetrics,
} from './metrics';
import { handFrames, handWithPinchRatio, makeTake, motionFrames } from './testData';

describe('macro-F1 and median', () => {
  test('averages the F1 of every true class; an absent class counts as zero', () => {
    // F1: class 0 = 2·1/(2+1), class 1 = 2·1/(1+2), class 2 = 0.
    const confusion = [
      [1, 1, 0],
      [0, 1, 0],
      [0, 0, 0],
    ];
    expect(macroF1(confusion)).toBeCloseTo(4 / 9, 12);
  });

  test('a pooled row needs everybody, and the pooled macro-F1 every row', () => {
    const both = [
      [3, 1],
      [0, 2],
    ];
    const one = [
      [1, 1],
      [0, 0],
    ];
    expect(pooledConfusion([both, both])).toEqual([
      [6, 2],
      [0, 4],
    ]);
    expect(pooledMacroF1([both, both])).toBe(macroF1(both));
    expect(pooledConfusion([both, one])).toEqual([[4, 2], null]);
    expect(pooledMacroF1([both, one])).toBeNull();
    expect(pooledMacroF1([])).toBeNull();
  });

  test('the median is the middle value, or the mean of the two in the middle', () => {
    expect([[], [7], [9, 1, 5], [4, 1, 3, 2]].map((values) => median(values))).toEqual([
      0, 7, 5, 2.5,
    ]);
  });
});

describe('pose replay', () => {
  test('a lost hand resets the latch and counts as "none"', () => {
    const take = makeTake({
      task: 'pose',
      label: 'pinch',
      frames: handFrames([
        handWithPinchRatio(0.22),
        handWithPinchRatio(0.28),
        null,
        handWithPinchRatio(0.28),
        handWithPinchRatio(0.28),
      ]),
    });
    // Pressed below 0.25, held up to 0.35: 0.28 keeps a press but does not start one.
    const metrics = poseMetrics([take], rulesClassifier({ on: 0.25, off: 0.35 }));
    expect(metrics.confusion).toEqual([
      [2, 0, 0, 0, 3],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ]);
    expect(metrics.pinchRecall).toBeCloseTo(2 / 5, 12);
    expect(metrics.noHandFraction).toBeCloseTo(1 / 5, 12);
    // F1 of pinch: 2·2/(5+2), over five classes.
    expect(metrics.macroF1).toBeCloseTo(4 / 7 / 5, 12);
  });

  test('a hand without features is "none" for the rules too, and resets the latch', () => {
    const flat = handWithPinchRatio(0.2);
    flat.world = flat.world.map(() => ({ x: 0, y: 0, z: 0 }));
    const take = makeTake({
      task: 'pose',
      label: 'pinch',
      frames: handFrames([handWithPinchRatio(0.2), flat, handWithPinchRatio(0.3)]),
    });
    const metrics = poseMetrics([take], rulesClassifier({ on: 0.25, off: 0.35 }));
    expect(metrics.confusion[0]).toEqual([1, 0, 0, 0, 2]);
  });

  test('the first 500 ms are replayed, so the latch is set, but not scored', () => {
    const take = makeTake({
      task: 'pose',
      label: 'pinch',
      frames: handFrames(
        [handWithPinchRatio(0.2), handWithPinchRatio(0.3), handWithPinchRatio(0.3)],
        300,
      ),
    });
    const metrics = poseMetrics([take], rulesClassifier({ on: 0.25, off: 0.35 }));
    expect(metrics.confusion[0]).toEqual([1, 0, 0, 0, 0]);
  });

  test('main and other hand are counted apart, and frames are replayed in time order', () => {
    const frames = handFrames([handWithPinchRatio(0.2), handWithPinchRatio(0.3)]);
    const metrics = poseMetrics(
      [
        makeTake({ task: 'pose', label: 'pinch', frames: frames.reverse() }),
        makeTake({
          task: 'pose',
          label: 'grab',
          hand: 'other',
          frames: handFrames([makeFistHand(), makeOpenHand()]),
        }),
      ],
      rulesClassifier({ on: 0.25, off: 0.35 }),
    );
    expect(metrics.mainHand[0]).toEqual([2, 0, 0, 0, 0]);
    expect(metrics.otherHand[0]).toEqual([0, 0, 0, 0, 0]);
    expect(metrics.otherHand[1]).toEqual([0, 1, 0, 1, 0]);
    expect(metrics.confusion[1]).toEqual([0, 1, 0, 1, 0]);
  });

  test('false presses: one for each new press in idle takes, never in idle.use', () => {
    const pinch = makePinchedHand();
    const open = makeOpenHand();
    const idle = handFrames([pinch, pinch, open, pinch, null, pinch], 0);
    const metrics = poseMetrics(
      [
        makeTake({ task: 'idle', label: 'idle.talk', frames: idle }),
        makeTake({ task: 'idle', label: 'idle.desk', durationMs: 45_000 }),
        makeTake({ task: 'idle', label: 'idle.use', frames: idle }),
      ],
      rulesClassifier(),
    );
    // Three presses in one minute: idle.use gives neither presses nor minutes.
    expect(metrics.falsePerMinute).toBeCloseTo(3, 12);
    expect(metrics.confusion.flat().every((value) => value === 0)).toBe(true);
  });
});

describe('motion replay', () => {
  const rule = (size: number) =>
    motionClassifier({
      kind: 'rule',
      rule: { swipe: size, raise: size, push: size },
      consecutive: 3,
      refractoryMs: 1000,
    });

  test('a take counts as its only event within two seconds of the cue', () => {
    const take = makeTake({ task: 'motion', label: 'push', cueMs: 800, durationMs: 4000 });
    const predict = (...times: number[]) =>
      motionTakePrediction(
        take,
        times.map((t) => ({ t, label: 'push' as const })),
      );
    expect(predict(800)).toBe('push');
    expect(predict(2800)).toBe('push');
    expect(predict(799)).toBe('none');
    expect(predict(2801)).toBe('none');
    expect(predict(799, 1500, 2801)).toBe('push');
    expect(predict(1500, 2600)).toBe('none');
    expect(predict()).toBe('none');
    const short = { ...take, durationMs: 2000 };
    expect(motionTakePrediction(short, [{ t: 2001, label: 'push' }])).toBe('none');
  });

  test('motion takes fill the confusion; every event elsewhere is a false trigger', () => {
    const metrics = motionMetrics(
      [
        makeTake({ task: 'motion', label: 'swipeRight', frames: motionFrames('swipeRight', 0.6) }),
        makeTake({ task: 'motion', label: 'swipeLeft', frames: motionFrames('swipeRight', 0.6) }),
        makeTake({
          task: 'motion',
          label: 'push',
          hand: 'other',
          frames: motionFrames('push', 0.2),
        }),
        makeTake({
          task: 'idle',
          label: 'idle.use',
          durationMs: 20_000,
          frames: motionFrames('raise', 0.6),
        }),
        makeTake({
          task: 'pose',
          label: 'open',
          durationMs: 10_000,
          frames: motionFrames('pull', 0.6),
        }),
      ],
      rule(0.3),
    );
    expect(metrics.confusion).toEqual([
      [0, 0, 0, 0, 0, 1],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 1, 0, 0],
      [0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
    expect(metrics.otherHand[0]).toEqual([0, 0, 0, 0, 0, 1]);
    expect(metrics.otherHand.flat().reduce((sum, value) => sum + value)).toBe(1);
    expect(metrics.mainHand[0]).toEqual([0, 0, 0, 0, 0, 0]);
    // F1 of swipeRight: 2·1/(1+2), over five classes; two triggers in half a minute.
    expect(metrics.macroF1).toBeCloseTo(2 / 3 / 5, 12);
    expect(metrics.falsePerMinute).toBeCloseTo(4, 12);
  });

  test('each take starts without the arm of the one before', () => {
    const still = makeTake({
      task: 'idle',
      label: 'idle.desk',
      frames: motionFrames('raise', 0, { untilMs: 1000 }),
    });
    const moved = makeTake({
      task: 'idle',
      label: 'idle.desk',
      frames: motionFrames('raise', 0.6, { startMs: 600, untilMs: 1000 }),
    });
    expect(motionMetrics([moved, still, moved], rule(0.3)).falsePerMinute).toBe(0);
  });
});
