import { describe, expect, it, vi } from 'vitest';
import { bonesOf, drawSkeleton } from './skeleton';
import { makeSyntheticHand } from './testing';
import { POSE, type PoseLandmark, type TapFrame } from './types';

const pose = (hidden: number[] = []) => ({
  image: Array.from({ length: 33 }, (_, i): PoseLandmark => ({
    x: i / 33,
    y: 0.5,
    z: 0,
    visibility: hidden.includes(i) ? 0.2 : 1,
  })),
});
const frame = (over: Partial<TapFrame>): TapFrame => ({
  sentAt: 0,
  hand: null,
  hands: [],
  tracked: [null, null],
  pose: null,
  box: { cx: 0.5, cy: 0.5, w: 0.6, h: 0.5 },
  aspect: 4 / 3,
  latencyMs: 0,
  ...over,
});

describe('skeleton', () => {
  it('joins all 21 joints of each hand', () => {
    const hand = makeSyntheticHand();
    const bones = bonesOf(frame({ hands: [hand] }));
    expect(bones).toHaveLength(21);
    expect(new Set(bones.flat())).toEqual(new Set(hand.image));
    expect(bonesOf(frame({ hands: [hand, makeSyntheticHand()] }))).toHaveLength(42);
  });

  it('draws the shoulders and both arms, but never a joint that is only guessed', () => {
    expect(bonesOf(frame({ pose: pose() }))).toHaveLength(5);
    expect(bonesOf(frame({ pose: pose([POSE.LEFT_WRIST]) }))).toHaveLength(4);
    expect(bonesOf(frame({ pose: pose([POSE.LEFT_SHOULDER]) }))).toHaveLength(3);
  });

  it('clears the last picture when nothing is seen', () => {
    const ctx = {
      canvas: { width: 640, height: 480 },
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
    };
    drawSkeleton(ctx as unknown as CanvasRenderingContext2D, frame({}), { line: '', halo: '' });
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
    expect(ctx.lineTo).not.toHaveBeenCalled();
  });
});
