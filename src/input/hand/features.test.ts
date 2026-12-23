import { describe, expect, it } from 'vitest';
import { makeOpenHand } from './testing';
import { makePoseFrame } from './testing';
import {
  ARM_SIDE_MAX_DISTANCE,
  HAND_FEATURES_LENGTH,
  MOTION_FEATURES_LENGTH,
  MOTION_GRID_POINTS,
  MOTION_SEQUENCE_LENGTH,
  MOTION_STEP_INPUTS,
  armSample,
  createMotionBuffer,
  handFeatures,
  motionFeatures,
  motionSequence,
  type MotionWindow,
} from './features';
import type { ArmSample, HandFrame, Point3 } from './types';

/** An open hand whose image wrist (0) and middle MCP (9) are placed exactly. */
function handAt(i0: Point3, i9: Point3): HandFrame {
  const hand = makeOpenHand();
  const image = hand.image.map((point) => ({ ...point }));
  image[0] = i0;
  image[9] = i9;
  return { ...hand, image };
}

function expectSample(actual: ArmSample | null, expected: ArmSample): void {
  expect(actual).not.toBeNull();
  for (const key of Object.keys(expected) as Array<keyof ArmSample>) {
    expect(actual?.[key], key).toBeCloseTo(expected[key], 12);
  }
}

function translateAndScale(points: Point3[], scale: number, offset: Point3): Point3[] {
  return points.map((point) => ({
    x: point.x * scale + offset.x,
    y: point.y * scale + offset.y,
    z: point.z * scale + offset.z,
  }));
}

function mirrorX(points: Point3[]): Point3[] {
  return points.map((point) => ({ x: -point.x, y: point.y, z: point.z }));
}

function armPose(
  hand: ReturnType<typeof makeOpenHand>,
  leftWrist = hand.image[0],
): ReturnType<typeof makePoseFrame> {
  if (!leftWrist) {
    throw new Error('Synthetic hand has no wrist.');
  }
  return makePoseFrame({
    11: { x: 0.6, y: 0.4, z: 0, visibility: 1 },
    12: { x: 0.4, y: 0.5, z: 0, visibility: 1 },
    13: { x: 0.54, y: 0.52, z: 0, visibility: 1 },
    15: { x: leftWrist.x, y: leftWrist.y, z: 0, visibility: 1 },
    16: { x: 0.15, y: 0.85, z: 0, visibility: 1 },
  });
}

function sampleAt(tMs: number): ArmSample {
  const t = tMs / 1000;
  return { wx: t, wy: 2 * t, wz: -t, ex: 3 * t, ey: -2 * t, hs: t / 2, reach: t / 4 };
}

describe('hand and arm features', () => {
  it('has the specified feature lengths', () => {
    const hand = makeOpenHand();
    expect(handFeatures(hand.world, hand.handedness)).toHaveLength(HAND_FEATURES_LENGTH);
    const buffer = createMotionBuffer();
    for (let time = 0; time <= 1000; time += 100) {
      buffer.push(time, sampleAt(time));
    }
    const window = buffer.windowAt(1000);
    expect(window).not.toBeNull();
    expect(motionFeatures(window!)).toHaveLength(MOTION_FEATURES_LENGTH);
    expect(motionSequence(window!)).toHaveLength(MOTION_SEQUENCE_LENGTH);
  });

  it('is invariant to world translation and uniform scale', () => {
    const hand = makeOpenHand();
    const reference = handFeatures(hand.world, hand.handedness);
    const changed = handFeatures(
      translateAndScale(hand.world, 3.7, { x: -4, y: 2, z: 9 }),
      hand.handedness,
    );
    expect(reference).not.toBeNull();
    expect(changed).not.toBeNull();
    for (let index = 0; index < HAND_FEATURES_LENGTH; index++) {
      expect(changed?.[index]).toBeCloseTo(reference?.[index] ?? 0, 10);
    }
  });

  it('maps a mirrored left hand to the same canonical features as a right hand', () => {
    const hand = makeOpenHand({ handedness: 'Left' });
    const left = handFeatures(hand.world, 'Left');
    const right = handFeatures(mirrorX(hand.world), 'Right');
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    for (let index = 0; index < HAND_FEATURES_LENGTH; index++) {
      expect(right?.[index]).toBeCloseTo(left?.[index] ?? 0, 12);
    }
  });

  it('returns null for missing landmarks and a zero palm', () => {
    const hand = makeOpenHand();
    expect(handFeatures(hand.world.slice(0, 20), hand.handedness)).toBeNull();
    const zeroPalm = hand.world.map(() => ({ x: 1, y: 1, z: 1 }));
    expect(handFeatures(zeroPalm, hand.handedness)).toBeNull();
    const missing = hand.world.map((point) => ({ ...point }));
    missing[8] = { x: Number.NaN, y: 0, z: 0 };
    expect(handFeatures(missing, hand.handedness)).toBeNull();
  });

  it('caps pinch ratio and finger reach ratios at three', () => {
    const hand = makeOpenHand();
    hand.world[4] = { x: 100, y: 0, z: 0 };
    hand.world[8] = { x: -100, y: 0, z: 0 };
    const features = handFeatures(hand.world, hand.handedness);
    expect(features?.[60]).toBe(3);
    expect(features?.[61]).toBeLessThanOrEqual(3);
    expect(features?.[64]).toBeLessThanOrEqual(3);
  });

  it('chooses the arm by wrist distance, independent of handedness', () => {
    const hand = makeOpenHand({ handedness: 'Right' });
    const pose = armPose(hand);
    const rightLabel = { ...hand, handedness: 'Left' as const };
    const fromRightLabel = armSample(hand, pose, 16 / 9);
    const fromLeftLabel = armSample(rightLabel, pose, 16 / 9);
    expect(fromRightLabel).not.toBeNull();
    expect(fromLeftLabel).toEqual(fromRightLabel);

    const farPose = makePoseFrame({
      11: { x: 0.6, y: 0.4, z: 0, visibility: 1 },
      12: { x: 0.4, y: 0.5, z: 0, visibility: 1 },
      15: { x: 0.05, y: 0.05, z: 0, visibility: 1 },
      16: { x: 0.95, y: 0.95, z: 0, visibility: 1 },
    });
    expect(armSample(hand, farPose, 16 / 9)).toBeNull();
    expect(ARM_SIDE_MAX_DISTANCE).toBe(0.5);
  });

  it('uses learner-frame signs, scales hand size, and includes aspect in wx', () => {
    const hand = makeOpenHand({ center: { x: 0.45, y: 0.5 } });
    const pose = armPose(hand);
    const sample = armSample(hand, pose, 1);
    expect(sample).not.toBeNull();
    expect(sample?.wx).toBeGreaterThan(0);

    const enlarged = {
      ...hand,
      image: hand.image.map((point) => ({
        x: hand.image[0]!.x + (point.x - hand.image[0]!.x) * 1.5,
        y: hand.image[0]!.y + (point.y - hand.image[0]!.y) * 1.5,
        z: point.z,
      })),
    };
    expect(armSample(enlarged, pose, 1)?.hs).toBeGreaterThan(sample?.hs ?? 0);
    expect(armSample(hand, pose, 16 / 9)?.wx).not.toBeCloseTo(sample?.wx ?? 0, 4);
  });

  // Aspect 2: shoulders 11 (0.6, 0.5) and 12 (0.4, 0.5) give sw = hypot(0.2·2, 0) = 0.4.
  // Each arm is a 3-4-5 triangle in aspect-scaled units: |SE| = 0.3, |EW| = 0.4, |SW| = 0.5,
  // so reach = 0.5 / (0.3 + 0.4) = 5/7. The hand's i9 sits at scaled offset (±0.06, −0.08)
  // from i0, so hs = ln(hypot(0.06, 0.08) / 0.4) = ln(0.1 / 0.4) = ln(0.25).
  it('reads the left arm (11/13/15) when the hand wrist is on pose[15]', () => {
    const pose = makePoseFrame({
      11: { x: 0.6, y: 0.5, z: 0.1, visibility: 1 },
      12: { x: 0.4, y: 0.5, z: 0, visibility: 1 },
      13: { x: 0.6, y: 0.8, z: 0, visibility: 1 },
      15: { x: 0.8, y: 0.8, z: 0.3, visibility: 1 },
      14: { x: 0.3, y: 0.4, z: 0, visibility: 1 },
      16: { x: 0.1, y: 0.1, z: 0, visibility: 1 },
    });
    const hand = handAt({ x: 0.8, y: 0.8, z: 0 }, { x: 0.83, y: 0.72, z: 0 });
    expectSample(armSample(hand, pose, 2), {
      wx: -((0.8 - 0.6) * 2) / 0.4, // -1
      wy: -(0.8 - 0.5) / 0.4, // -0.75
      wz: (0.3 - 0.1) / 0.4, // 0.5
      ex: -((0.6 - 0.6) * 2) / 0.4, // 0
      ey: -(0.8 - 0.5) / 0.4, // -0.75
      hs: Math.log(0.1 / 0.4),
      reach: 0.5 / 0.7,
    });
  });

  it('reads the right arm (12/14/16) when the hand wrist is on pose[16] and pose[15] is far', () => {
    const pose = makePoseFrame({
      11: { x: 0.6, y: 0.5, z: 0, visibility: 1 },
      12: { x: 0.4, y: 0.5, z: 0.1, visibility: 1 },
      13: { x: 0.7, y: 0.4, z: 0, visibility: 1 },
      15: { x: 0.9, y: 0.1, z: 0, visibility: 1 },
      14: { x: 0.4, y: 0.8, z: 0, visibility: 1 },
      16: { x: 0.2, y: 0.8, z: 0.3, visibility: 1 },
    });
    const hand = handAt({ x: 0.2, y: 0.8, z: 0 }, { x: 0.17, y: 0.72, z: 0 });
    expectSample(armSample(hand, pose, 2), {
      wx: -((0.2 - 0.4) * 2) / 0.4, // +1: the learner's right is image −x
      wy: -(0.8 - 0.5) / 0.4,
      wz: (0.3 - 0.1) / 0.4,
      ex: -((0.4 - 0.4) * 2) / 0.4,
      ey: -(0.8 - 0.5) / 0.4,
      hs: Math.log(0.1 / 0.4),
      reach: 0.5 / 0.7,
    });
  });

  // Aspect 16/9: sw = hypot((0.6 − 0.42)·16/9, 0) = 0.32; W − S = (0.09, 0) → wx = −0.16/0.32;
  // i9 − i0 = (0.045, −0.06) → hypot(0.045·16/9, 0.06) = hypot(0.08, 0.06) = 0.1.
  it('multiplies x by the aspect in sw, wx and hs, and takes the log of the hand size', () => {
    const aspect = 16 / 9;
    const pose = makePoseFrame({
      11: { x: 0.6, y: 0.5, z: 0, visibility: 1 },
      12: { x: 0.42, y: 0.5, z: 0, visibility: 1 },
      13: { x: 0.6, y: 0.7, z: 0, visibility: 1 },
      15: { x: 0.69, y: 0.5, z: 0, visibility: 1 },
      16: { x: 0.1, y: 0.9, z: 0, visibility: 1 },
    });
    const hand = handAt({ x: 0.69, y: 0.5, z: 0 }, { x: 0.735, y: 0.44, z: 0 });
    const sample = armSample(hand, pose, aspect);
    const sw = 0.18 * aspect; // 0.32
    expect(sw).toBeCloseTo(0.32, 12);
    expect(sample?.wx).toBeCloseTo(-(0.09 * aspect) / sw, 12); // -0.5
    expect(sample?.wx).toBeCloseTo(-0.5, 12);
    expect(sample?.wy).toBeCloseTo(0, 12);
    expect(sample?.hs).toBeCloseTo(Math.log(0.1 / 0.32), 12);
  });
});

describe('hand feature values', () => {
  // Wrist w0 = (1, 2, 3); every other point is w0 + an offset. |w9 − w0| = 2 is the scale,
  // |w5 − w0| = 1 so normalising by w5 would double every value.
  const W0 = { x: 1, y: 2, z: 3 };
  const OFFSETS: Record<number, Point3> = {
    1: { x: 0.4, y: -0.6, z: 1 },
    4: { x: 0, y: 1.5, z: 0.6 }, // thumb tip
    5: { x: 1, y: 0, z: 0 },
    6: { x: 0, y: 1, z: 0 }, // index PIP, |.| = 1
    8: { x: 0, y: 1.5, z: 0 }, // index tip, |.| = 1.5
    9: { x: 0, y: 2, z: 0 },
    10: { x: 0, y: 0, z: 0 }, // middle PIP on the wrist: zero denominator
    12: { x: 0, y: 0, z: 0 }, // middle tip on the wrist too: 0/0 without the branch
    14: { x: 0, y: 2, z: 0 }, // ring PIP, |.| = 2
    16: { x: 0, y: 0.5, z: 0 }, // ring tip, |.| = 0.5
    18: { x: 0.3, y: 0.4, z: 0 }, // pinky PIP, |.| = 0.5
    20: { x: 0, y: 0, z: 2 }, // pinky tip, |.| = 2
  };
  function world(overrides: Record<number, Point3> = {}): Point3[] {
    return Array.from({ length: 21 }, (_, index) => {
      const offset = overrides[index] ?? OFFSETS[index] ?? { x: 0.1, y: 0.1, z: 0.1 };
      return index === 0
        ? { ...W0 }
        : { x: W0.x + offset.x, y: W0.y + offset.y, z: W0.z + offset.z };
    });
  }

  it('writes (m·dx, dy, dz) / |w9 − w0| per landmark, with m = −1 for a left hand', () => {
    const left = handFeatures(world(), 'Left');
    const right = handFeatures(world(), 'Right');
    // Landmark 1 → [0..2], landmark 5 → [(5 − 1)·3 ..] = [12..14].
    expect(left?.[0]).toBeCloseTo((-1 * 0.4) / 2, 12);
    expect(left?.[1]).toBeCloseTo(-0.6 / 2, 12);
    expect(left?.[2]).toBeCloseTo(1 / 2, 12);
    expect(left?.[12]).toBeCloseTo((-1 * 1) / 2, 12);
    expect(left?.[13]).toBeCloseTo(0, 12);
    expect(right?.[0]).toBeCloseTo(0.4 / 2, 12);
    expect(right?.[12]).toBeCloseTo(1 / 2, 12);
    // Landmark 9 → [24..26] = (0, 1, 0).
    expect(right?.[25]).toBeCloseTo(2 / 2, 12);
  });

  it('writes the pinch ratio |w4 − w8| / |w9 − w0| at [60], capped at 3', () => {
    expect(handFeatures(world(), 'Right')?.[60]).toBeCloseTo(0.6 / 2, 12);
    // Thumb tip 10 away from the index tip: 10 / 2 = 5, capped at 3.
    expect(handFeatures(world({ 4: { x: 0, y: 1.5, z: 10 } }), 'Right')?.[60]).toBe(3);
  });

  it('writes |w0 − tip| / |w0 − pip| at [61..64], clamped to [0, 3], and 3 on a zero PIP', () => {
    const features = handFeatures(world(), 'Left');
    expect(features?.[61]).toBeCloseTo(1.5 / 1, 12); // index 8/6
    expect(features?.[62]).toBe(3); // middle 12/10: zero denominator
    expect(features?.[63]).toBeCloseTo(0.5 / 2, 12); // ring 16/14
    expect(features?.[64]).toBe(3); // pinky 20/18: 2 / 0.5 = 4, clamped
  });
});

describe('motion windows and features', () => {
  it('produces the same linear motion features at 10, 20, and 30 Hz', () => {
    const windows = [10, 20, 30].map((hz) => {
      const buffer = createMotionBuffer();
      for (let index = 0; index <= hz; index++) {
        const time = (index * 1000) / hz;
        buffer.push(time, sampleAt(time));
      }
      return buffer.windowAt(1000);
    });
    const expected = motionFeatures(windows[0]!);
    for (const window of windows.slice(1)) {
      const actual = motionFeatures(window!);
      for (let index = 0; index < MOTION_FEATURES_LENGTH; index++) {
        expect(actual[index]).toBeCloseTo(expected[index] ?? 0, 9);
      }
    }
  });

  it('drops samples older than the 2000 ms buffer', () => {
    const buffer = createMotionBuffer();
    for (let time = -1000; time <= 1000; time += 100) {
      buffer.push(time, sampleAt(time));
    }
    expect(buffer.windowAt(1000)).not.toBeNull();
    buffer.push(3000, sampleAt(3000));
    expect(buffer.windowAt(1000)).toBeNull();
  });

  it('keeps a sample at exactly latest − 2000 ms and uses it on the grid', () => {
    const buffer = createMotionBuffer();
    for (let time = 1000; time <= 2000; time += 100) buffer.push(time, sampleAt(time));
    buffer.push(3000, sampleAt(3000)); // latest − 2000 = 1000: the 1000 ms sample stays
    const window = buffer.windowAt(2000);
    expect(window?.valid[0]).toBe(1);
    expect(window?.ch.wx[0]).toBeCloseTo(sampleAt(1000).wx, 12);
  });

  it('drops a sample at latest − 2001 ms, so it no longer brackets a grid point', () => {
    const buffer = createMotionBuffer();
    // Grid point 1000 is bracketed only by 999 and 1100 (both within 150 ms).
    buffer.push(999, sampleAt(999));
    for (let time = 1100; time <= 2000; time += 100) buffer.push(time, sampleAt(time));
    expect(buffer.windowAt(2000)?.valid[0]).toBe(1);
    buffer.push(2999, sampleAt(2999)); // latest − 2000 = 999: still kept
    expect(buffer.windowAt(2000)?.valid[0]).toBe(1);
    buffer.push(3000, sampleAt(3000)); // latest − 2000 = 1000: 999 is dropped
    expect(buffer.windowAt(2000)?.valid[0]).toBe(0);
  });

  it('marks imputed grid points invalid and returns null above three missing points', () => {
    // One lost sample is bridged (both neighbours within 150 ms); three in a row leave grid
    // points 400-600 with no bracketing pair close enough, so they are filled and marked invalid.
    const oneMissing = createMotionBuffer();
    for (let time = 0; time <= 1000; time += 100) {
      if (time !== 500) oneMissing.push(time, sampleAt(time));
    }
    expect(oneMissing.windowAt(1000)?.valid[5]).toBe(1);

    const threeMissing = createMotionBuffer();
    for (let time = 0; time <= 1000; time += 100) {
      if (![400, 500, 600].includes(time)) threeMissing.push(time, sampleAt(time));
    }
    const filled = threeMissing.windowAt(1000);
    expect(filled).not.toBeNull();
    expect([filled?.valid[4], filled?.valid[5], filled?.valid[6]]).toEqual([0, 0, 0]);
    expect(filled?.valid[3]).toBe(1);
    expect(filled?.ch.wx[5]).toBeCloseTo(sampleAt(500).wx, 12);

    const fourMissing = createMotionBuffer();
    for (let time = 0; time <= 1000; time += 100) {
      if (![100, 200, 300, 400].includes(time)) {
        fourMissing.push(time, sampleAt(time));
      }
    }
    expect(fourMissing.windowAt(1000)).toBeNull();
  });

  it('keeps the valid-fraction channel in motion features and sequence rows', () => {
    const buffer = createMotionBuffer();
    for (let time = 0; time <= 1000; time += 100) {
      buffer.push(time, sampleAt(time));
    }
    const window = buffer.windowAt(1000);
    expect(window).not.toBeNull();
    expect(motionFeatures(window!)[16]).toBe(1);
    expect(motionSequence(window!)[MOTION_GRID_POINTS * MOTION_STEP_INPUTS - 1]).toBe(1);
  });
});

describe('motion feature values', () => {
  // Channels in ARM_CHANNELS order: wx, wy, wz, ex, ey, hs, reach. Every c[0] that matters is
  // non-zero so a dropped "− c[0]" shows.
  const CHANNELS = {
    wx: [2, 3, 5, 4, 1, 2, 2, 2, 2, 2, 3],
    wy: [0, 0, 0, 0, 4, 0, 0, 0, 0, 0, -2],
    wz: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0.5],
    ex: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    ey: [7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7],
    hs: [-2, -2.5, -1, -2, -2, -2, -2, -2, -2, -2, -2],
    reach: [0.5, 0.6, 0.7, 0.8, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3],
  };
  const VALID = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1];
  const ORDER = ['wx', 'wy', 'wz', 'ex', 'ey', 'hs', 'reach'] as const;
  function knownWindow(): MotionWindow {
    return {
      ch: {
        wx: Float64Array.from(CHANNELS.wx),
        wy: Float64Array.from(CHANNELS.wy),
        wz: Float64Array.from(CHANNELS.wz),
        ex: Float64Array.from(CHANNELS.ex),
        ey: Float64Array.from(CHANNELS.ey),
        hs: Float64Array.from(CHANNELS.hs),
        reach: Float64Array.from(CHANNELS.reach),
      },
      valid: Uint8Array.from(VALID),
    };
  }

  it('computes every motion feature over [wx, wy, wz, hs, reach]', () => {
    const expected = [
      // [0..4] c[10] − c[0]
      3 - 2,
      -2 - 0,
      0.5 - -1,
      -2 - -2,
      0.3 - 0.5,
      // [5..9] max_k (c[k] − c[0]): wx 5 − 2, wy 4 − 0, wz 0.5 − (−1), hs −1 − (−2), reach 0.9 − 0.5
      3,
      4,
      1.5,
      1,
      0.4,
      // [10..14] min_k (c[k] − c[0]): wx 1 − 2, wy −2, wz 0, hs −2.5 − (−2), reach 0.3 − 0.5
      -1,
      -2,
      0,
      -0.5,
      -0.2,
      // [15] steepest step 3 → 4: hypot(1 − 4, 4 − 0) = 5 sw per grid step, × 10 Hz = 50
      50,
      // [16] 9 of 11 grid points valid
      9 / 11,
    ];
    const actual = motionFeatures(knownWindow());
    expect(actual).toHaveLength(expected.length);
    expected.forEach((value, index) => {
      expect(actual[index], `[${index}]`).toBeCloseTo(value, 12);
    });
  });

  it('lays motionSequence out as 11 rows of [7 channels − their k = 0 value, valid]', () => {
    const sequence = motionSequence(knownWindow());
    for (let k = 0; k < MOTION_GRID_POINTS; k++) {
      ORDER.forEach((channel, c) => {
        const values = CHANNELS[channel];
        expect(sequence[8 * k + c], `${channel}[${k}]`).toBeCloseTo(
          (values[k] ?? Number.NaN) - (values[0] ?? Number.NaN),
          12,
        );
      });
      expect(sequence[8 * k + 7], `valid[${k}]`).toBe(VALID[k]);
    }
    // Spot checks written out: wy at k = 4, ex at k = 10, valid at k = 2.
    expect(sequence[8 * 4 + 1]).toBe(4);
    expect(sequence[8 * 10 + 3]).toBe(20 - 10);
    expect(sequence[8 * 2 + 7]).toBe(0);
  });
});
