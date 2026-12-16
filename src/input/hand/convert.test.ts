import { describe, expect, it } from 'vitest';
import { handFramesOf, poseFrameOf, type RawHandResult } from './convert';
import { makeSyntheticHand } from './testing';

const pts = (n: number, extra: object = {}) =>
  Array.from({ length: n }, (_, i) => ({ x: i / n, y: 0.5, z: -0.01 * i, ...extra }));

const hand = (side = 'Right'): RawHandResult => ({
  landmarks: [pts(21, { visibility: 0, presence: 0 })],
  worldLandmarks: [pts(21)],
  handedness: [[{ categoryName: side }]],
});

describe('handFramesOf', () => {
  it('copies the first hand as plain points and keeps the side', () => {
    const [f] = handFramesOf(hand('Left'));
    expect(f?.handedness).toBe('Left');
    expect(f?.image).toHaveLength(21);
    expect(f?.world[3]).toEqual({ x: 3 / 21, y: 0.5, z: -0.03 });
    // Only x, y, z travel to the page: no MediaPipe extras.
    expect(Object.keys(f?.image[0] ?? {})).toEqual(['x', 'y', 'z']);
  });

  it('is empty with no hand, a short list or an unknown side', () => {
    expect(handFramesOf({ landmarks: [], worldLandmarks: [], handedness: [] })).toEqual([]);
    expect(handFramesOf({ ...hand(), landmarks: [pts(20)] })).toEqual([]);
    expect(handFramesOf(hand(''))).toEqual([]);
  });

  it('gives both hands, but one hand reported twice only once', () => {
    const at = (...xs: number[]): RawHandResult => {
      const hands = xs.map((x) => makeSyntheticHand({ center: { x, y: 0.5 } }));
      return {
        landmarks: hands.map((h) => h.image),
        worldLandmarks: hands.map((h) => h.world),
        handedness: hands.map((h) => [{ categoryName: h.handedness }]),
      };
    };
    expect(handFramesOf(at(0.2, 0.8))).toHaveLength(2);
    expect(handFramesOf(at(0.5, 0.505))).toHaveLength(1);
    // Crossed: one wrist in front of the other, the fingers apart.
    const crossed = at(0.5, 0.5);
    const wrist = crossed.landmarks[1]?.[0] ?? { x: 0, y: 0, z: 0 };
    const turned = (crossed.landmarks[1] ?? []).map((p) => ({
      ...p,
      x: wrist.x + (p.y - wrist.y),
      y: wrist.y + (p.x - wrist.x),
    }));
    const landmarks = [crossed.landmarks[0] ?? [], turned];
    expect(handFramesOf({ ...crossed, landmarks })).toHaveLength(2);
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
