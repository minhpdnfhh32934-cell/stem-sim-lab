import { describe, expect, it } from 'vitest';
import { observe } from '@/learn/poe';
import { InclineEngine, IS } from '../engine';
import { bagSlide } from './scenes';
import { BAG_SLIDE_POE } from './learning';
import {
  BAG_SIZE,
  bagEngineParams,
  bagInput,
  bagPictureEnd,
  bagStopDistance,
  bagStopTime,
} from './variants';
import type { Params } from '../../types';

function answer(params: Record<string, number>, id: string) {
  const found = bagSlide.solve(params, 'vi').answers.find((item) => item.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe('bean bag slide scene', () => {
  it('keeps each requested slider range, step and default consistent', () => {
    expect(bagSlide.defaults).toMatchObject({ v0: 4, mu: 0.4, m: 1, L: 3 });
    const expected: Record<'v0' | 'mu' | 'm' | 'L', readonly [number, number, number]> = {
      v0: [0, 8, 0.05],
      mu: [0.1, 1, 0.05],
      m: [0.5, 5, 0.5],
      L: [1, 6, 0.1],
    };
    for (const key of ['v0', 'mu', 'm', 'L'] as const) {
      const [min, max, step] = expected[key];
      const param = bagSlide.params.find((item) => item.key === key);
      expect([param?.min, param?.max, param?.step], key).toEqual([min, max, step]);
      const steps = ((bagSlide.defaults[key] ?? Number.NaN) - min) / step;
      expect(steps, key).toBeCloseTo(Math.round(steps), 8);
    }
  });

  it('keeps the default stopping point in frame and the body, trail and radius on the drawn bag', () => {
    const p = bagSlide.defaults;
    const view = bagSlide.view(p);
    expect(bagPictureEnd(p)).toBeGreaterThan(bagStopDistance(p));
    expect((BAG_SIZE.length * 808) / (view.xMax - view.xMin)).toBeGreaterThanOrEqual(24);
    const state = new Float64Array(6);
    state[IS.s] = 1.25;
    const body = bagSlide.bodies[0];
    if (!body) throw new Error('missing bean bag body');
    expect(body.position(state, p)).toEqual({ x: 1.25, y: BAG_SIZE.height / 2 });
    expect(body.radius(p)).toBeCloseTo(BAG_SIZE.length / 2, 12);
    expect(bagSlide.trail?.(state, p)).toEqual([{ x: 1.25, y: BAG_SIZE.height / 2 }]);
  });

  it('checks stopping distance, time, work and signed gap independently', () => {
    const p = bagSlide.defaults;
    expect(bagStopDistance(p)).toBeCloseTo(16 / (2 * 0.4 * 9.81), 12);
    expect(answer(p, 'stop_distance').check).toBeCloseTo(answer(p, 'stop_distance').value, 10);
    expect(answer(p, 'stop_time').check).toBeCloseTo(answer(p, 'stop_time').value, 10);
    expect(answer(p, 'friction_work').value).toBe(-8);
    expect(answer(p, 'friction_work').check).toBeCloseTo(-8, 10);
    expect(answer(p, 'gap').value).toBeGreaterThan(0);
    expect(bagSlide.solve(p, 'vi').answers.some((item) => item.id === 'line_speed')).toBe(false);

    const passing = { ...p, v0: 8, mu: 0.1, L: 6 };
    expect(bagStopDistance(passing)).toBeGreaterThan(8);
    expect(answer(passing, 'line_speed').value).toBeGreaterThan(0);
    expect(
      bagSlide
        .solve(passing, 'en')
        .steps.some((step) => step.text.en.includes('beyond the pictured 8 m court')),
    ).toBe(true);
  });

  it('handles release from rest without division by zero or a nonexistent line speed', () => {
    const p: Params = { ...bagSlide.defaults, v0: 0 };
    expect(bagStopDistance(p)).toBe(0);
    expect(bagStopTime(p)).toBe(0);
    expect(answer(p, 'stop_distance').value).toBe(0);
    expect(answer(p, 'stop_distance').check).toBe(0);
    expect(answer(p, 'gap').value).toBe(p.L ?? 3);
    expect(answer(p, 'gap').check).toBe(p.L ?? 3);
    expect(answer(p, 'stop_time').value).toBe(0);
    expect(answer(p, 'stop_time').check).toBe(0);
    expect(answer(p, 'friction_work').value).toBe(0);
    expect(bagSlide.solve(p, 'vi').answers.some((item) => item.id === 'line_speed')).toBe(false);
    expect(bagSlide.solve(p, 'vi').steps[0]?.tex).toContain('x_{\\mathrm{stop}}=0');
    expect(bagSlide.solve(p, 'vi').steps[2]?.tex).toContain('t_{\\mathrm{stop}}=0');
    const exactLine: Params = {
      ...p,
      v0: Math.sqrt(2 * (p.mu ?? 0.4) * (p.g ?? 9.81) * (p.L ?? 3)),
    };
    expect(bagSlide.solve(exactLine, 'vi').answers[1]?.label.vi).toBe('Dừng đúng vạch');
  });

  it('keeps exact replay continuous at release and the stop, and ends the engine at the stop', () => {
    const p = bagSlide.defaults;
    const exact = bagSlide.exactState;
    if (!exact) throw new Error('missing exactState');
    const stop = bagStopTime(p);
    expect(exact(p, 0)[IS.s]).toBe(0);
    expect(exact(p, 1e-9)[IS.v]).toBeCloseTo(p.v0 ?? 4, 7);
    expect(exact(p, stop - 1e-8)[IS.v]).toBeGreaterThan(0);
    expect(exact(p, stop)[IS.v]).toBe(0);
    expect(exact(p, stop + 1e-8)[IS.s]).toBeCloseTo(bagStopDistance(p), 10);

    const engine = new InclineEngine();
    engine.reset(bagEngineParams(p));
    for (let i = 0; i < 1000 && !engine.finished(); i++) engine.step();
    expect(engine.finished()).toBe(true);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(state[IS.s]).toBeCloseTo(bagStopDistance(p), 7);
    expect(Math.abs(state[IS.v] ?? 0)).toBeLessThan(1e-8);
    expect(bagInput(p).length).toBeGreaterThan(bagStopDistance({ ...p, v0: 8, mu: 0.1 }));
  });

  it('predicts stopping distance ×4 when release speed doubles', () => {
    const result = observe(bagSlide, BAG_SLIDE_POE, bagSlide.defaults);
    if (!result) throw new Error('missing prediction result');
    expect(result.after / result.before).toBeCloseTo(4, 10);
    expect(BAG_SLIDE_POE.choices[result.correct]).toEqual({ kind: 'ratio', ratio: 4 });
  });
});
