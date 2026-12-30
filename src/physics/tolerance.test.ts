import { describe, expect, it } from 'vitest';
import { loadScene, sceneIds } from './registry';
import { sliderEnds, sliderSweep } from './testing';
import { CHECK_FLOOR, CHECK_TOL, compareCheck } from './tolerance';

describe('compareCheck: one rule for "khớp" (#119)', () => {
  it('relative CHECK_TOL for ordinary answers', () => {
    expect(compareCheck(2.5, 2.5 * (1 + 5e-9))).toMatchObject({ agrees: true, relative: true });
    expect(compareCheck(2.5, 2.5 * (1 + 5e-9)).deviation).toBeCloseTo(5e-9, 15);
    expect(compareCheck(2.5, 2.5 * (1 + 2e-8)).agrees).toBe(false);
    // Small SI values are held to the same relative tolerance, not to an absolute 1e-8.
    expect(compareCheck(4e-4, 4e-4 + 1e-10)).toMatchObject({ agrees: false, relative: true });
    expect(compareCheck(-3, -3 * (1 + 2e-8)).agrees).toBe(false);
  });

  it('an answer of exactly 0: round-off agrees, the deviation is absolute', () => {
    expect(compareCheck(0, 1e-15)).toEqual({ agrees: true, relative: false, deviation: 1e-15 });
    expect(compareCheck(0, -3e-13).agrees).toBe(true);
    expect(compareCheck(0, 2 * CHECK_FLOOR)).toMatchObject({ agrees: false, relative: false });
  });

  it('a declared tolerance widens only that answer; NaN never agrees', () => {
    expect(compareCheck(0.5, 0.5 * 1.002, 3e-3).agrees).toBe(true);
    expect(compareCheck(0.5, 0.5 * 1.004, 3e-3).agrees).toBe(false);
    expect(compareCheck(0.5, 0.5 * 1.002).agrees).toBe(false);
    expect(compareCheck(1, Number.NaN).agrees).toBe(false);
    expect(compareCheck(Number.NaN, 1).agrees).toBe(false);
    expect(CHECK_TOL).toBe(1e-8);
  });
});

/**
 * Answers whose check is left out on some inputs by design (`check` absent, never a weaker one).
 * Every other answer that is checked somewhere is checked on every swept input.
 */
const CONDITIONAL_CHECK: Record<string, string> = {
  'coastingCart.speed_end': 'only when v₀ > 0; at rest DOPRI5 has no finish-line event',
  'cargoTow.kinetic_end': 'only when F > 0; at rest DOPRI5 has no finish-line event',
  'cargoTow.speed_end': 'only when F > 0; at rest DOPRI5 has no finish-line event',
  'bagSlide.stop_distance': 'only when v₀ > 0; at rest there is nothing to integrate',
  'bagSlide.gap': 'only when v₀ > 0; at rest there is nothing to integrate',
  'bagSlide.stop_time': 'only when v₀ > 0; at rest there is nothing to integrate',
  'bagSlide.friction_work': 'only when v₀ > 0; at rest there is nothing to integrate',
  'airTrack.dt1_after': 'not when glider 1 stands still after the collision: it cuts no beam',
  'simplePendulum.period': 'only without damping and when the pendulum swings back',
  'energyConservation.v_low': 'not from the lowest point, nor when the body never gets there',
  'interference.beat_frequency': 'only close frequencies and a short enough beat (solution note)',
  'interference.beat_period': 'only close frequencies and a short enough beat (solution note)',
  'electricField.E': 'point charges where E > 0; between plates E = U/d is the definition',
};

describe('every physics scene: its checks agree over a slider sweep and the slider ends', () => {
  it('keeps the no-drag ring x check and leaves the derived offset unchecked', async () => {
    const basket = await loadScene('basketShot');
    const answers = basket.solve(
      { ...basket.defaults, v0: 8.85, angle: Math.PI / 6, h0: 2.1, g: 9.8 },
      'en',
    ).answers;
    expect(answers.find((item) => item.id === 'ring_x')?.check).toBeDefined();
    expect(answers.find((item) => item.id === 'ring_offset')?.check).toBeUndefined();
  });

  it('no answer reads "chưa khớp", and no check goes missing', async () => {
    const misses: string[] = [];
    const claims = new Map<string, string>();
    const seen = new Map<string, { checked: number; missing: string[] }>();
    let checked = 0;
    for (const id of sceneIds()) {
      const scene = await loadScene(id);
      for (const p of [...sliderSweep(scene, 300, 119), ...sliderEnds(scene)]) {
        if ((scene.validate?.(p) ?? []).length > 0) continue;
        const { answers } = scene.solve(p, 'vi');
        // "Cross-checked" on the card with nothing checked: true only when it says so.
        const note = scene.scienceCard(p).confidenceNote?.en ?? '';
        if (
          /check|matches/i.test(note) &&
          !/\b(when|unless|with two|no period)\b/i.test(note) &&
          answers.every((a) => a.check === undefined)
        )
          claims.set(id, `${id} ${JSON.stringify(p)}: ${note}`);
        for (const a of answers) {
          const s = seen.get(`${id}.${a.id}`) ?? { checked: 0, missing: [] };
          seen.set(`${id}.${a.id}`, s);
          if (a.check === undefined) {
            s.missing.push(JSON.stringify(p));
            continue;
          }
          checked++;
          s.checked++;
          if (!compareCheck(a.value, a.check, a.checkTol).agrees)
            misses.push(
              `${id}.${a.id} ${String(a.value)} vs ${String(a.check)} ${JSON.stringify(p)}`,
            );
        }
      }
    }
    expect(misses).toEqual([]);
    expect([...claims.values()]).toEqual([]);
    expect(checked).toBeGreaterThan(10_000);
    const lost = [...seen]
      .filter(([key, s]) => s.checked > 0 && s.missing.length > 0 && !(key in CONDITIONAL_CHECK))
      .map(([key, s]) => `${key} (${String(s.missing.length)}×) ${s.missing[0] ?? ''}`);
    expect(lost).toEqual([]);
  }, 60_000);
});
