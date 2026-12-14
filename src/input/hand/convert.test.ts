import { describe, expect, it } from 'vitest';
import { handFrameOf, poseFrameOf, type RawHandResult } from './convert';

const pts = (n: number, extra: object = {}) =>
  Array.from({ length: n }, (_, i) => ({ x: i / n, y: 0.5, z: -0.01 * i, ...extra }));

const hand = (side = 'Right'): RawHandResult => ({
  landmarks: [pts(21, { visibility: 0, presence: 0 })],
  worldLandmarks: [pts(21)],
  handedness: [[{ categoryName: side }]],
});

describe('handFrameOf', () => {
  it('copies the first hand as plain points and keeps the side', () => {
    const f = handFrameOf(hand('Left'));
    expect(f?.handedness).toBe('Left');
    expect(f?.image).toHaveLength(21);
    expect(f?.world[3]).toEqual({ x: 3 / 21, y: 0.5, z: -0.03 });
    // Only x, y, z travel to the page: no MediaPipe extras.
    expect(Object.keys(f?.image[0] ?? {})).toEqual(['x', 'y', 'z']);
  });

  it('is null with no hand, a short list or an unknown side', () => {
    expect(handFrameOf({ landmarks: [], worldLandmarks: [], handedness: [] })).toBeNull();
    expect(handFrameOf({ ...hand(), landmarks: [pts(20)] })).toBeNull();
    expect(handFrameOf(hand(''))).toBeNull();
  });
});

describe('poseFrameOf', () => {
  it('keeps 33 points with their visibility', () => {
    const f = poseFrameOf({ landmarks: [pts(33, { visibility: 0.9 })] });
    expect(f?.image).toHaveLength(33);
    expect(f?.image[11]?.visibility).toBe(0.9);
  });

  it('is null with no body or a short list', () => {
    expect(poseFrameOf({ landmarks: [] })).toBeNull();
    expect(poseFrameOf({ landmarks: [pts(12)] })).toBeNull();
  });
});
