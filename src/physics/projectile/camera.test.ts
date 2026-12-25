import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@/ui/three/camera';
import { ProjectileEngine, PS } from './engine';
import {
  setThrowFollowTarget,
  throwCameraMode,
  THROW_DRONE_FOLLOW_OFFSET,
  THROW_TABLE_FOLLOW_OFFSET,
} from './camera';

describe('projectile camera', () => {
  const running = {
    followRequested: true,
    playing: true,
    time: 1,
    landed: false,
    reducedMotion: false,
    lowTier: false,
  };

  it('shows the whole throw until the learner asks for the close view', () => {
    expect(throwCameraMode({ ...running, followRequested: false })).toBe('overview');
    expect(throwCameraMode(running)).toBe('follow');
    expect(throwCameraMode({ ...running, playing: false })).toBe('follow');
  });

  it('goes back to the whole before the start, after the landing, with reduced motion and on Low', () => {
    for (const change of [
      { playing: false, time: 0 },
      { landed: true },
      { reducedMotion: true },
      { lowTier: true },
    ])
      expect(throwCameraMode({ ...running, ...change })).toBe('overview');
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
