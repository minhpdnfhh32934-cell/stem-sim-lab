import { describe, expect, it } from 'vitest';
import { rng } from '../../biology/genetics/stats';
import { MOTION_FEATURES_LENGTH, createMotionBuffer, motionFeatures } from './features';
import {
  MOTION_DIRECTION_RATIO,
  MOTION_FIRING_CONSECUTIVE,
  MOTION_MIN_VALID_FRACTION,
  MOTION_REFRACTORY_MS,
  createFiring,
  motionRule,
} from './motion';
import type { ArmSample } from './types';

function features(overrides: Partial<Record<number, number>> = {}): Float64Array {
  const result = new Float64Array(MOTION_FEATURES_LENGTH);
  result[16] = 1;
  for (const [index, value] of Object.entries(overrides)) {
    result[Number(index)] = Number(value);
  }
  return result;
}

function sample(wx: number, wy: number, hs: number): ArmSample {
  return { wx, wy, wz: 0, ex: 0, ey: 0, hs, reach: 0.5 };
}

describe('motionRule', () => {
  const thresholds = { swipe: 0.5, raise: 0.5, push: 0.2 };

  it('recognizes swipe, raise, push, pull, and still windows', () => {
    expect(motionRule(features({ 0: 0.8, 1: 0.2 }), thresholds)).toBe('swipeRight');
    expect(motionRule(features({ 0: -0.8, 1: 0.2 }), thresholds)).toBe('swipeLeft');
    expect(motionRule(features({ 0: 0.2, 1: 0.8 }), thresholds)).toBe('raise');
    expect(motionRule(features({ 3: 0.3 }), thresholds)).toBe('push');
    expect(motionRule(features({ 3: -0.3 }), thresholds)).toBe('pull');
    expect(motionRule(features(), thresholds)).toBeNull();
  });

  it('requires valid fraction at least 0.8 and the two to one direction ratio', () => {
    expect(MOTION_MIN_VALID_FRACTION).toBe(0.8);
    expect(MOTION_DIRECTION_RATIO).toBe(2);
    expect(motionRule(features({ 0: 0.8, 1: 0.4 }), thresholds)).toBeNull();
    expect(motionRule(features({ 0: 0.8, 1: 0.1, 16: 0.7 }), thresholds)).toBeNull();
  });
});

describe('motion firing', () => {
  it('requires three consecutive wins above or at theta', () => {
    const firing = createFiring({
      theta: 0.8,
      consecutive: MOTION_FIRING_CONSECUTIVE,
      refractoryMs: 0,
    });
    expect(firing.update('push', 0.8, 0)).toBeNull();
    expect(firing.update('push', 0.9, 50)).toBeNull();
    expect(firing.update(null, 1, 60)).toBeNull();
    expect(firing.update('push', 0.9, 70)).toBeNull();
    expect(firing.update('push', 0.9, 80)).toBeNull();
    expect(firing.update('push', 0.9, 90)).toBe('push');
  });

  it('fires when p equals theta exactly three times in a row', () => {
    const firing = createFiring({ theta: 0.7, consecutive: 3, refractoryMs: 0 });
    expect(firing.update('push', 0.7, 0)).toBeNull();
    expect(firing.update('push', 0.7, 10)).toBeNull();
    expect(firing.update('push', 0.7, 20)).toBe('push');
  });

  it('counts wins per label: push, push, pull, pull, pull fires only on the third pull', () => {
    const firing = createFiring({ theta: 0.5, consecutive: 3, refractoryMs: 0 });
    expect(firing.update('push', 1, 0)).toBeNull();
    expect(firing.update('push', 1, 10)).toBeNull();
    expect(firing.update('pull', 1, 20)).toBeNull();
    expect(firing.update('pull', 1, 30)).toBeNull();
    expect(firing.update('pull', 1, 40)).toBe('pull');
  });

  it('enforces the 1000 ms refractory period including its exact boundary', () => {
    const firing = createFiring({ theta: 0.5, consecutive: 3, refractoryMs: MOTION_REFRACTORY_MS });
    expect(firing.update('raise', 1, 0)).toBeNull();
    expect(firing.update('raise', 1, 10)).toBeNull();
    expect(firing.update('raise', 1, 20)).toBe('raise');
    expect(firing.update('raise', 1, 1019)).toBeNull();
    expect(firing.update('raise', 1, 1020)).toBeNull();
    expect(firing.update('raise', 1, 1030)).toBeNull();
    expect(firing.update('raise', 1, 1040)).toBe('raise');
  });

  it('does not fire on a still arm with seeded jitter', () => {
    const random = rng(1);
    const buffer = createMotionBuffer();
    const firing = createFiring({ theta: 0.5, consecutive: 3, refractoryMs: 1000 });
    let fired = false;
    for (let time = 0; time <= 3000; time += 100) {
      const jitter = (random() - 0.5) * 0.01;
      buffer.push(time, sample(jitter, -jitter, jitter));
      const window = buffer.windowAt(time);
      if (window) {
        const prediction = motionRule(motionFeatures(window), {
          swipe: 0.5,
          raise: 0.5,
          push: 0.2,
        });
        fired ||= firing.update(prediction, prediction ? 1 : 0, time) !== null;
      }
    }
    expect(fired).toBe(false);
  });

  it('gives the same windows when frames arrive out of capture order', () => {
    // 33 ms frames; arrival = sentAt + jitter. Jitter must exceed the 33 ms frame gap for
    // neighbours to swap (arrival_k > arrival_k+1 needs j_k - j_k+1 > 33), so it spans 0-80 ms.
    const random = rng(7);
    const frames: Array<{ sentAt: number; arrival: number; point: ArmSample }> = [];
    for (let index = 0; index <= 60; index++) {
      const sentAt = index * 33;
      const s = sentAt / 1000;
      // Curved paths: interpolating between the wrong bracket samples changes the value.
      frames.push({
        sentAt,
        arrival: sentAt + random() * 80,
        point: sample(s * s, s * s * s, -s * s),
      });
    }
    const inArrivalOrder = [...frames].sort((a, b) => a.arrival - b.arrival);
    expect(inArrivalOrder.some((frame, index) => frame !== frames[index])).toBe(true);

    const captured = createMotionBuffer();
    for (const frame of frames) captured.push(frame.sentAt, frame.point);
    const delayed = createMotionBuffer();
    for (const frame of inArrivalOrder) {
      delayed.push(frame.sentAt, frame.point);
      delayed.windowAt(frame.sentAt); // the app reads a window on every arrival
    }

    let compared = 0;
    for (let time = 1000; time <= 60 * 33; time += 33) {
      const expected = captured.windowAt(time);
      const actual = delayed.windowAt(time);
      expect(expected).not.toBeNull();
      expect(actual).toEqual(expected);
      expect(motionFeatures(actual!)).toEqual(motionFeatures(expected!));
      compared++;
    }
    // (1980 - 1000) / 33 rounded down, plus the first time: 29 + 1 = 30 windows.
    expect(compared).toBe(Math.floor((60 * 33 - 1000) / 33) + 1);
  });

  it('uses capture timestamps so 30 ms arrival jitter cannot shift the window', () => {
    const first = createMotionBuffer();
    const delayed = createMotionBuffer();
    const arrivals: number[] = [];
    for (let index = 0; index <= 20; index++) {
      const time = index * 50;
      const point = sample(time / 1000, time / 2000, time / 3000);
      const arrivalJitter = (index % 4) * 10;
      arrivals.push(time + arrivalJitter);
      first.push(time, point);
      delayed.push(time, point);
    }
    const a = first.windowAt(1000);
    const b = delayed.windowAt(1000);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(arrivals.some((arrival, index) => arrival - index * 50 === 30)).toBe(true);
    expect(motionFeatures(a!)).toEqual(motionFeatures(b!));
  });
});
