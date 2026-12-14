import { describe, expect, it } from 'vitest';
import { BOX_SCALE, DEFAULT_BOX, boxFromShoulders, toCanvas } from './mapping';
import { makePoseFrame } from './testing';
import { POSE } from './types';

describe('boxFromShoulders', () => {
  it('builds a box that is square in pixels centred between the shoulders', () => {
    const width = 1280;
    const height = 720;
    const aspect = width / height;
    const pose = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.6, y: 0.4, z: 0 },
      [POSE.RIGHT_SHOULDER]: { x: 0.4, y: 0.6, z: 0 },
    });

    const box = boxFromShoulders(pose, aspect);
    expect(box).not.toBeNull();
    expect(box!.cx).toBeCloseTo(0.5, 10);
    expect(box!.cy).toBeCloseTo(0.5, 10);
    expect(box!.w).toBeCloseTo(BOX_SCALE * 0.2, 10);
    expect(box!.h).toBeCloseTo(box!.w * aspect, 10);
    // Pixel width equals pixel height.
    expect(box!.w * width).toBeCloseTo(box!.h * height, 10);
  });

  it('supports a custom scale and returns null when shoulders are missing or coincident', () => {
    const pose = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.6, y: 0.5, z: 0 },
      [POSE.RIGHT_SHOULDER]: { x: 0.4, y: 0.5, z: 0 },
    });
    expect(boxFromShoulders(pose, 1, 3)?.w).toBeCloseTo(0.6, 10);

    const coincident = makePoseFrame({
      [POSE.LEFT_SHOULDER]: { x: 0.5, y: 0.5, z: 0 },
      [POSE.RIGHT_SHOULDER]: { x: 0.5, y: 0.5, z: 0 },
    });
    expect(boxFromShoulders(coincident, 1)).toBeNull();

    const missing = makePoseFrame();
    missing.image.length = POSE.RIGHT_SHOULDER; // missing 12
    expect(boxFromShoulders(missing, 1)).toBeNull();
  });
});

describe('toCanvas', () => {
  it('maps box corners without mirroring', () => {
    const box = DEFAULT_BOX; // { cx: 0.5, cy: 0.5, w: 0.6, h: 0.6 } -> [0.2, 0.8] x [0.2, 0.8]
    expect(toCanvas({ x: 0.2, y: 0.2 }, box, false)).toEqual({ x: 0, y: 0 });
    expect(toCanvas({ x: 0.8, y: 0.2 }, box, false)).toEqual({ x: 1, y: 0 });
    expect(toCanvas({ x: 0.2, y: 0.8 }, box, false)).toEqual({ x: 0, y: 1 });
    expect(toCanvas({ x: 0.8, y: 0.8 }, box, false)).toEqual({ x: 1, y: 1 });
    expect(toCanvas({ x: 0.5, y: 0.5 }, box, false)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('mirrors horizontally by default', () => {
    const box = DEFAULT_BOX;
    expect(toCanvas({ x: 0.2, y: 0.2 }, box)).toEqual({ x: 1, y: 0 });
    expect(toCanvas({ x: 0.8, y: 0.8 }, box)).toEqual({ x: 0, y: 1 });
  });

  it('clamps coordinates outside the box to 0..1', () => {
    const box = DEFAULT_BOX;
    expect(toCanvas({ x: -1, y: -1 }, box, false)).toEqual({ x: 0, y: 0 });
    expect(toCanvas({ x: 2, y: 2 }, box, false)).toEqual({ x: 1, y: 1 });
    expect(toCanvas({ x: -1, y: 2 }, box, true)).toEqual({ x: 1, y: 1 });
  });
});
