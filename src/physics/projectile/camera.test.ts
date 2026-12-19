import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@/ui/three/camera';
import { ProjectileEngine, PS } from './engine';
import { setThrowFollowTarget, throwCameraMode } from './camera';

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
