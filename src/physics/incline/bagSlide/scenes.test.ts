import { describe, expect, it } from 'vitest';
import { observe } from '@/learn/poe';
import { InclineEngine, IS } from '../engine';
import { bagSlide } from './scenes';
import { bagCourtLayout, bagDistanceLabels, drawBagSlide } from './draw';
import { Camera } from '../../render/camera';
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
import type { ThemeColors } from '../../types';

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

  it('draws a court target box at L and labels the start and target with one unit each', () => {
    const p = { ...bagSlide.defaults, L: 3, v0: 8, mu: 0.1, g: 1 };
    const court = bagCourtLayout(p);
    const labels = bagDistanceLabels('en', p.L);
    expect(court.start).toBe(0);
    expect(court.target).toBe(3);
    expect(court.stop).toBeCloseTo(320, 12);
    expect(court.end).toBeGreaterThan(court.stop);
    expect(court.targetBox).toEqual({ left: 2.75, right: 3.25, bottom: 0.015, top: 0.3 });
    expect(labels).toEqual({ start: '0 m', target: '3 m' });
  });

  it('draws the court surface, start and target lines, and a box around the target at L', () => {
    const p = { ...bagSlide.defaults, L: 3 };
    const court = bagCourtLayout(p);
    const points: [number, number][] = [];
    const camera = new Camera();
    const project = camera.toScreen.bind(camera);
    camera.toScreen = (x, y) => {
      points.push([x, y]);
      return project(x, y);
    };
    const noop = () => undefined;
    const ctx = {
      save: noop,
      restore: noop,
      beginPath: noop,
      moveTo: noop,
      lineTo: noop,
      stroke: noop,
      fill: noop,
      closePath: noop,
      setLineDash: noop,
      translate: noop,
      roundRect: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (value: string) => ({ width: value.length * 6 }),
      font: '12px system-ui',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    } as unknown as CanvasRenderingContext2D;
    const colors = Object.fromEntries(
      [
        'text',
        'muted',
        'faint',
        'grid',
        'gridMajor',
        'ground',
        'body',
        'bodyAlt',
        'wood',
        'carton',
        'ball',
        'metal',
        'paint',
        'accent',
        'velocity',
        'acceleration',
        'force',
        'spring',
        'panel',
        'stage',
      ].map((key) => [key, '#000']),
    ) as unknown as ThemeColors;
    drawBagSlide({
      ctx,
      cam: camera,
      state: new Float64Array(6),
      p,
      opts: {
        vectors: false,
        intervened: false,
        trail: true,
        selected: null,
        locale: 'en',
        colors,
        time: 0,
      },
    });

    for (const point of [
      [-0.5, 0],
      [court.end, 0],
      [court.start, 0.01],
      [court.start, 1.2],
      [court.target, 0.01],
      [court.target, 1.2],
      [court.targetBox.left, court.targetBox.bottom],
      [court.targetBox.right, court.targetBox.bottom],
      [court.targetBox.right, court.targetBox.top],
      [court.targetBox.left, court.targetBox.top],
    ])
      expect(points).toContainEqual(point);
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

    const passing = { ...p, v0: 8, mu: 0.1, L: 6, g: 1 };
    expect(bagStopDistance(passing)).toBeGreaterThan(8);
    expect(answer(passing, 'line_speed').value).toBeGreaterThan(0);
    expect(bagEngineParams(passing).length).toBeGreaterThan(bagStopDistance(passing));
    expect(bagEngineParams(passing).length).toBeGreaterThan(320);
    expect(bagPictureEnd(passing)).toBeGreaterThan(bagStopDistance(passing));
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
    const longRun = { ...p, v0: 8, mu: 0.1 };
    expect(bagInput(longRun).length).toBeGreaterThan(bagStopDistance(longRun));
  });

  it('ends exactly at a non-default stop with zero speed, friction and acceleration', () => {
    const p = { ...bagSlide.defaults, v0: 0.3, mu: 0.15, m: 1, g: 10 };
    const stop = bagStopTime(p);
    const engine = new InclineEngine();
    engine.reset(bagEngineParams(p));
    for (let i = 0; i < 100 && !engine.finished(); i++) engine.step();
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(engine.finished()).toBe(true);
    expect(engine.time()).toBe(stop);
    expect(state[IS.s]).toBeCloseTo(bagStopDistance(p), 12);
    expect(state[IS.v]).toBe(0);
    expect(state[IS.friction]).toBe(0);
    expect(state[IS.a]).toBe(0);
    expect(bagSlide.exactState?.(bagEngineParams(p), stop)[IS.friction]).toBe(0);
  });

  it('predicts stopping distance ×4 when release speed doubles', () => {
    const result = observe(bagSlide, BAG_SLIDE_POE, bagSlide.defaults);
    if (!result) throw new Error('missing prediction result');
    expect(result.after / result.before).toBeCloseTo(4, 10);
    expect(BAG_SLIDE_POE.choices[result.correct]).toEqual({ kind: 'ratio', ratio: 4 });
  });
});
