import { describe, expect, it } from 'vitest';
import { fmtQty } from '@/physics/common/tex';
import { loadScene, lessonSims } from '@/physics/registry';
import { ProjectileEngine, PS } from '@/physics/projectile/engine';
import { compareCheck } from '@/physics/tolerance';
import { FALL_MARKER_CHALLENGE } from './learning';
import { fallMarker } from './scenes';
import { checkFallMarker, fallMarkerInput, solveFallMarker } from './model';
import { FALL_MARKER_DEFAULTS, FALL_MARKER_HEIGHT } from './variants';

describe('fallMarker', () => {
  it('handles both endpoint markers directly without division by zero', () => {
    const atRelease = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: 0, g: 9.81 });
    expect(atRelease.tFirst).toBe(0);
    expect(atRelease.speedAtMarker).toBe(0);
    expect(atRelease.tSecond).toBe(atRelease.landingTime);
    const releaseCheck = checkFallMarker(fallMarkerInput(0, 9.81));
    expect(releaseCheck).not.toBeNull();
    expect(releaseCheck?.tFirst).toBe(0);
    expect(releaseCheck?.tSecond).toBeCloseTo(atRelease.landingTime, 9);

    const atGround = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: FALL_MARKER_HEIGHT, g: 9.81 });
    expect(atGround.tFirst).toBe(atGround.landingTime);
    expect(atGround.tSecond).toBe(0);
    expect(atGround.speedAtMarker).toBeGreaterThan(0);
    const groundCheck = checkFallMarker(fallMarkerInput(FALL_MARKER_HEIGHT, 9.81));
    expect(groundCheck).not.toBeNull();
    expect(groundCheck?.tFirst).toBeCloseTo(atGround.tFirst, 9);
    expect(groundCheck?.tSecond).toBe(0);
    expect(groundCheck?.speedAtMarker).toBeCloseTo(atGround.speedAtMarker, 9);

    const releaseSolution = fallMarker.solve({ ...fallMarker.defaults, s: 0 }, 'en');
    expect(releaseSolution.steps.some((step) => step.tex?.includes('t_1 = 0'))).toBe(true);
    const groundSolution = fallMarker.solve(
      { ...fallMarker.defaults, s: FALL_MARKER_HEIGHT },
      'en',
    );
    expect(groundSolution.steps.some((step) => step.tex?.includes('t_2 = 0'))).toBe(true);
    const cardEquations = fallMarker
      .scienceCard(fallMarker.defaults)
      .equations.map((item) => item.tex);
    expect(cardEquations).toContain('t_2 = \\sqrt{\\frac{2H}{g}} - \\sqrt{\\frac{2s}{g}}');
    expect(cardEquations).not.toContain('t_2 = \\sqrt{\\frac{2(H-s)}{g}}');

    for (const s of [0, FALL_MARKER_HEIGHT]) {
      const solution = fallMarker.solve({ ...fallMarker.defaults, s }, 'en');
      expect(solution.answers.every((answer) => Number.isFinite(answer.value))).toBe(true);
      expect(solution.answers.every((answer) => Number.isFinite(answer.check ?? NaN))).toBe(true);
    }
    expect(
      fallMarker.solve({ ...fallMarker.defaults, s: FALL_MARKER_HEIGHT }, 'en').notes?.[0]?.en,
    ).toContain('no separate lower fall interval');
  });

  it('matches a two-event DOPRI5 check for interior marker positions', () => {
    for (const s of [0.1, 2, 4.9]) {
      const exact = solveFallMarker({ H: FALL_MARKER_HEIGHT, s, g: 9.8 });
      const numeric = checkFallMarker({ H: FALL_MARKER_HEIGHT, s, g: 9.8 });
      expect(numeric).not.toBeNull();
      expect(numeric?.tFirst).toBeCloseTo(exact.tFirst, 9);
      expect(numeric?.tSecond).toBeCloseTo(exact.tSecond, 9);
      expect(numeric?.speedAtMarker).toBeCloseTo(exact.speedAtMarker, 9);
    }
  });

  it('returns an exact equal-time gap across the gravity slider and in its challenge', () => {
    const gravity = fallMarker.params.find((param) => param.key === 'g');
    if (gravity?.min === undefined || gravity.max === undefined)
      throw new Error('fallMarker gravity slider bounds are missing');
    const gravities = Array.from(
      { length: 2401 },
      (_, i) => gravity.min! + ((gravity.max! - gravity.min!) * i) / 2400,
    );
    for (const g of gravities) {
      expect(
        solveFallMarker({ H: FALL_MARKER_HEIGHT, s: FALL_MARKER_HEIGHT / 4, g }).timeGap,
        `equal-time gap at g=${g}`,
      ).toBe(0);
    }

    expect(FALL_MARKER_CHALLENGE.goal).toEqual({
      answer: 'time_gap',
      kind: 'target',
      value: 0,
      tol: 0.02,
    });
    const challengeAnswer = fallMarker
      .solve({ ...fallMarker.defaults, s: FALL_MARKER_HEIGHT / 4 }, 'en')
      .answers.find((answer) => answer.id === FALL_MARKER_CHALLENGE.goal.answer);
    expect(challengeAnswer?.value).toBe(0);
  });

  it('solves the challenge by dragging the painted marker within its slider limits', () => {
    const marker = fallMarker.bodies.find((body) => body.id === 'marker');
    if (!marker?.draggable || !marker.dragTo) throw new Error('painted marker is not draggable');
    const range = fallMarker.params.find((param) => param.key === 's');
    if (range?.min === undefined || range.max === undefined)
      throw new Error('marker distance slider bounds are missing');

    expect(marker.dragTo(0, FALL_MARKER_HEIGHT + 1, fallMarker.defaults, {}).s).toBe(range.min);
    expect(marker.dragTo(0, -1, fallMarker.defaults, {}).s).toBe(range.max);
    const changed = marker.dragTo(
      0,
      FALL_MARKER_HEIGHT - FALL_MARKER_HEIGHT / 4,
      fallMarker.defaults,
      {},
    );
    expect(changed).toEqual({ s: FALL_MARKER_HEIGHT / 4 });
    const solution = fallMarker.solve({ ...fallMarker.defaults, ...changed }, 'en');
    expect(
      solution.answers.find((answer) => answer.id === FALL_MARKER_CHALLENGE.goal.answer)?.value,
    ).toBe(0);
    expect(fallMarker.scienceCard({ ...fallMarker.defaults, ...changed }).confidence).toBe('exact');
  });

  it('uses DOPRI5-only cross-checks and the engine’s finite landing time', () => {
    const params = { ...fallMarker.defaults, s: 2, g: 9.81 };
    const result = solveFallMarker({ H: FALL_MARKER_HEIGHT, s: params.s, g: params.g });
    const independent = checkFallMarker({ H: FALL_MARKER_HEIGHT, s: params.s, g: params.g });
    expect(independent).not.toBeNull();
    if (!independent) throw new Error('DOPRI5 did not return the interior marker check');
    const answer = (id: string) =>
      fallMarker.solve(params, 'en').answers.find((item) => item.id === id);
    expect(answer('tFirst')?.value).toBe(result.tFirst);
    expect(answer('tFirst')?.check).toBe(independent.tFirst);
    expect(answer('tSecond')?.value).toBe(result.tSecond);
    expect(answer('tSecond')?.check).toBe(independent.tSecond);
    expect(answer('time_gap')?.value).toBe(result.timeGap);
    expect(answer('time_gap')?.check).toBe(independent.tSecond - independent.tFirst);
    // The row's question is answered in words: which part, and by how much.
    expect(answer('longer_part')?.value).toBe(Math.abs(result.timeGap));
    const words = (s: number) =>
      fallMarker.solve({ ...params, s }, 'en').answers.find((item) => item.id === 'longer_part')
        ?.label.en;
    expect(words(2)).toContain('above the line');
    expect(words(0.5)).toContain('below the line');
    expect(words(FALL_MARKER_HEIGHT / 4)).toContain('same time');
    expect(answer('speed_at_marker')?.value).toBe(result.speedAtMarker);
    expect(answer('speed_at_marker')?.check).toBe(independent.speedAtMarker);

    const engine = new ProjectileEngine();
    engine.reset(fallMarker.engineParams?.(params) ?? params);
    for (let i = 0; i < 2000 && !engine.finished(); i++) engine.step();
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(engine.finished()).toBe(true);
    expect(engine.time()).toBeCloseTo(result.landingTime, 12);
    expect(state[PS.y]).toBe(0);
    expect(state[PS.vy]).toBeCloseTo(-Math.sqrt(2 * params.g * FALL_MARKER_HEIGHT), 12);
    expect(state[PS.ay]).toBe(-params.g);
    expect(state[PS.landed]).toBe(1);
  });

  it('keeps every representable interior marker and agrees with DOPRI5 at both ends', () => {
    const gravity = fallMarker.params.find((param) => param.key === 'g');
    if (gravity?.min === undefined || gravity.max === undefined)
      throw new Error('fallMarker gravity slider bounds are missing');
    const gravities = [gravity.min, 1.19, 9.81, gravity.max];
    const markers = [
      1e-16,
      1e-12,
      1e-6,
      FALL_MARKER_HEIGHT - 1e-6,
      FALL_MARKER_HEIGHT - 1e-12,
      4.999999999999998,
      4.999999999999999,
    ];

    for (const s of markers) {
      for (const g of gravities) {
        const params = { ...fallMarker.defaults, s, g };
        const exact = solveFallMarker({ H: FALL_MARKER_HEIGHT, s, g });
        const numeric = checkFallMarker({ H: FALL_MARKER_HEIGHT, s, g });
        expect(numeric, `DOPRI5 result for s=${s}, g=${g}`).not.toBeNull();
        expect(numeric?.tFirst, `marker event for s=${s}, g=${g}`).toBeGreaterThan(0);
        expect(numeric?.tSecond, `lower event for s=${s}, g=${g}`).toBeGreaterThan(0);
        expect(exact.tFirst).toBeGreaterThan(0);
        expect(exact.tSecond).toBeGreaterThan(0);
        const scale = Math.sqrt(2 / g);
        const rootH = Math.sqrt(FALL_MARKER_HEIGHT);
        const rootS = Math.sqrt(s);
        expect(exact.tFirst).toBe(scale * rootS);
        // Full digits next to the ground too: ½g(T + t₁)·t₂ = H − s.
        const lower = 0.5 * g * (exact.landingTime + exact.tFirst) * exact.tSecond;
        expect(lower / (FALL_MARKER_HEIGHT - s)).toBeCloseTo(1, 12);
        expect(exact.timeGap).toBe(scale * (rootH - 2 * rootS));

        const solution = fallMarker.solve(params, 'en');
        expect(solution.steps.some((step) => step.tex?.includes('s = 0'))).toBe(false);
        expect(solution.steps.some((step) => step.tex?.includes('s = H'))).toBe(false);
        expect(
          () => fallMarker.scienceCard(params),
          `Science Card for s=${s}, g=${g}`,
        ).not.toThrow();
        for (const answer of solution.answers) {
          expect(answer.check, `missing check for ${answer.id}, s=${s}, g=${g}`).toBeDefined();
          const verdict = compareCheck(answer.value, answer.check ?? Number.NaN);
          expect(
            verdict.agrees,
            `${answer.id}: s=${s}, g=${g}, value=${answer.value}, check=${answer.check}, gap=${verdict.deviation}`,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps the Science Card exact near both endpoints across the gravity slider', () => {
    const gravity = fallMarker.params.find((param) => param.key === 'g');
    if (gravity?.min === undefined || gravity.max === undefined)
      throw new Error('fallMarker gravity slider bounds are missing');
    const sweep = Array.from(
      { length: 13 },
      (_, i) => gravity.min! + ((gravity.max! - gravity.min!) * i) / 12,
    );
    const gravities = [...new Set([...sweep, FALL_MARKER_DEFAULTS.g])];
    for (const s of [1e-12, FALL_MARKER_HEIGHT - 1e-12]) {
      for (const g of gravities) {
        const params = { ...fallMarker.defaults, s, g };
        const solution = fallMarker.solve(params, 'en');
        for (const answer of solution.answers) {
          expect(
            compareCheck(answer.value, answer.check ?? Number.NaN, answer.checkTol).agrees,
          ).toBe(true);
        }
        expect(fallMarker.scienceCard(params).confidence, `s=${s}, g=${g}`).toBe('exact');
      }
    }
  });

  it('labels the landed object-panel speed as its impact speed', () => {
    const params = { ...fallMarker.defaults, g: 9.81 };
    const state = new Float64Array([
      0,
      0,
      0,
      -Math.sqrt(2 * params.g * FALL_MARKER_HEIGHT),
      0,
      -params.g,
      1,
    ]);
    const properties = fallMarker.bodies[0]?.properties?.(state, params);
    expect(properties?.[1]?.label).toEqual({ vi: 'Tốc độ lúc chạm đất', en: 'Speed at landing' });
    expect(properties?.[1]?.value).toBeCloseTo(Math.sqrt(2 * params.g * FALL_MARKER_HEIGHT), 12);
  });

  it('keeps slider and typed metre values at the default significant-digit precision', () => {
    expect(fmtQty('vi', 1.25, 'm')).toBe('1,25 m');
    expect(fmtQty('vi', 149, 'm')).toBe('149 m');
  });

  it('keeps the picked body and trail at the drawn sphere centre', () => {
    const p = { ...fallMarker.defaults, m: 4 };
    const state = new Float64Array(7);
    state[PS.y] = 1.25;
    const body = fallMarker.bodies[0]!;
    const center = body.position(state, p);
    expect(center.y).toBe(1.25 + body.radius(p));
    expect(fallMarker.trail?.(state, p)[0]).toEqual(center);
    state[PS.y] = -0.01;
    expect(body.position(state, p).y).toBe(body.radius(p));
    expect(fallMarker.trail?.(state, p)[0]).toEqual(body.position(state, p));
  });

  it('is lesson-only, follows freeFall, and has pending assumptions on its Science Card', async () => {
    expect((await loadScene('fallMarker')).id).toBe('fallMarker');
    expect(lessonSims('freeFall').map((scene) => scene.id)).toContain('fallMarker');
    const card = fallMarker.scienceCard(fallMarker.defaults);
    expect(card.reviewStatus).toBe('pending');
    expect(card.assumptions.map((item) => item.en).join(' ')).toContain('air resistance');
    expect(fallMarker.title).toEqual({ vi: 'Quả tạ qua vạch màu', en: 'A shot past a marker' });
  });

  it('never writes a difference of rounded numbers next to a result they do not make', () => {
    for (const change of [{ s: 1.2499 }, { s: 4.9999 }, { s: 2 }])
      for (const step of fallMarker.solve({ ...fallMarker.defaults, ...change }, 'vi').steps)
        expect(step.tex ?? '', step.text.vi).not.toMatch(
          /\d - \d[\d{},.]*\|? = |- \\sqrt\{\\frac\{2\\cdot/,
        );
  });
});
