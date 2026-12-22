import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@/ui/three/camera';
import { ProjectileEngine, PS } from './engine';
import {
  setThrowFollowTarget,
  throwCameraMode,
  throwLessonCameraMode,
  THROW_DRONE_FOLLOW_OFFSET,
  THROW_TABLE_FOLLOW_OFFSET,
} from './camera';

describe('projectile camera', () => {
  it('follows during ordinary playback, including its first frame', () => {
    expect(throwCameraMode(true, 0, false, false, false)).toBe('follow');
    expect(throwCameraMode(true, 1, false, false, false)).toBe('follow');
  });

  it('uses the overview at paused zero, with reduced motion, on Low, or when requested', () => {
    expect(throwCameraMode(false, 0, false, false, false)).toBe('overview');
    expect(throwCameraMode(true, 1, true, false, false)).toBe('overview');
    expect(throwCameraMode(true, 1, false, true, false)).toBe('overview');
    expect(throwCameraMode(true, 1, false, false, true)).toBe('overview');
  });

  it('keeps new throw scenes in overview until a close view is requested', () => {
    expect(throwLessonCameraMode('droneDrop', true, 1, false, false, false)).toBe('overview');
    expect(throwLessonCameraMode('shotPut', true, 1, false, false, false)).toBe('overview');
    expect(throwLessonCameraMode('tableEdge', true, 1, false, false, false, true)).toBe('follow');
    expect(throwLessonCameraMode('droneDrop', true, 1, true, false, false, true)).toBe('overview');
    expect(throwLessonCameraMode('tableEdge', true, 1, false, true, false, true)).toBe('overview');
    expect(throwLessonCameraMode('tableEdge', false, 0, false, false, false, true)).toBe(
      'overview',
    );
  });

  it('keeps true-size close objects readable in a 425 px stage', () => {
    const pixels = (extent: number, offset: Vec3) =>
      (425 * extent) / (2 * Math.hypot(...offset) * Math.tan((25 * Math.PI) / 180));
    expect(pixels(0.1, THROW_DRONE_FOLLOW_OFFSET)).toBeGreaterThan(12);
    expect(pixels(0.016, THROW_TABLE_FOLLOW_OFFSET)).toBeGreaterThan(12);
  });

  it('copies the engine ball from renderState into a reusable follow target', () => {
    const engine = new ProjectileEngine();
    engine.reset({ v0: 12, angle: 0.4, h0: 45, g: 9.8 });
    engine.step();
    const renderState = new Float64Array(engine.stateSize);
    engine.readState(renderState);
    const target: Vec3 = [-1, -1, -1];
    const originalTarget = target;

    expect(setThrowFollowTarget(renderState, target)).toBe(true);
    expect(target).toEqual([renderState[PS.x], renderState[PS.y], 0]);
    expect(target).toBe(originalTarget);
    expect(setThrowFollowTarget(null, target)).toBe(false);
  });
});
