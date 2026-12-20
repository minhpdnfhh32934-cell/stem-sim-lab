import { describe, expect, it } from 'vitest';
import { loadScene, lessonSims } from '@/physics/registry';
import { ProjectileEngine, PS } from '@/physics/projectile/engine';
import { fallMarker } from './scenes';
import { checkFallMarker, fallMarkerInput, solveFallMarker } from './model';
import { FALL_MARKER_HEIGHT } from './variants';

describe('fallMarker', () => {
  it('handles both endpoint markers directly without division by zero', () => {
    const atRelease = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: 0, g: 9.81 });
    expect(atRelease.tFirst).toBe(0);
    expect(atRelease.speedAtMarker).toBe(0);
    expect(atRelease.tSecond).toBe(atRelease.landingTime);

    const atGround = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: FALL_MARKER_HEIGHT, g: 9.81 });
    expect(atGround.tFirst).toBe(atGround.landingTime);
    expect(atGround.tSecond).toBe(0);
    expect(atGround.speedAtMarker).toBeGreaterThan(0);
    expect(checkFallMarker(fallMarkerInput(0, 9.81))).toBeNull();
    expect(checkFallMarker(fallMarkerInput(FALL_MARKER_HEIGHT, 9.81))).toBeNull();
  });

  it('matches a two-event DOPRI5 check for interior marker positions', () => {
    for (const s of [0.1, 2, 4, 7.9]) {
      const exact = solveFallMarker({ H: FALL_MARKER_HEIGHT, s, g: 9.8 });
      const numeric = checkFallMarker({ H: FALL_MARKER_HEIGHT, s, g: 9.8 });
      expect(numeric).not.toBeNull();
      expect(numeric?.tFirst).toBeCloseTo(exact.tFirst, 9);
      expect(numeric?.tSecond).toBeCloseTo(exact.tSecond, 9);
      expect(numeric?.speedAtMarker).toBeCloseTo(exact.speedAtMarker, 9);
    }
  });

  it('uses the engine’s finite landing time and exposes only solve-derived answers', () => {
    const params = { ...fallMarker.defaults, s: 4, g: 9.81 };
    const result = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: params.s, g: params.g });
    const answer = (id: string) =>
      fallMarker.solve(params, 'en').answers.find((item) => item.id === id);
    expect(answer('tFirst')?.value).toBe(result.tFirst);
    expect(answer('tSecond')?.value).toBe(result.tSecond);
    expect(answer('time_gap')?.value).toBe(result.timeGap);
    expect(answer('speed_at_marker')?.value).toBe(result.speedAtMarker);

    const engine = new ProjectileEngine();
    engine.reset(fallMarker.engineParams?.(params) ?? params);
    for (let i = 0; i < 2000 && !engine.finished(); i++) engine.step();
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(engine.finished()).toBe(true);
    expect(engine.time()).toBeCloseTo(result.landingTime, 12);
    expect(state[PS.y]).toBe(0);
    expect(state[PS.landed]).toBe(1);
  });

  it('is lesson-only, follows freeFall, and has pending assumptions on its Science Card', async () => {
    expect((await loadScene('fallMarker')).id).toBe('fallMarker');
    expect(lessonSims('freeFall').map((scene) => scene.id)).toContain('fallMarker');
    const card = fallMarker.scienceCard(fallMarker.defaults);
    expect(card.reviewStatus).toBe('pending');
    expect(card.assumptions.map((item) => item.en).join(' ')).toContain('air resistance');
  });
});
