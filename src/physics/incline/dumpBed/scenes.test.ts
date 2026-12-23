import { describe, expect, it } from 'vitest';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { InclineEngine, IS } from '../engine';
import { dumpBed } from './scenes';
import { DUMP_BED_CHALLENGE, DUMP_BED_POE } from './learning';
import {
  dumpCriticalAngle,
  dumpEdgeTime,
  dumpEngineParams,
  dumpInput,
  dumpSlides,
  DUMP_BED_LENGTH,
  DUMP_TRUCK_LAYOUT,
  forceCriticalAngle,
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
  it('shares one 2D and 3D truck layout with a cab over the front axle and a bed hinge on the rails', () => {
    expect(DUMP_TRUCK_LAYOUT.rails.startX).toBe(DUMP_TRUCK_LAYOUT.hinge.x);
    expect(DUMP_TRUCK_LAYOUT.rails.top).toBe(DUMP_TRUCK_LAYOUT.cab.bottom);
    expect(DUMP_TRUCK_LAYOUT.cab.startX).toBeCloseTo(
      DUMP_TRUCK_LAYOUT.hinge.x + DUMP_BED_LENGTH,
      12,
    );
    expect(DUMP_TRUCK_LAYOUT.frontAxleX).toBeGreaterThanOrEqual(DUMP_TRUCK_LAYOUT.cab.startX);
    expect(DUMP_TRUCK_LAYOUT.frontAxleX).toBeLessThanOrEqual(
      DUMP_TRUCK_LAYOUT.cab.startX + DUMP_TRUCK_LAYOUT.cab.length,
    );
    expect(DUMP_TRUCK_LAYOUT.rearAxleX - DUMP_TRUCK_LAYOUT.hinge.x).toBeLessThan(0.6);
    expect(DUMP_TRUCK_LAYOUT.wheelRadius).toBe(0.38);
    expect(DUMP_TRUCK_LAYOUT.rails.endX).toBeGreaterThan(DUMP_TRUCK_LAYOUT.cab.startX + 1.6);
  });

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

  it('pairs one problem coefficient, but keeps a coefficient the learner changes independent of the other', () => {
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.2, muK: 0.3 },
        {
          theta: 'default',
          muS: 'problem',
          muK: 'default',
          m: 'default',
          d: 'default',
          g: 'default',
        },
      ),
    ).toMatchObject({ muS: 0.2, muK: 0.2 });
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.6, muK: 0.3 },
        { theta: 'default', muS: 'user', muK: 'default', m: 'default', d: 'default', g: 'default' },
      ),
    ).toMatchObject({ muS: 0.6, muK: 0.3 });
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.4, muK: 0.25 },
        { theta: 'default', muS: 'default', muK: 'user', m: 'default', d: 'default', g: 'default' },
      ),
    ).toMatchObject({ muS: 0.4, muK: 0.25 });
    expect(
      dumpBed.autoDefaults?.(
        { ...dumpBed.defaults, muS: 0.4, muK: 0.25 },
        {
          theta: 'default',
          muS: 'default',
          muK: 'problem',
          m: 'default',
          d: 'default',
          g: 'default',
        },
      ),
    ).toMatchObject({ muS: 0.25, muK: 0.25 });
  });

  it('gives magnitudes where the crate moves down the bed, and no direction to a friction of zero', () => {
    const solution = dumpBed.solve(dumpBed.defaults, 'en');
    const found = solution.answers.find((item) => item.id === 'acceleration');
    // Positive is up the bed (Science Card): the engine's own value is negative.
    expect(dumpBed.exactState?.(dumpBed.defaults, 0.1)[IS.a]).toBeLessThan(0);
    expect(found?.value).toBeGreaterThan(0);
    expect(found?.label.en).toContain('Magnitude');
    expect(solution.steps[1]?.tex?.startsWith('|a|=')).toBe(true);
    expect(solution.steps[2]?.tex).toContain('|v|=');
    expect(solution.steps[1]?.text.en).toContain('when present');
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
      'angle_excess',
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
    expect(engine.time()).toBeGreaterThan(1);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    expect(state[IS.s]).toBeCloseTo(threshold.d ?? 2.4, 12);
    expect(state[IS.v]).toBe(0);

    const forceThreshold = {
      ...dumpBed.defaults,
      theta: Math.atan(0.6),
      muS: 0.6,
      muK: 0.3,
      m: 40,
      g: 9.8,
    };
    expect(dumpSlides(forceThreshold)).toBe(false);
    const thresholdEngine = new InclineEngine();
    thresholdEngine.reset(dumpEngineParams(forceThreshold));
    for (let i = 0; i < 600 && !thresholdEngine.finished(); i++) thresholdEngine.step();
    const thresholdState = new Float64Array(thresholdEngine.stateSize);
    thresholdEngine.readState(thresholdState);
    expect(thresholdState[IS.s]).toBeCloseTo(2.4, 12);
    expect(thresholdState[IS.v]).toBe(0);
    expect(dumpBed.solve(forceThreshold, 'en').steps[1]?.text.en).toContain('stays at rest');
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
    const theta = p.theta ?? 0;
    const localX = (state[IS.s] ?? 0) + 0.15;
    expect(dumpCrateCenter(p, state).x).toBeCloseTo(
      0.15 + localX * Math.cos(theta) - 0.3 * Math.sin(theta),
      12,
    );
    expect(dumpCrateCenter(p, state).y).toBeCloseTo(
      0.9 + localX * Math.sin(theta) + 0.3 * Math.cos(theta),
      12,
    );
  });

  it('uses the first whole-degree sliding step and keeps exact replay through the tail event', () => {
    const critical = dumpCriticalAngle(dumpBed.defaults);
    const first = ((Math.floor((critical * 180) / Math.PI) + 1) * Math.PI) / 180;
    const met = (theta: number) =>
      evaluate(dumpBed, DUMP_BED_CHALLENGE, { ...dumpBed.defaults, theta }, {}).state === 'done';
    expect(met(first)).toBe(true);
    expect(met(first - Math.PI / 180)).toBe(false);
    expect(met((22.5 * Math.PI) / 180)).toBe(false);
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
    expect(edge[IS.v]).toBeCloseTo(-speed.value, 9);
    expect(edge[IS.off]).toBe(1);
    expect(edge[IS.a]).toBe(0);
    expect(exact(p, time.value + 1e-8)[IS.s]).toBe(0);
    expect(exact(p, time.value + 1e-8)[IS.v]).toBeCloseTo(-speed.value, 9);
    expect(dumpBed.solve(p, 'en').steps[2]?.text.en).toContain('its lower edge reaches the tail');
    expect(dumpBed.solve(p, 'en').steps[2]?.text.en).not.toContain('stops at the tail');

    const oneMetre = { ...p, d: 1, g: 9.8 };
    const engineParams = dumpEngineParams(oneMetre);
    const engine = new InclineEngine();
    engine.reset(engineParams);
    const compare = () => {
      const engineState = new Float64Array(engine.stateSize);
      engine.readState(engineState);
      const replay = exact(engineParams, engine.time());
      for (const index of [IS.s, IS.v, IS.a, IS.friction, IS.N, IS.off])
        expect(replay[index], `replay at t=${engine.time()}, state ${index}`).toBeCloseTo(
          engineState[index] ?? 0,
          9,
        );
    };
    compare();
    for (let i = 0; i < 2000 && !engine.finished(); i++) {
      engine.step();
      compare();
    }
    expect(engine.finished()).toBe(true);
    const tail = new Float64Array(engine.stateSize);
    engine.readState(tail);
    expect(tail[IS.off]).toBe(1);
    expect(tail[IS.v]).toBeLessThan(0);
    expect(engineParams.tEnd).toBeGreaterThan(dumpEdgeTime(oneMetre) ?? Infinity);
  });

  it('gives the static forces of the component formulas and keeps the kinetic-friction prediction faithful', () => {
    const p: Params = { ...dumpBed.defaults, theta: 0.2, g: 9.8 };
    const theta = p.theta ?? 0.2;
    expect(answer(p, 'static_friction').value).toBeCloseTo(
      (p.m ?? 40) * (p.g ?? 9.8) * Math.sin(theta),
      12,
    );
    expect(answer(p, 'max_static_friction').value).toBeCloseTo(
      (p.muS ?? 0.4) * (p.m ?? 40) * (p.g ?? 9.8) * Math.cos(theta),
      12,
    );

    const changed = dumpBed.autoDefaults?.(
      { ...dumpBed.defaults, muK: 0.15 },
      { theta: 'default', muS: 'default', muK: 'user', m: 'default', d: 'default', g: 'default' },
    );
    expect(changed).toMatchObject({ muS: 0.4, muK: 0.15 });
    const result = observe(dumpBed, DUMP_BED_POE, dumpBed.defaults);
    expect(result).not.toBeNull();
    expect(DUMP_BED_POE.choices[result?.correct ?? -1]).toEqual({ kind: 'direction', dir: 'same' });
    expect(
      answer({ ...dumpBed.defaults, muS: 0.4, muK: 0.15 }, 'critical_angle').value,
    ).toBeCloseTo(dumpCriticalAngle(dumpBed.defaults));
  });

  it('replays the engine’s own frames through the tail for a crate that leaves within rounding of a step', () => {
    const p = { ...dumpBed.defaults, theta: (31 * Math.PI) / 180, muS: 0.6, muK: 0.6, d: 2.5 };
    for (const params of [
      { ...p, m: 40, g: 4.23 },
      { ...p, m: 40, g: 9.81 },
      { ...p, m: 7, g: 24.8, d: 0.9 },
    ]) {
      const engine = new InclineEngine();
      engine.reset(dumpEngineParams(params));
      const out = new Float64Array(engine.stateSize);
      while (!engine.finished()) {
        engine.step();
        engine.readState(out);
        const replay = dumpBed.exactState?.(dumpEngineParams(params), engine.time());
        expect(replay?.[IS.off], `t = ${engine.time()}`).toBe(out[IS.off]);
        expect(replay?.[IS.s]).toBeCloseTo(out[IS.s] ?? NaN, 7);
      }
      expect(out[IS.off]).toBe(1);
    }
  });

  it('keeps the crate below the headboard at every distance the slider offers', () => {
    const { max } = dumpBed.params.find((item) => item.key === 'd') ?? {};
    // The crate is 0.3 m long on each side of its middle; the headboard's inner face is at 3.21 m.
    expect((max ?? Infinity) + 0.45).toBeLessThan(3.21);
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
    expect(equation?.tex).toEqual({ vi: 'Q=\\mu_tN\\ell', en: 'Q=\\mu_kN\\ell' });
    expect(equation?.label?.en).toContain('ℓ = 0 at rest');
    expect(
      dumpBed.solve({ ...dumpBed.defaults, theta: 0 }, 'vi').answers.map((item) => item.id),
    ).not.toContain('friction_heat');
  });
});
