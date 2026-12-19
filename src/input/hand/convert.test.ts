import { describe, expect, it } from 'vitest';
import { handFramesOf, posesOf, type RawHandResult } from './convert';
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
    const [f] = handFramesOf(hand('Left'), 4 / 3);
    expect(f?.handedness).toBe('Left');
    expect(f?.image).toHaveLength(21);
    expect(f?.world[3]).toEqual({ x: 3 / 21, y: 0.5, z: -0.03 });
    // Only x, y, z travel to the page: no MediaPipe extras.
    expect(Object.keys(f?.image[0] ?? {})).toEqual(['x', 'y', 'z']);
  });

  it('is empty with no hand, a short list or an unknown side', () => {
    expect(handFramesOf({ landmarks: [], worldLandmarks: [], handedness: [] }, 4 / 3)).toEqual([]);
    expect(handFramesOf({ ...hand(), landmarks: [pts(20)] }, 4 / 3)).toEqual([]);
    expect(handFramesOf(hand(''), 4 / 3)).toEqual([]);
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
    expect(handFramesOf(at(0.2, 0.8), 4 / 3)).toHaveLength(2);
    expect(handFramesOf(at(0.5, 0.505), 4 / 3)).toHaveLength(1);
    expect(handFramesOf(at(0.2, 0.8, 0.805, 0.5), 4 / 3)).toHaveLength(3);
    const broken = at(0.2, 0.8);
    const bad = (broken.landmarks[1] ?? []).map((p, k) => (k === 12 ? { ...p, x: Number.NaN } : p));
    expect(
      handFramesOf({ ...broken, landmarks: [broken.landmarks[0] ?? [], bad] }, 4 / 3),
    ).toHaveLength(1);
    // Crossed: one wrist in front of the other, the fingers apart.
    const crossed = at(0.5, 0.5);
    const wrist = crossed.landmarks[1]?.[0] ?? { x: 0, y: 0, z: 0 };
    const turned = (crossed.landmarks[1] ?? []).map((p) => ({
      ...p,
      x: wrist.x + (p.y - wrist.y),
      y: wrist.y + (p.x - wrist.x),
    }));
    const landmarks = [crossed.landmarks[0] ?? [], turned];
    expect(handFramesOf({ ...crossed, landmarks }, 4 / 3)).toHaveLength(2);
    // Side by side on a wide picture: 60 pixels apart, a palm of 72 pixels.
    const hands = [0, 60].map((x) =>
      pts(21).map((_, i) => ({ x: (600 + x) / 1280, y: (400 - 8 * i) / 720, z: 0 })),
    );
    expect(handFramesOf({ ...crossed, landmarks: hands }, 1280 / 720)).toHaveLength(2);
  });
});

describe('posesOf', () => {
  it('keeps 33 points of every body with their visibility', () => {
    const poses = posesOf({
      landmarks: [pts(33, { visibility: 0.9 }), pts(33, { visibility: 0.2 })],
    });
    expect(poses).toHaveLength(2);
    expect(poses[0]?.image).toHaveLength(33);
    expect(poses[0]?.image[11]?.visibility).toBe(0.9);
    expect(poses[1]?.image[11]?.visibility).toBe(0.2);
  });

  it('leaves out a short list', () => {
    expect(posesOf({ landmarks: [] })).toEqual([]);
    expect(posesOf({ landmarks: [pts(12), pts(33)] })).toHaveLength(1);
  });
});
