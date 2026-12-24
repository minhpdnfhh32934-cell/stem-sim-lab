import { describe, expect, it } from 'vitest';
import { EngineRunner } from '@/core/sim/runner';
import { accel1D, advance1D } from '../common/coulomb1d';
import { PU, PulleyEngine, pulleyInput, reduce, tension } from './engine';
import { applyAutoDefaults } from '../autoDefaults';
import { drawn, meet } from '../field/testing';
import type { ParamSource } from '../types';
import { geometry, numericTravel, pulley } from './scenes';

const g = 9.81;

describe('pulley systems', () => {
  it('Atwood machine: a = (m2 − m1)g/(m1 + m2), T = 2 m1 m2 g/(m1 + m2)', () => {
    const q = pulleyInput({ config: 0, m1: 2, m2: 3, g });
    const a = accel1D(reduce(q), 0).a;
    expect(a).toBeCloseTo(g / 5, 12);
    expect(tension(q, a)).toBeCloseTo((2 * 2 * 3 * g) / 5, 12);
  });

  it('block on a table: a = (m2 − μ m1) g/(m1 + m2)', () => {
    const q = pulleyInput({ config: 1, m1: 2, m2: 1, muS: 0.25, muK: 0.2, g });
    expect(accel1D(reduce(q), 0).a).toBeCloseTo(((1 - 0.2 * 2) * g) / 3, 12);
  });

  it('a balanced pair stays at rest, whatever the rounding (#477)', () => {
    const balance = [
      ...[9.8, 9.81, 10].flatMap((g) =>
        [0.05, 1, 3.7, 10].map((m2) => ({
          config: 2,
          m1: 2 * m2,
          m2,
          theta: Math.PI / 6,
          mu: 0,
          g,
        })),
      ),
      { config: 1, m1: 3, m2: 0.9, mu: 0.3, g },
    ];
    for (const p of balance)
      expect(accel1D(reduce(pulleyInput(p)), 0), JSON.stringify(p)).toMatchObject({
        a: 0,
        regime: 'static',
      });
  });

  it('stays at rest when m2 g ≤ μs m1 g', () => {
    const q = pulleyInput({ config: 1, m1: 5, m2: 1, muS: 0.3, muK: 0.2, g });
    expect(accel1D(reduce(q), 0).regime).toBe('static');
  });

  it('incline: m1 pulled up a 30° slope by a heavier hanging m2', () => {
    const q = pulleyInput({ config: 2, m1: 1, m2: 2, theta: Math.PI / 6, muS: 0.1, muK: 0.1, g });
    const expected = (2 * g - g * 0.5 - 0.1 * g * Math.cos(Math.PI / 6)) / 3;
    expect(accel1D(reduce(q), 0).a).toBeCloseTo(expected, 12);
  });

  it('travel time matches Dormand–Prince', () => {
    const q = pulleyInput({ config: 0, m1: 1, m2: 1.5, travel: 1.2, g });
    const a = accel1D(reduce(q), 0).a;
    expect(numericTravel(q)!.t).toBeCloseTo(Math.sqrt((2 * 1.2) / a), 9);
  });

  it('advance1D lands exactly on the limit', () => {
    const r = advance1D({ M: 1, D: 2, Fs: 0, Fk: 0 }, 0.99, 0.5, 0.1, -1, 1);
    expect(r.hitLimit).toBe(true);
    expect(r.s).toBeCloseTo(1, 12);
  });
});

describe('pulley picture', () => {
  const at = (p: Record<string, number>) => pulleyInput({ ...pulley.defaults, g, ...p });

  it('keeps the two hanging blocks apart and the rising one below the pulley', () => {
    for (const travel of [0.2, 1.2, 3]) {
      const { pulley: wheel, m1, m2 } = geometry(at({ config: 0, travel }), travel);
      expect(m2.x - m1.x).toBeGreaterThan(0.3 + 0.1);
      expect(m1.y + 0.15).toBeLessThan(wheel.y - wheel.r);
    }
  });

  it('runs the string along the slope from the middle of m₁ to the pulley', () => {
    for (const config of [1, 2])
      for (const deg of [5, 30, 75])
        for (const s of [0, 1]) {
          const {
            pulley: wheel,
            m1,
            m2,
          } = geometry(at({ config, theta: (deg * Math.PI) / 180 }), s);
          const [c, sn] = [Math.cos(m1.angle), Math.sin(m1.angle)];
          // The tangent point of the string on the pulley, seen from m₁: straight up the surface.
          const [dx, dy] = [wheel.x - sn * wheel.r - m1.x, wheel.y + c * wheel.r - m1.y];
          expect(dx * sn - dy * c).toBeCloseTo(0, 12);
          expect(m2.x).toBeCloseTo(wheel.x + wheel.r, 12);
        }
  });

  it('leaves room where a heavy m₁ slides down the slope and lifts m₂', () => {
    for (const deg of [30, 75])
      for (const travel of [0.2, 1.2, 3]) {
        const q = at({ config: 2, m1: 10, theta: (deg * Math.PI) / 180, travel });
        const { pulley: wheel, m1, m2 } = geometry(q, -travel);
        expect(m2.y + 0.15).toBeLessThan(wheel.y - wheel.r);
        // Its lower corner on the slope is not under the ground.
        expect(m1.y - 0.15 * (Math.cos(m1.angle) + Math.sin(m1.angle))).toBeGreaterThan(-1e-9);
      }
  });

  it('ends both arrows of T and their names on the string, before the pulley', () => {
    for (const config of [1, 2])
      for (const deg of [15, 30, 75])
        for (const [m1, m2] of [
          [2, 1],
          [2, 2],
          [1, 10],
          [3, 2],
          [10, 1],
        ] as const) {
          const p = { ...pulley.defaults, g, config, theta: (deg * Math.PI) / 180, m1, m2 };
          const e = new PulleyEngine();
          e.reset(p);
          const st = new Float64Array(e.stateSize);
          for (let i = 0; i < 1000; i++) {
            e.readState(st);
            if (i > 0 && e.finished()) break;
            if (i % 40 === 0) {
              const { texts, marks, cam } = drawn(pulley, p, st);
              const { pulley: wheel } = geometry(pulleyInput(p), st[PU.s] ?? 0);
              const at = cam.toScreen(wheel.x, wheel.y);
              const circle = marks.find(
                (m) =>
                  m.op === 'fill' &&
                  m.color === 'panel' &&
                  Math.abs(m.x0 + m.x1 - 2 * at.sx) < 1e-6,
              );
              expect(circle).toBeDefined();
              const names = texts.filter((m) => m.text === 'T');
              expect(names).toHaveLength(2);
              for (const name of names)
                expect(circle && meet(name, circle), `${JSON.stringify(p)} ${String(i)}`).toBe(
                  false,
                );
            }
            e.step();
          }
        }
  });

  it('moves in every arrangement with the start values, and keeps a mass that was given', () => {
    const sources = Object.fromEntries(
      Object.keys(pulley.defaults).map((key): [string, ParamSource] => [key, 'default']),
    );
    const start = (config: number, over: Record<string, ParamSource> = {}) =>
      applyAutoDefaults(pulley, { ...pulley.defaults, g, config }, { ...sources, ...over });
    for (const config of [0, 1, 2])
      expect(Math.abs(accel1D(reduce(pulleyInput(start(config))), 0).a)).toBeGreaterThan(1);
    expect(start(1).m2).toBe(1);
    expect(start(2, { m2: 'user' }).m2).toBe(1);
  });
});

describe('pulley engine and scene', () => {
  it('engine reaches the floor at the analytic time', () => {
    const params = { config: 0, m1: 1, m2: 1.5, travel: 1.2, g };
    const e = new PulleyEngine();
    e.reset(params);
    const run = new EngineRunner(e, 1000);
    for (let i = 0; i < 1000 && !e.finished(); i++) run.frame(1 / 60, 1);
    const st = new Float64Array(e.stateSize);
    e.readState(st);
    expect(st[PU.s]).toBeCloseTo(1.2, 10);
    const a = (0.5 * g) / 2.5;
    expect(st[PU.v]).toBeCloseTo(Math.sqrt(2 * a * 1.2), 9);
  });

  it('default scene solution agrees with its checks', () => {
    const sol = pulley.solve(pulley.defaults, 'vi');
    for (const a of sol.answers) if (a.check !== undefined) expect(a.check).toBeCloseTo(a.value, 8);
  });

  it('ends at the exact instant when the end falls on a step', () => {
    // Atwood 1 kg and 3 kg, g = 10: a = 5 m/s², 0.4 m after 0.4 s = 96 steps, at 2 m/s.
    const e = new PulleyEngine();
    e.reset({ config: 0, m1: 1, m2: 3, travel: 0.4, g: 10 });
    for (let i = 0; i < 200 && !e.finished(); i++) e.step();
    const st = new Float64Array(e.stateSize);
    e.readState(st);
    expect(e.time()).toBeCloseTo(0.4, 12);
    expect(st[PU.v]).toBeCloseTo(2, 12);
    expect(st[PU.s]).toBe(0.4);
  });

  it('ends on the last moment of the motion, says so, and T and P₂ come out of m₂', () => {
    const e = new PulleyEngine();
    e.reset(pulley.defaults);
    const st = new Float64Array(e.stateSize);
    e.readState(st);
    const moving = [st[PU.a], st[PU.T], st[PU.friction]];
    const drawnTexts = () => drawn(pulley, pulley.defaults, st).texts.map((t) => t.text);
    expect(drawnTexts().join()).not.toContain('Ngay trước khi chạm');
    for (let i = 0; i < 1000 && !e.finished(); i++) e.step();
    e.readState(st);
    expect(st[PU.ended]).toBe(1);
    expect([st[PU.a], st[PU.T], st[PU.friction]]).toEqual(moving);
    expect(drawnTexts().join()).toContain('Ngay trước khi chạm');

    // Both from the middle of m₂ and out of it by more than an arrow's head; P₂ is the longer one.
    const { marks, cam } = drawn(pulley, pulley.defaults, st);
    const { m2 } = geometry(pulleyInput(pulley.defaults), st[PU.s] ?? 0);
    const at = cam.toScreen(m2.x, m2.y);
    const heads = marks.filter(
      (m) => m.op === 'fill' && m.color === 'force' && m.x0 < at.sx && m.x1 > at.sx,
    );
    const up = at.sy - Math.min(...heads.map((m) => m.y0));
    const down = Math.max(...heads.map((m) => m.y1)) - at.sy;
    expect(up).toBeGreaterThan(0.15 * cam.scale + 12);
    expect(down / up).toBeCloseTo(9.81 / (9.81 - (st[PU.a] ?? 0)), 6);
  });

  it('keeps the tension of a held sample unknown when that moment is shown again', () => {
    const e = new PulleyEngine();
    e.reset({ ...pulley.defaults, g: 10 });
    e.step();
    e.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
    e.input({ kind: 'dragMove', body: 0, x: 0.5, y: 0 });
    e.step();
    const held = new Float64Array(e.stateSize);
    e.readState(held);
    const at = e.time();
    e.input({ kind: 'dragEnd', body: 0 });
    for (let i = 0; i < 10; i++) e.step();
    const now = new Float64Array(e.stateSize);
    e.readState(now);
    expect(now[PU.T_defined]).toBe(1);
    e.writeState(held, at);
    e.readState(now);
    expect([now[PU.T], now[PU.T_defined]]).toEqual([0, 0]);
    // Free again from here: the next step knows it, and a recording without the slot is a free one.
    e.step();
    e.readState(now);
    expect(now[PU.T_defined]).toBe(1);
    e.writeState(held.slice(0, PU.T_defined), at);
    e.readState(now);
    expect(now[PU.T_defined]).toBe(1);
  });

  it('rests as long again after going back to an earlier moment of the rest', () => {
    const e = new PulleyEngine();
    e.reset({ config: 0, m1: 2, m2: 2, g });
    const half = new Float64Array(e.stateSize);
    for (let i = 0; i < 120; i++) e.step();
    e.readState(half);
    const at = e.time();
    for (let i = 0; i < 400 && !e.finished(); i++) e.step();
    const end = e.time();
    e.writeState(half, at);
    expect(e.finished()).toBe(false);
    for (let i = 0; i < 400 && !e.finished(); i++) e.step();
    expect(e.time()).toBeCloseTo(end, 9);
  });

  it('moved by hand during its rest, it does not end the moment it is let go', () => {
    const e = new PulleyEngine();
    e.reset({ config: 0, m1: 2, m2: 2, g });
    for (let i = 0; i < 180; i++) e.step();
    const rested = e.time();
    e.input({ kind: 'dragStart', body: 1, x: 0, y: 0 });
    e.input({ kind: 'dragMove', body: 1, x: 0, y: 0.1 });
    for (let i = 0; i < 240; i++) e.step();
    e.input({ kind: 'dragEnd', body: 1 });
    e.step();
    expect(e.time()).toBeGreaterThan(rested);
    expect(e.finished()).toBe(false);
  });

  it('marks held tension undefined in the graph and Inspector', () => {
    const engine = new PulleyEngine();
    engine.reset(pulley.defaults);
    engine.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    const graph = pulley.graphs.find((item) => item.id === 'tension');
    const series = graph?.series.find((item) => item.id === 'T');
    const property = pulley.bodies[0]
      ?.properties?.(state, pulley.defaults)
      .find((item) => item.symbol === 'T');

    expect(Number.isNaN(series?.value(state, pulley.defaults))).toBe(true);
    expect(Number.isNaN(property?.value)).toBe(true);
    expect(state[PU.T_defined]).toBe(0);
    expect([...state].every(Number.isFinite)).toBe(true);
    // Between the held and the free sample the time bar interpolates: no number there either.
    state[PU.T_defined] = 0.7;
    state[PU.T] = 5.5;
    expect(Number.isNaN(series?.value(state, pulley.defaults))).toBe(true);
  });
});

describe('Atwood machine with equal masses', () => {
  it('stays balanced: a = 0, T = m g, no infinite travel time or NaN speed', () => {
    const p = { ...pulley.defaults, config: 0, m1: 2, m2: 2, g };
    expect(pulley.validate?.(p) ?? []).toEqual([]);
    const sol = pulley.solve(p, 'en');
    const ans = (id: string) => sol.answers.find((a) => a.id === id);
    expect(ans('acceleration')?.value).toBe(0);
    expect(ans('tension')?.value).toBeCloseTo(2 * g, 12);
    expect(ans('travel_time')).toBeUndefined();
    expect(ans('travel_speed')).toBeUndefined();
    for (const a of sol.answers) expect(Number.isFinite(a.value), a.id).toBe(true);
  });
});
