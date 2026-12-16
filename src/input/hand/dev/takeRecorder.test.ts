import { describe, expect, it } from 'vitest';
import { makeOpenHand, makePoseFrame } from '../testing';
import type { TapFrame } from '../types';
import { recordTakeFrames } from './takeRecorder';

function tap(sentAt: number, latencyMs: number, nullFrame = false): TapFrame {
  return {
    sentAt,
    hands: [],
    tracked: [null, null],
    hand: nullFrame ? null : makeOpenHand(),
    pose: nullFrame ? null : makePoseFrame(),
    box: { cx: 0.5, cy: 0.5, w: 0.6, h: 0.5 },
    aspect: 16 / 9,
    latencyMs,
  };
}

describe('recordTakeFrames', () => {
  it('rounds frame data and keeps pose landmarks 11 through 16 only', () => {
    const hand = makeOpenHand();
    hand.world[0] = { x: 0.1234567, y: -0.1234567, z: 1.2345678 };
    hand.image[0] = { x: 0.123456, y: -0.123456, z: 1.234567 };
    const pose = makePoseFrame();
    pose.image[11] = { x: 0.11116, y: 0.22226, z: 0.33336, visibility: 0.876 };
    pose.image[12] = { x: 0.44446, y: 0.55556, z: 0.66666 };
    const result = recordTakeFrames(
      [{ ...tap(1000.4, 8.2), hand, pose }, tap(1099.8, 12.8)],
      1000,
      100,
    );

    expect(result.frames).toHaveLength(2);
    expect(result.frames[0]?.t).toBe(0);
    expect(result.frames[1]?.t).toBe(100);
    expect(result.frames[0]?.h?.w.slice(0, 3)).toEqual([0.12346, -0.12346, 1.23457]);
    expect(result.frames[0]?.h?.i.slice(0, 3)).toEqual([0.1235, -0.1235, 1.2346]);
    expect(result.frames[0]?.a?.p.slice(0, 3)).toEqual([0.1112, 0.2223, 0.3334]);
    expect(result.frames[0]?.a?.v[0]).toBe(0.88);
    expect(result.frames[0]?.a?.v[1]).toBe(1);
    expect(result.frames[0]?.a?.p).toHaveLength(18);
    expect(result.frames[0]?.a?.v).toHaveLength(6);
    expect(result.aspect).toBe(1.778);
  });

  it('uses a half-open time window, keeps null frames, median latency, and computed Hz', () => {
    const result = recordTakeFrames(
      [tap(99, 1), tap(100, 10.2, true), tap(125, 20.6), tap(150, 99)],
      100,
      50,
    );
    expect(result.frames).toHaveLength(2);
    expect(result.frames[0]).toEqual({ t: 0, h: null, a: null });
    expect(result.frames[1]?.t).toBe(25);
    expect(result.latencyMs).toBe(15);
    expect(result.hz).toBe(40);
  });

  it('takes the median of unsorted latencies (odd count)', () => {
    // Sorted: [10, 21, 31] -> middle 21. Unsorted middle would be 10.
    const result = recordTakeFrames([tap(0, 31), tap(1, 10), tap(2, 21)], 0, 10);
    expect(result.latencyMs).toBe(21);
    expect(result.hz).toBe(300);
  });

  it('takes the median of unsorted latencies (even count) and rounds it', () => {
    // Sorted: [1, 10.2, 20.6, 99] -> (10.2 + 20.6) / 2 = 15.4 -> round -> 15.
    const result = recordTakeFrames([tap(0, 20.6), tap(1, 99), tap(2, 10.2), tap(3, 1)], 0, 10);
    expect(result.latencyMs).toBe(15);
  });
});
