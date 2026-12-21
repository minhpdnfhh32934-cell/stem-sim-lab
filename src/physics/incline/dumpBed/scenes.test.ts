import { describe, expect, it } from 'vitest';
import { observe } from '@/learn/poe';
import { InclineEngine, IS } from '../engine';
import { dumpBed } from './scenes';
import { DUMP_BED_POE } from './learning';
import {
  dumpCriticalAngle,
  dumpEngineParams,
  dumpInput,
  dumpSlides,
  forceCriticalAngle,
  isFirstSlidingStep,
  numericDumpEdge,
} from './variants';
import { dumpCrateCenter } from './draw';
import type { Params } from '../../types';

function answer(params: Record<string, number>, id: string) {
  const found = dumpBed.solve(params, 'vi').answers.find((item) => item.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe('dump bed friction scene', () => {
  it('keeps all defaults on their controls and enforces μk ≤ μs', () => {
    expect(dumpBed.defaults).toMatchObject({
      theta: (25 * Math.PI) / 180,
      muS: 0.4,
      muK: 0.3,
      m: 40,
      d: 2.4,
    });
    for (const key of ['theta', 'muS', 'muK', 'm', 'd']) {
      const param = dumpBed.params.find((item) => item.key === key);
      const storedValue = dumpBed.defaults[key] ?? Number.NaN;
      const value = key === 'theta' ? (storedValue * 180) / Math.PI : storedValue;
      expect(param, key).toBeDefined();
      expect(value, key).toBeGreaterThanOrEqual(param?.min ?? Infinity);
      expect(value, key).toBeLessThanOrEqual(param?.max ?? -Infinity);
      const steps = (value - (param?.min ?? 0)) / (param?.step ?? 1);
      expect(steps, key).toBeCloseTo(Math.round(steps), 8);
    }
    expect(dumpBed.validate?.({ ...dumpBed.defaults, muS: 0.3, muK: 0.35 })).toHaveLength(1);
  });

  it('pairs one supplied friction coefficient with the default coefficient', () => {
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.2, muK: 0.3 },
        { theta: 'default', muS: 'user', muK: 'default', m: 'default', d: 'default', g: 'default' },
      ),
    ).toMatchObject({ muS: 0.2, muK: 0.2 });
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.4, muK: 0.25 },
        { theta: 'default', muS: 'default', muK: 'user', m: 'default', d: 'default', g: 'default' },
      ),
    ).toMatchObject({ muS: 0.25, muK: 0.25 });
  });

  it('checks the critical angle from force components and treats equality as static', () => {
    const critical = dumpCriticalAngle(dumpBed.defaults);
    expect(forceCriticalAngle(dumpBed.defaults)).toBeCloseTo(critical, 10);
    const threshold: Params = { ...dumpBed.defaults, theta: critical };
    expect(dumpSlides(threshold)).toBe(false);
    const solution = dumpBed.solve(threshold, 'vi');
    expect(solution.answers.map((item) => item.id)).toEqual([
      'critical_angle',
      'static_friction',
      'max_static_friction',
      'first_slide_step',
    ]);
    expect(
      solution.answers.some((item) => item.id === 'time_edge' || item.id === 'speed_edge'),
    ).toBe(false);
    expect(solution.steps.at(-1)?.tex).toContain('a=0');
    expect(dumpBed.exactState?.(threshold, 0)[IS.s]).toBeCloseTo(threshold.d ?? 2.4, 12);

    const engine = new InclineEngine();
    engine.reset(dumpEngineParams(threshold));
    for (let i = 0; i < 600 && !engine.finished(); i++) engine.step();
    expect(engine.finished()).toBe(true);
    expect(engine.time()).toBeGreaterThanOrEqual(2);
    expect(engine.time()).toBeLessThan(2 + engine.dt);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(state[IS.s]).toBeCloseTo(threshold.d ?? 2.4, 12);
    expect(state[IS.v]).toBe(0);
  });

  it('keeps the 2D body and trail at the drawn crate centre', () => {
    const p = dumpBed.defaults;
    const state = new Float64Array(6);
    state[IS.s] = 1.3;
    const body = dumpBed.bodies[0];
    if (!body) throw new Error('missing dump crate body');
    expect(body.position(state, p)).toEqual(dumpCrateCenter(p, state));
    expect(dumpBed.trail?.(state, p)).toEqual([dumpCrateCenter(p, state)]);
    expect(body.radius(p)).toBeCloseTo(Math.hypot(0.3, 0.3) + 0.005, 2);
  });

  it('uses the first whole-degree sliding step and keeps exact replay through the tail event', () => {
    const critical = dumpCriticalAngle(dumpBed.defaults);
    const first = ((Math.floor((critical * 180) / Math.PI) + 1) * Math.PI) / 180;
    expect(isFirstSlidingStep({ ...dumpBed.defaults, theta: first })).toBe(true);
    expect(isFirstSlidingStep({ ...dumpBed.defaults, theta: first - Math.PI / 180 })).toBe(false);
    expect(dumpSlides({ ...dumpBed.defaults, theta: first - Math.PI / 180 })).toBe(false);

    const p = dumpBed.defaults;
    const distance = p.d ?? 2.4;
    const numeric = numericDumpEdge(dumpInput(p), distance);
    expect(numeric).not.toBeNull();
    const time = answer(p, 'time_edge');
    const speed = answer(p, 'speed_edge');
    const heat = answer(p, 'friction_heat');
    expect(time.check).toBeCloseTo(time.value, 9);
    expect(speed.check).toBeCloseTo(speed.value, 9);
    expect(heat.check).toBeCloseTo(heat.value, 9);
    expect(answer(p, 'acceleration').check).toBeCloseTo(answer(p, 'acceleration').value, 12);

    const exact = dumpBed.exactState;
    if (!exact) throw new Error('missing exactState');
    expect(exact(p, 0)[IS.s]).toBeCloseTo(distance, 12);
    expect(exact(p, time.value - 1e-8)[IS.s]).toBeGreaterThan(0);
    const edge = exact(p, time.value);
    expect(edge[IS.s]).toBe(0);
    expect(edge[IS.v]).toBe(0);
    expect(edge[IS.off]).toBe(1);
    expect(edge[IS.a]).toBe(0);
    expect(exact(p, time.value + 1e-8)[IS.s]).toBe(0);
  });

  it('predicts that halving kinetic friction leaves the critical angle unchanged', () => {
    const result = observe(dumpBed, DUMP_BED_POE, dumpBed.defaults);
    expect(result).not.toBeNull();
    expect(DUMP_BED_POE.choices[result?.correct ?? -1]).toEqual({ kind: 'direction', dir: 'same' });
    expect(
      answer({ ...dumpBed.defaults, theta: dumpCriticalAngle(dumpBed.defaults) }, 'critical_angle')
        .value,
    ).toBeCloseTo(dumpCriticalAngle(dumpBed.defaults));
  });

  it('keeps the friction-heat equation true when the crate does not slide', () => {
    const equation = dumpBed
      .scienceCard(dumpBed.defaults)
      .equations.find((item) => item.label?.vi.startsWith('Nhiệt ma sát') ?? false);
    expect(equation?.tex).toBe('Q=\\mu_kN\\ell');
    expect(equation?.label?.en).toContain('ℓ = 0 at rest');
    expect(
      dumpBed.solve({ ...dumpBed.defaults, theta: 0 }, 'vi').answers.map((item) => item.id),
    ).not.toContain('friction_heat');
  });
});
