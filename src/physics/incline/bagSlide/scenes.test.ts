import { describe, expect, it } from 'vitest';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { InclineEngine, IS } from '../engine';
import { bagSlide } from './scenes';
import { LINE_MARK, bagCourtLayout, bagDistanceLabels, drawBagSlide } from './draw';
import { Camera } from '../../render/camera';
import { BAG_SLIDE_CHALLENGE, BAG_SLIDE_POE } from './learning';
import {
  BAG_SIZE,
  bagEngineParams,
  bagInput,
  bagPictureEnd,
  bagStopDistance,
  bagStopTime,
  bagStopped,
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
      v0: [0, 5, 0.05],
      mu: [0.2, 1, 0.05],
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
    const p = { ...bagSlide.defaults, L: 3, v0: 5, mu: 0.2, g: 8 };
    expect(bagSlide.validate?.(p)).toEqual([]);
    const court = bagCourtLayout(p);
    const labels = bagDistanceLabels('en', p.L);
    expect(court.start).toBe(0);
    expect(court.target).toBe(3);
    expect(court.stop).toBeCloseTo(7.8125, 12);
    expect(court.end).toBe(8);
    // The box is the challenge's own margin.
    const tol = BAG_SLIDE_CHALLENGE.goal.kind === 'target' ? BAG_SLIDE_CHALLENGE.goal.tol : NaN;
    expect(court.targetBox.right - 3).toBeCloseTo(tol, 12);
    expect(3 - court.targetBox.left).toBeCloseTo(tol, 12);
    expect(labels).toEqual({ start: '0 m', target: '3 m' });
    expect(bagDistanceLabels('vi', 2.35).target).toBe('2,35 m');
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
      [bagSlide.view(p).xMin, 0],
      [court.end, 0],
      [court.start, 0.01],
      [court.start, LINE_MARK],
      [court.target, 0.01],
      [court.target, LINE_MARK],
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

    const passing = { ...p, v0: 8, mu: 0.1, L: 6 };
    expect(bagStopDistance(passing)).toBeGreaterThan(8);
    expect(answer(passing, 'line_speed').value).toBeGreaterThan(0);
    expect(bagEngineParams(passing).length).toBeGreaterThan(bagStopDistance(passing));
    expect(bagPictureEnd(passing)).toBeGreaterThan(bagStopDistance(passing));
  });

  it('handles release from rest without division by zero or a nonexistent line speed', () => {
    const p: Params = { ...bagSlide.defaults, v0: 0 };
    expect(bagStopDistance(p)).toBe(0);
    expect(bagStopTime(p)).toBe(0);
    expect(answer(p, 'stop_distance').value).toBe(0);
    expect(answer(p, 'gap').value).toBe(p.L ?? 3);
    expect(answer(p, 'stop_time').value).toBe(0);
    expect(answer(p, 'friction_work').value).toBe(0);
    // Nothing moves, so nothing is integrated: no answer may claim an independent check.
    expect(bagSlide.solve(p, 'vi').answers.every((item) => item.check === undefined)).toBe(true);
    expect(bagSlide.solve(p, 'vi').answers.some((item) => item.id === 'line_speed')).toBe(false);
    expect(bagSlide.solve(p, 'vi').steps[0]?.tex).toContain('s=0');
    expect(bagSlide.solve(p, 'vi').steps[2]?.tex).toContain('t=0');
    const exactLine: Params = {
      ...p,
      v0: Math.sqrt(2 * (p.mu ?? 0.4) * (p.g ?? 9.81) * (p.L ?? 3)),
    };
    expect(answer(exactLine, 'gap').value).toBe(0);
    // The challenge card takes the name from the defaults: it must be true past the line too.
    const past: Params = { ...bagSlide.defaults, v0: 5 };
    expect(answer(past, 'gap').value).toBeLessThan(0);
    expect(answer(past, 'gap').label).toEqual(answer(bagSlide.defaults, 'gap').label);
  });

  it('records the same state as the replay and the 3D picture at every step, a stop on a step too', () => {
    // The first two stop exactly on a step (0.025 s = 6 steps, 0.3 s = 72 steps).
    const cases: Params[] = [
      { v0: 0.05, mu: 0.2, m: 1, L: 3, g: 10 },
      { v0: 2.1, mu: 0.7, m: 4.5, L: 3, g: 10 },
      { v0: 0, mu: 0.4, m: 1, L: 1.2, g: 9.81 },
      { v0: 1e-323, mu: 1, m: 1, L: 3, g: 10 },
    ];
    for (const g of [9.8, 9.81, 10])
      for (const mu of [0.2, 0.4, 0.5, 1])
        for (let k = 1; k <= 20; k++) cases.push({ v0: k * 0.25, mu, m: 1, L: 3, g });
    // A typed μ (six decimals) that puts the stop within rounding of a step: v₀ 3.9, μ 0.508033.
    for (let k = 40; k <= 380; k += 4)
      cases.push({ v0: 3.9, mu: Number(((3.9 * 240) / (9.8 * k)).toFixed(6)), m: 2, L: 3, g: 9.8 });
    const engine = new InclineEngine();
    const state = new Float64Array(engine.stateSize);
    // Found by search: the rounding of 352 steps of v and of t decides these two, each its own way.
    cases.push(
      { v0: 4.69573, mu: 0.327001, m: 1, L: 3, g: 9.7909 },
      { v0: 4.69958, mu: 0.327229, m: 1, L: 3, g: 9.7921 },
    );
    let compared = 0;
    for (const p of cases) {
      if ((bagSlide.validate?.(p) ?? []).length > 0) continue;
      compared += 1;
      engine.reset(bagEngineParams(p));
      for (let first = true; first || !engine.finished(); first = false) {
        if (!first) engine.step();
        engine.readState(state);
        const exact = bagSlide.exactState?.(p, engine.time()) ?? new Float64Array(6);
        const gap = Math.max(...state.map((value, i) => Math.abs(value - (exact[i] ?? NaN))));
        if (!(gap < 1e-9)) throw new Error(`${JSON.stringify(p)} t=${engine.time()} gap=${gap}`);
      }
    }
    expect(compared).toBeGreaterThan(250);
  });

  it('the 3D timer and marker stop with the replay, and values no slider gives never hang it', () => {
    const p = { v0: 0.05, mu: 0.45, m: 0.6, L: 3, g: 10 };
    const stop = bagStopTime(p);
    for (const t of [stop * (1 - 1e-15), stop, (2 / 3) * (4 / 240), stop * (1 + 1e-15)])
      expect(bagStopped(p, t), `t=${t}`).toBe(bagSlide.exactState?.(p, t)[IS.v] === 0);
    // From a hand-edited project file: refused before a run, and never a loop without end.
    for (const odd of [{ g: -10 }, { g: 0.01 }, { mu: 0 }, { mu: 1e-10 }, { m: NaN }, { v0: -1 }]) {
      expect(bagSlide.validate?.({ ...p, ...odd }), JSON.stringify(odd)).toHaveLength(1);
      for (const t of [0, 0.01, 1]) expect(typeof bagStopped({ ...p, ...odd }, t)).toBe('boolean');
    }
    expect(bagSlide.validate?.({ ...p, g: 0.01 })[0]?.vi).toBe(
      'Gia tốc trọng trường phải nằm trong khoảng 1 m/s² – 25 m/s².',
    );
    for (const d of bagSlide.params)
      for (const value of [d.min ?? 0, d.max ?? 0])
        if (d.key !== 'v0' || value === 0)
          expect(bagSlide.validate?.({ ...p, [d.key]: value }), `${d.key} ${value}`).toEqual([]);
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
    // 2.1/(0.7·10) comes out a hair above 0.3: at rest there all the same.
    const tie = { ...p, v0: 2.1, mu: 0.7, m: 4.5, g: 10 };
    for (const index of [IS.v, IS.a, IS.friction]) expect(exact(tie, 0.3)[index]).toBe(0);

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

  it('ends at rest on the stopping point, in the engine and in the replay, whatever the numbers', () => {
    for (const mu of [0.1, 0.15, 0.3, 0.35, 0.4, 1])
      for (const v0 of [0.05, 0.3, 2.5, 4, 8])
        for (const m of [1, 2.5, 4.5])
          for (const g of [1.62, 9.8, 9.81, 10]) {
            const p = { ...bagSlide.defaults, v0, mu, m, g };
            const engine = new InclineEngine();
            engine.reset(bagEngineParams(p));
            while (!engine.finished()) engine.step();
            const state = new Float64Array(engine.stateSize);
            engine.readState(state);
            const name = JSON.stringify({ v0, mu, m, g });
            expect(engine.time() - bagStopTime(p), name).toBeLessThan(2.01 / 240);
            const replay = bagSlide.exactState?.(bagEngineParams(p), engine.time());
            for (const end of [state, replay]) {
              expect(end?.[IS.s], name).toBeCloseTo(bagStopDistance(p), 7);
              for (const index of [IS.v, IS.a, IS.friction])
                expect(Math.abs(end?.[index] ?? NaN), name).toBe(0);
            }
          }
  });

  it('asks for another push when the bag would slide off the court', () => {
    expect(bagSlide.validate?.(bagSlide.defaults)).toEqual([]);
    expect(bagSlide.validate?.({ ...bagSlide.defaults, g: 1.62 })[0]?.vi).toContain('8 m');
    // Exactly at the end of the court (8.000000000000002 m as computed): still on it.
    expect(bagSlide.validate?.({ ...bagSlide.defaults, v0: 4.4, mu: 0.2, g: 6.05 })).toEqual([]);
  });

  it('can stop within 10 cm of the line whatever g the settings use', () => {
    for (const g of [1, 1.62, 9.8, 9.81, 10, 16.67, 25]) {
      const start: Params = { ...bagSlide.defaults, ...BAG_SLIDE_CHALLENGE.start, g };
      expect(evaluate(bagSlide, BAG_SLIDE_CHALLENGE, start, {}).state).toBe('trying');
      const speeds = Array.from({ length: 101 }, (_, k) => k * 0.05);
      expect(
        speeds.some(
          (v0) => evaluate(bagSlide, BAG_SLIDE_CHALLENGE, { ...start, v0 }, {}).state === 'done',
        ),
        `g = ${g}`,
      ).toBe(true);
    }
  });

  it('counts a miss of exactly 10 cm, and keeps its line when the prediction is run meanwhile', () => {
    const miss = { ...bagSlide.defaults, L: 1.2, v0: 2.6, mu: 0.4, g: 6.5 };
    expect(answer(miss, 'gap').value).toBeCloseTo(-0.1, 12);
    expect(evaluate(bagSlide, BAG_SLIDE_CHALLENGE, miss, {}).state).toBe('done');
    expect(BAG_SLIDE_POE.start?.L).toBe(BAG_SLIDE_CHALLENGE.start?.L);
  });

  it('keeps the friction arrow and its name inside the picture at the start', () => {
    for (const mu of [0.2, 0.4, 1])
      for (const L of [1, 3, 6]) {
        const p = { ...bagSlide.defaults, mu, L, g: 9.8 };
        const { xMin, xMax } = bagSlide.view(p);
        const tip = -BAG_SIZE.length / 2 - 0.1 * mu * (xMax - xMin);
        // At least 5.9 % of the picture is left for the name.
        expect((tip - xMin) / (xMax - xMin), `μ = ${mu}, L = ${L}`).toBeGreaterThan(0.059);
      }
  });

  it('shows the whole slide at every value the sliders offer on Earth, the bag still in sight', () => {
    const p = { ...bagSlide.defaults, v0: 5, mu: 0.2, g: 9.8 };
    expect(bagSlide.validate?.(p)).toEqual([]);
    const view = bagSlide.view(p);
    expect(view.xMax).toBeGreaterThan(bagStopDistance(p));
    expect((BAG_SIZE.length * 808) / (view.xMax - view.xMin)).toBeGreaterThanOrEqual(20);
  });

  it('predicts stopping distance ×4 when release speed doubles', () => {
    for (const g of [1, 1.62, 9.81, 25]) {
      const result = observe(bagSlide, BAG_SLIDE_POE, {
        ...bagSlide.defaults,
        ...BAG_SLIDE_POE.start,
        g,
      });
      if (!result) throw new Error('missing prediction result');
      expect(result.after / result.before).toBeCloseTo(4, 10);
      expect(BAG_SLIDE_POE.choices[result.correct]).toEqual({ kind: 'ratio', ratio: 4 });
    }
  });
});
