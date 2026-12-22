import { describe, expect, test } from 'vitest';
import { makeOpenHand } from '../testing';
import type { HandFrame } from '../types';
import {
  lopoFold,
  torchMotionGru,
  torchPoseMlp,
  trainMotionLogreg,
  trainPoseMlp,
  tuneMotion,
  tuneMotionRule,
  tunePose,
  tunePoseRules,
  type TrainingFold,
} from './candidates';
import type { Take } from './dataset';
import {
  handFrames,
  handWithPinchRatio,
  makeTake,
  motionFrames,
  personTakes,
  pinchModel,
  swipeModel,
} from './testData';

const PEOPLE = ['P1', 'P2', 'P3', 'P4', 'P5'];
// The tuners read nothing else from a fold.
const foldOf = (...takes: Take[]) => ({ takes }) as TrainingFold;
const poseTake = (label: Take['label'], hand: HandFrame, hands = 4) =>
  makeTake({ task: 'pose', label, frames: handFrames(new Array<HandFrame>(hands).fill(hand)) });
const idleTake = (frames: Take['frames'], durationMs = 15_000) =>
  makeTake({ task: 'idle', label: 'idle.talk', frames, durationMs });

describe('training folds', () => {
  const all = PEOPLE.flatMap((person) => personTakes(person));

  test('nothing of the held-out person reaches the fold', () => {
    const others = all.filter((take) => take.participant !== 'P3');
    const changed = [...personTakes('P3', 5, 99), ...others];
    const fold = lopoFold(all, PEOPLE, 2, 'data', 'commit');
    expect(fold.input.heldOutParticipant).toBe('P3');
    expect(fold.input.trainingParticipants).toEqual(['P1', 'P2', 'P4', 'P5']);
    expect(fold.takes).toHaveLength(others.length);
    expect(lopoFold(changed, PEOPLE, 2, 'data', 'commit')).toEqual(fold);
  });

  test('does not depend on the order the files were read in', () => {
    expect(lopoFold([...all].reverse(), PEOPLE, 0, 'data', 'commit')).toEqual(
      lopoFold(all, PEOPLE, 0, 'data', 'commit'),
    );
  });

  test('the trainers return models of the registered shape that depend on the seed only', () => {
    const fold = lopoFold(all, PEOPLE, 0, 'data', 'commit');
    const first = trainPoseMlp(fold, 1);
    expect([first.W1.length, first.W1[0]?.length, first.W2.length]).toEqual([32, 65, 5]);
    expect(first.mean).toEqual(fold.poseStandardizer.mean);
    expect(trainPoseMlp(fold, 1)).toEqual(first);
    expect(trainPoseMlp(fold, 2).W1).not.toEqual(first.W1);
    const motion = trainMotionLogreg(fold, 1);
    expect([motion.W.length, motion.W[0]?.length]).toEqual([6, 17]);
    expect(motion.mean).toEqual(fold.motionStandardizer.mean);
  }, 60_000);

  test('a missing PyTorch export is refused', () => {
    expect(() => torchPoseMlp(foldOf(), [], 1)).toThrow('pose export is missing');
    expect(() => torchMotionGru(foldOf(), [], 1)).toThrow('motion export is missing');
  });
});

describe('threshold tuning on the training people', () => {
  test('pinch rules: the best F1 loses to the limit of one false press a minute', () => {
    const takes = [poseTake('pinch', handWithPinchRatio(0.33)), poseTake('open', makeOpenHand())];
    const free = tunePoseRules(foldOf(...takes));
    expect(free.setting.on).toBe(0.35);
    const idle = idleTake(handFrames([handWithPinchRatio(0.32)], 0));
    const limited = tunePoseRules(foldOf(...takes, idle));
    expect(limited).toMatchObject({ withinLimit: true, falsePerMinute: 0 });
    expect(limited.setting.on).toBeLessThanOrEqual(0.3);
  });

  test('pinch rules are tuned for macro-F1, not for pinch recall', () => {
    // At 0.4 all 4 pinch frames are right but so are 12 "none" frames wrong.
    const fold = foldOf(
      poseTake('pinch', handWithPinchRatio(0.2), 3),
      poseTake('pinch', handWithPinchRatio(0.37), 1),
      poseTake('none', handWithPinchRatio(0.36), 12),
    );
    expect(tunePoseRules(fold).setting.on).toBeLessThan(0.36);
  });

  test('with no setting inside the limit, the quietest one is taken and marked', () => {
    // P(swipeRight): 0.4 → 0.73, 0.6 → 0.95. From 0.8 on, only the second idle take triggers.
    const idle = [0.4, 0.6].map((size) => idleTake(motionFrames('swipeRight', size)));
    const tuned = tuneMotion(foldOf(...idle), swipeModel());
    expect(tuned).toMatchObject({ withinLimit: false, falsePerMinute: 2 });
    expect(tuned.setting.theta).toBe(0.8);
  });

  test('pose model: pinch recall is maximised under the tuned rules’ false presses', () => {
    // P(pinch): ratio 0.47 → 0.65, ratio 0.45 → 0.73, ratio 0.1 → 1.00.
    const pinches = [0.47, 0.1].map((ratio) => poseTake('pinch', handWithPinchRatio(ratio)));
    const idle = idleTake(handFrames([handWithPinchRatio(0.45)], 0));
    const model = pinchModel();
    const longIdle = { ...idle, durationMs: 60_000 };
    const free = tunePose(foldOf(...pinches, longIdle), model, 1);
    expect(free.setting.pinchOn).toBeLessThanOrEqual(0.6);
    const limited = tunePose(foldOf(...pinches, longIdle), model, 0.9);
    expect(limited).toMatchObject({ withinLimit: true, falsePerMinute: 0 });
    expect(limited.setting.pinchOn).toBeGreaterThanOrEqual(0.8);
    expect(limited.setting.W1).toBe(model.W1);
    // Rules that press four times a minute do not allow the model the same.
    expect(tunePose(foldOf(...pinches, idle), model, 4)).toMatchObject({ falsePerMinute: 0 });
  });

  test('motion rule: swipe, raise and push get thresholds of their own', () => {
    const idle = [
      idleTake(motionFrames('swipeRight', 0.15)),
      idleTake(motionFrames('raise', 0.35)),
      idleTake(motionFrames('push', 0.25)),
    ];
    const moves = [
      makeTake({ task: 'motion', label: 'swipeRight', frames: motionFrames('swipeRight', 0.25) }),
      makeTake({ task: 'motion', label: 'raise', frames: motionFrames('raise', 0.45) }),
      makeTake({ task: 'motion', label: 'push', frames: motionFrames('push', 0.35) }),
    ];
    const tuned = tuneMotionRule(foldOf(...moves, ...idle));
    expect(tuned.withinLimit).toBe(true);
    expect(tuned.setting.rule).toEqual({ swipe: 0.2, raise: 0.4, push: 0.3 });
    expect(tuned.setting).toMatchObject({ kind: 'rule', consecutive: 3, refractoryMs: 1000 });
  });

  test('motion model: the threshold with the best F1 under one false trigger a minute', () => {
    // P(swipeRight) at full size: 0.35 → 0.62, 0.40 → 0.73, 0.60 → 0.95.
    const swipes = [0.4, 0.6].map((size) =>
      makeTake({ task: 'motion', label: 'swipeRight', frames: motionFrames('swipeRight', size) }),
    );
    const model = swipeModel();
    expect(tuneMotion(foldOf(...swipes), model).setting.theta).toBe(0.5);
    const idle = idleTake(motionFrames('swipeRight', 0.35));
    const limited = tuneMotion(foldOf(...swipes, idle), model);
    expect(limited).toMatchObject({ withinLimit: true, falsePerMinute: 0 });
    expect(limited.setting.theta).toBe(0.7);
    const longIdle = { ...idle, durationMs: 60_000 };
    expect(tuneMotion(foldOf(...swipes, longIdle), model).setting.theta).toBe(0.5);
  });
});
