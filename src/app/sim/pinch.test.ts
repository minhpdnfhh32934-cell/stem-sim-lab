import { describe, expect, it } from 'vitest';
import { Camera } from '@/physics/render/camera';
import { pinchStep } from './pinch';

describe('pinchStep', () => {
  it('spreading the fingers to twice the distance zooms in twice, about their midpoint', () => {
    const s = pinchStep(
      { x: 100, y: 200 },
      { x: 200, y: 200 },
      { x: 50, y: 200 },
      { x: 250, y: 200 },
    );
    expect(s.factor).toBe(2);
    expect(s.at).toEqual({ x: 150, y: 200 });
    expect(s.pan).toEqual({ x: 0, y: 0 });
  });

  it('two fingers moving together only pan', () => {
    const s = pinchStep({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 30, y: -20 }, { x: 130, y: -20 });
    expect(s.factor).toBe(1);
    expect(s.pan).toEqual({ x: 30, y: -20 });
  });

  it('fingers on one spot give no zoom (never 0 or infinity)', () => {
    expect(pinchStep({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }, { x: 9, y: 5 }).factor).toBe(
      1,
    );
    expect(pinchStep({ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 5, y: 5 }, { x: 5, y: 5 }).factor).toBe(
      1,
    );
  });

  it('applied to the camera, the world point between the fingers stays between them', () => {
    const cam = new Camera();
    cam.resize(800, 600);
    const a0 = { x: 300, y: 250 };
    const b0 = { x: 420, y: 330 };
    const a1 = { x: 260, y: 200 };
    const b1 = { x: 500, y: 380 };
    const before = cam.toWorld((a0.x + b0.x) / 2, (a0.y + b0.y) / 2);
    const scale = cam.scale;
    const s = pinchStep(a0, b0, a1, b1);
    cam.panPixels(s.pan.x, s.pan.y);
    cam.zoomAt(s.at.x, s.at.y, s.factor);
    const after = cam.toWorld(s.at.x, s.at.y);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(cam.scale).toBeCloseTo(scale * s.factor, 9);
  });
});
