import { describe, expect, it } from 'vitest';
import { armSample, createMotionBuffer, motionFeatures, motionSequence } from '../features';
import { MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import { makeOpenHand, makePinchedHand, makePoseFrame } from '../testing';
import type { PoseLandmark } from '../types';
import type { Take } from './dataset';
import {
  buildMotionSamples,
  buildPoseSamples,
  fitSequenceStandardizer,
  fitStandardizer,
  inverseFrequencyClassWeights,
  standardizeRows,
  standardizeSequences,
} from './samples';

function poseTake(times: number[]): Take {
  return {
    participant: 'P1',
    session: 1,
    n: 1,
    task: 'pose',
    label: 'open',
    hand: 'main',
    durationMs: 8000,
    cueMs: null,
    hz: 0,
    aspect: 1.777,
    latencyMs: 0,
    frames: times.map((t) => ({ t, hand: makeOpenHand(), pose: makePoseFrame() })),
  };
}

function movingTake(task: 'motion' | 'idle' = 'motion', sparse = false, peakAtCue = false): Take {
  const baseHand = makeOpenHand();
  const baseWrist = baseHand.image[0];
  if (!baseWrist) throw new Error('Synthetic hand must have a wrist image point.');
  const shoulder: PoseLandmark = {
    x: baseWrist.x + 0.1,
    y: baseWrist.y,
    z: 0,
    visibility: 1,
  };
  const rightShoulder: PoseLandmark = {
    x: shoulder.x - 0.2,
    y: shoulder.y,
    z: 0,
    visibility: 1,
  };
  const frameTimes = sparse ? [1200, 1300, 1400] : Array.from({ length: 31 }, (_, i) => i * 100);
  const frames = frameTimes.map((t) => {
    const offset = peakAtCue
      ? t < 1300
        ? 0
        : -0.08
      : t < 1300
        ? 0
        : t < 1400
          ? -0.005
          : t < 1500
            ? -0.01
            : t < 1600
              ? -0.015
              : t < 1700
                ? -0.02
                : t < 1800
                  ? -0.025
                  : t < 1900
                    ? -0.03
                    : -0.08;
    const hand = makeOpenHand({ center: { x: 0.5 + offset, y: 0.5 } });
    const wrist = hand.image[0];
    if (!wrist) throw new Error('Synthetic hand must have a wrist image point.');
    const elbow: PoseLandmark = {
      x: (shoulder.x + wrist.x) / 2,
      y: (shoulder.y + wrist.y) / 2,
      z: 0,
      visibility: 1,
    };
    const pose = makePoseFrame({
      11: shoulder,
      12: rightShoulder,
      13: elbow,
      14: { x: rightShoulder.x - 0.04, y: rightShoulder.y + 0.04, z: 0, visibility: 1 },
      15: { x: wrist.x, y: wrist.y, z: 0, visibility: 1 },
      16: { x: rightShoulder.x - 0.08, y: rightShoulder.y + 0.08, z: 0, visibility: 1 },
    });
    return { t, hand, pose };
  });
  return {
    participant: 'P2',
    session: 1,
    n: task === 'motion' ? 2 : 3,
    task,
    label: task === 'motion' ? 'swipeRight' : 'idle.desk',
    hand: 'main',
    durationMs: task === 'motion' ? 3000 : 15000,
    cueMs: task === 'motion' ? 1200 : null,
    hz: 10,
    aspect: 1,
    latencyMs: 0,
    frames: frames.reverse(),
  };
}

/** A take whose wrist is moved by `offset(t)` (fractions of the picture); null = no hand then. */
function armTake(
  times: number[],
  offset: (t: number) => [number, number] | null,
  overrides: Partial<Take> = {},
): Take {
  const start = makeOpenHand().image[0] ?? { x: 0.5, y: 0.5, z: 0 };
  const shoulder = { x: start.x + 0.1, y: start.y, z: 0, visibility: 1 };
  return {
    participant: 'P4',
    session: 2,
    n: 7,
    task: 'motion',
    label: 'swipeRight',
    hand: 'main',
    durationMs: 3000,
    cueMs: 1200,
    hz: 10,
    aspect: 1.5,
    latencyMs: 0,
    ...overrides,
    frames: times.map((t) => {
      const moved = offset(t);
      const [dx, dy] = moved ?? [0, 0];
      const hand = makeOpenHand({ center: { x: 0.5 + dx, y: 0.5 + dy } });
      const wrist = { ...start, ...hand.image[0], z: 0, visibility: 1 };
      const pose = makePoseFrame({
        11: shoulder,
        12: { ...shoulder, x: shoulder.x - 0.2 },
        13: { ...wrist, x: (shoulder.x + wrist.x) / 2, y: (shoulder.y + wrist.y) / 2 + 0.03 },
        15: wrist,
        16: { ...shoulder, x: shoulder.x - 0.9, y: shoulder.y + 0.9 },
      });
      return { t, hand: moved && hand, pose };
    }),
  };
}

const every100 = (last: number) => Array.from({ length: last / 100 + 1 }, (_, i) => i * 100);
const positives = (take: Take) => buildMotionSamples([take]).filter((s) => s.label !== 'none');
const peak = (take: Take) => positives(take)[0]?.peakMs;

describe('motion windows', () => {
  const swipe = armTake(every100(3000), (t) => [t < 1900 ? 0 : -0.08, 0]);

  it('carry the class index, the person and the features of their own second', () => {
    const samples = buildMotionSamples([swipe]);
    expect(samples.filter((s) => s.label === 'none').map((s) => s.endMs)).toEqual([800, 1000]);
    expect(samples).toHaveLength(9);
    for (const sample of samples) {
      expect(sample).toMatchObject({ participant: 'P4', session: 2, takeN: 7 });
      expect(sample.y).toBe(MOTION_LABELS.indexOf(sample.label));
      const buffer = createMotionBuffer();
      for (const { t, hand, pose } of swipe.frames) {
        if (t <= sample.endMs) buffer.push(t, armSample(hand, pose, 1.5));
      }
      const window = buffer.windowAt(sample.endMs);
      if (!window) throw new Error('The take has a frame at every grid point.');
      expect(sample.x).toEqual(motionFeatures(window));
      expect(sample.sequence).toEqual(motionSequence(window));
    }
  });

  it('have their last point, whatever the frame times: the app always has it', () => {
    const times = Array.from({ length: 90 }, (_, i) => 7 + i * 33 + (i % 3) * 5);
    const samples = buildMotionSamples([
      armTake(times, (t) => [t < 1900 ? 0 : -0.08, 0]),
      armTake(times, () => [0, 0], { task: 'idle', label: 'idle.desk', cueMs: null }),
    ]).filter((s) => s.endMs < 2900);
    expect(samples.length).toBeGreaterThan(15);
    expect(samples.map((s) => s.sequence.at(-1))).toEqual(samples.map(() => 1));
  });

  it('find the fastest movement, not the longest, in both directions, after the cue', () => {
    const gaps = every100(3000).filter((t) => t !== 1500 && t !== 2100);
    const step = armTake(gaps, (t) => [t < 1600 ? 0 : t < 2000 ? -0.03 : -0.05, 0]);
    expect(peak(step)).toBe(2000);
    const raise = armTake(every100(3000), (t) => [t < 1500 ? 0 : -0.005, t < 1900 ? 0 : -0.08], {
      label: 'raise',
    });
    expect(peak(raise)).toBe(1900);
    const early = armTake(every100(3000), (t) => [t < 600 ? 0 : t < 1900 ? -0.06 : -0.08, 0]);
    expect(peak(early)).toBe(1900);
  });

  it('find a movement during which the hand was lost', () => {
    const lost = armTake(every100(3000), (t) =>
      t === 1800 || t === 1900 ? null : [t < 1800 ? 0 : t < 2500 ? -0.08 : -0.085, 0],
    );
    expect(peak(lost)).toBe(2000);
  });

  it('end inside the take', () => {
    const late = armTake([...every100(3000), 3100, 3200], (t) => [t < 2900 ? 0 : -0.08, 0]);
    expect(positives(late).map((s) => s.endMs)).toEqual([2600, 2700, 2800, 2900, 3000]);
  });

  it.each([
    ['pose', 'open', 8000],
    ['idle', 'idle.desk', 15000],
  ] as const)('take a "none" every 200 ms from a whole %s take', (task, label, durationMs) => {
    const still = armTake(every100(durationMs), () => [0, 0], {
      task,
      label,
      durationMs,
      cueMs: null,
    });
    const samples = buildMotionSamples([still]);
    expect(samples.map((s) => s.endMs)).toEqual(
      Array.from({ length: durationMs / 200 - 3 }, (_, i) => 800 + i * 200),
    );
    expect(new Set(samples.map((s) => s.label))).toEqual(new Set(['none']));
  });
});

describe('gesture training samples', () => {
  it('sorts pose frames and skips the first 500 ms before creating features', () => {
    const take = poseTake([700, 300, 500]);
    const samples = buildPoseSamples([take], { augment: false });

    expect(samples.map((sample) => sample.timeMs)).toEqual([500, 700]);
    expect(samples.every((sample) => sample.label === 'open' && sample.participant === 'P1')).toBe(
      true,
    );
  });

  it('adds one seeded rotated and jittered pose copy without changing class or person', () => {
    const take = poseTake([700]);
    const original = take.frames[0]?.hand?.world.map((point) => ({ ...point }));
    const samples = buildPoseSamples([take], { seed: 11 });
    const repeated = buildPoseSamples([take], { seed: 11 });

    expect(samples).toHaveLength(2);
    expect(samples.map((sample) => sample.augmented)).toEqual([false, true]);
    expect(samples[1]?.x).toEqual(repeated[1]?.x);
    expect(
      samples.every(
        (sample) => sample.y === POSE_LABELS.indexOf('open') && sample.participant === 'P1',
      ),
    ).toBe(true);
    expect(samples[0]?.x.slice(0, 60)).not.toEqual(samples[1]?.x.slice(0, 60));
    for (let index = 60; index < 65; index++) {
      expect(samples[1]?.x[index]).toBeCloseTo(samples[0]?.x[index] ?? 0, 12);
    }
    expect(take.frames[0]?.hand?.world).toEqual(original);
  });

  it('turns copies by up to 15 degrees in the picture plane, with a jitter of 0.01', () => {
    const hand = makePinchedHand();
    const take = { ...poseTake([]), label: 'grab' as const };
    take.frames = Array.from({ length: 200 }, (_, i) => ({ t: 600 + i, hand, pose: null }));
    const samples = buildPoseSamples([take]);
    const original = samples[0]?.x ?? new Float64Array(65);
    const at = (x: Float64Array, i: number) => x[i] ?? Number.NaN;
    const degrees: number[] = [];
    const depth: number[] = [];
    for (const { x } of samples.filter((sample) => sample.augmented)) {
      let dot = 0;
      let cross = 0;
      for (let i = 0; i < 60; i += 3) {
        dot += at(original, i) * at(x, i) + at(original, i + 1) * at(x, i + 1);
        cross += at(original, i) * at(x, i + 1) - at(original, i + 1) * at(x, i);
        depth.push(at(x, i + 2) - at(original, i + 2));
      }
      degrees.push((Math.atan2(cross, dot) * 180) / Math.PI);
    }
    const jitter = Math.sqrt(depth.reduce((sum, d) => sum + d * d, 0) / depth.length);
    expect(jitter).toBeGreaterThan(0.009);
    expect(jitter).toBeLessThan(0.011);
    expect(Math.max(...degrees)).toBeGreaterThan(12);
    expect(Math.min(...degrees)).toBeLessThan(-12);
    expect(Math.max(...degrees.map(Math.abs))).toBeLessThan(15.5);
    expect(buildPoseSamples([take], { seed: 2 })[1]?.x).not.toEqual(samples[1]?.x);
  });

  it('aligns positive motion windows to the peak and creates pre-cue and idle negatives', () => {
    const motion = movingTake();
    const idle = movingTake('idle');
    const samples = buildMotionSamples([motion, idle]);
    const positives = samples.filter(
      (sample) => sample.takeN === motion.n && sample.label === 'swipeRight',
    );
    const negatives = samples.filter(
      (sample) => sample.takeN === motion.n && sample.label === 'none',
    );
    const idleNegatives = samples.filter(
      (sample) => sample.takeN === idle.n && sample.label === 'none',
    );

    expect(positives.map((sample) => sample.endMs)).toEqual([
      1600, 1700, 1800, 1900, 2000, 2100, 2200,
    ]);
    expect(positives.every((sample) => sample.peakMs === 1900 && sample.x.length === 17)).toBe(
      true,
    );
    expect(positives.every((sample) => sample.sequence.length === 88)).toBe(true);
    expect(negatives.length).toBeGreaterThan(0);
    expect(negatives.every((sample) => sample.endMs < 1200)).toBe(true);
    expect(idleNegatives.some((sample) => sample.endMs === 1000)).toBe(true);
  });

  it('drops positive windows whose motion window has too many missing points', () => {
    const samples = buildMotionSamples([movingTake('motion', true)]);

    expect(samples.filter((sample) => sample.label === 'swipeRight')).toEqual([]);
  });

  it('clamps the peak search to the take end', () => {
    const take = movingTake();
    take.durationMs = 1800;
    const samples = buildMotionSamples([take]);
    const positives = samples.filter((sample) => sample.label === 'swipeRight');

    expect(positives.length).toBeGreaterThan(0);
    expect(positives.every((sample) => (sample.peakMs ?? Infinity) <= take.durationMs)).toBe(true);
  });

  it('gives a positive window precedence over a colliding pre-cue negative', () => {
    const samples = buildMotionSamples([movingTake('motion', false, true)]);
    const atEarliestPositive = samples.filter((sample) => sample.endMs === 1000);

    expect(atEarliestPositive).toHaveLength(1);
    expect(atEarliestPositive[0]?.label).toBe('swipeRight');
  });

  it('computes inverse-frequency weights with mean one', () => {
    const weights = inverseFrequencyClassWeights([0, 0, 1], 2);

    expect(weights[0]).toBeCloseTo(2 / 3, 14);
    expect(weights[1]).toBeCloseTo(4 / 3, 14);
    expect(weights.reduce((sum, weight) => sum + weight, 0) / weights.length).toBeCloseTo(1, 14);
    expect(() => inverseFrequencyClassWeights([0, 0], 2)).toThrow(
      'Every class needs at least one training example.',
    );
  });

  it('uses population standard deviation and the classifier floor for constant features', () => {
    const rows = [
      [1, 4],
      [1, 6],
    ];
    const standardizer = fitStandardizer(rows);
    const standardized = standardizeRows(rows, standardizer);

    expect(standardizer.mean).toEqual([1, 5]);
    expect(standardizer.std).toEqual([1e-6, 1]);
    expect(standardized[0]?.[0]).toBe(0);
    expect(standardized[0]?.[1]).toBe(-1);
  });

  it('standardizes each sequence channel across every time step', () => {
    const sequences = [[1, 10, 3, 14]];
    const standardizer = fitSequenceStandardizer(sequences, 2, 2);
    const standardized = standardizeSequences(sequences, standardizer, 2, 2);

    expect(standardizer.mean).toEqual([2, 12]);
    expect(standardizer.std).toEqual([1, 2]);
    expect(Array.from(standardized[0] ?? [])).toEqual([-1, -1, 1, 1]);
  });
});
