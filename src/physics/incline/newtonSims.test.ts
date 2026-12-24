import { describe, expect, it } from 'vitest';
import { pickTex } from '@/core/data/dataset';
import { fromSI } from '@/core/units';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { CHALLENGES } from '@/learn/challenges';
import { POES } from '@/learn/poe';
import type { PhysicsScene } from '../types';
import { lessonOf, lessonSims, loadScene } from '../registry';
import { InclineEngine, IS } from './engine';
import { cargoTow, numericArrivalGap } from './cargoTow/scenes';
import { dumpBed } from './dumpBed/scenes';
import { bagSlide } from './bagSlide/scenes';
import { CARGO_TOW_CHALLENGE, CARGO_TOW_POE } from './cargoTow/learning';
import { DUMP_BED_CHALLENGE, DUMP_BED_POE } from './dumpBed/learning';
import { BAG_SLIDE_CHALLENGE, BAG_SLIDE_POE } from './bagSlide/learning';
import { COASTING_CART_CHALLENGE, COASTING_CART_POE } from './coastingCart/learning';
import { coastingCart } from './coastingCart/scenes';
import { cargoArrival, cargoEngineParams } from './cargoTow/variants';
import { coastingArrival, coastingEngineParams } from './coastingCart/variants';
import { springLauncher } from '../thirdlaw/springLauncher/scenes';
import { drawn } from '../field/testing';

function answer(scene: PhysicsScene, params: Record<string, number>, id: string) {
  const result = scene.solve(params, 'vi').answers.find((item) => item.id === id);
  if (!result) throw new Error(`${scene.id}: missing answer ${id}`);
  return result;
}

function runIncline(params: Record<string, number>) {
  const engine = new InclineEngine();
  engine.reset(params);
  for (let i = 0; i < 20_000 && !engine.finished(); i++) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  return { engine, state };
}

describe('Newton lesson cart scenes', () => {
  it('registers the four lesson-only scenes without adding them to the library', async () => {
    expect(lessonSims('newtonLaws').map(({ id }) => id)).toEqual([
      'newtonLaws',
      'coastingCart',
      'cargoTow',
      'dumpBed',
      'bagSlide',
    ]);
    expect(lessonOf('coastingCart')).toBe('newtonLaws');
    expect(lessonOf('cargoTow')).toBe('newtonLaws');
    expect(lessonOf('dumpBed')).toBe('newtonLaws');
    expect(lessonOf('bagSlide')).toBe('newtonLaws');
    expect((await loadScene('coastingCart')).engineId).toBe('phys.incline');
    expect((await loadScene('cargoTow')).engineId).toBe('phys.incline');
    expect((await loadScene('dumpBed')).engineId).toBe('phys.incline');
    expect((await loadScene('bagSlide')).engineId).toBe('phys.incline');
    expect(CHALLENGES).toContain(COASTING_CART_CHALLENGE);
    expect(CHALLENGES).toContain(CARGO_TOW_CHALLENGE);
    expect(CHALLENGES).toContain(DUMP_BED_CHALLENGE);
    expect(CHALLENGES).toContain(BAG_SLIDE_CHALLENGE);
    expect(POES).toContain(COASTING_CART_POE);
    expect(POES).toContain(CARGO_TOW_POE);
    expect(POES).toContain(DUMP_BED_POE);
    expect(POES).toContain(BAG_SLIDE_POE);
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'coastingCart')?.params).toEqual({
      m: 15,
      v0: 2,
      length: 6,
    });
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'cargoTow')?.params).toEqual({
      m: 40,
      F: 60,
      length: 4,
    });
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'dumpBed')?.params).toEqual({
      theta: (25 * Math.PI) / 180,
      muS: 0.4,
      muK: 0.3,
      m: 40,
      d: 2.4,
    });
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'bagSlide')?.params).toEqual({
      v0: 4,
      mu: 0.4,
      m: 1,
      L: 3,
    });
    expect(lessonSims('newtonThirdLaw').find(({ id }) => id === 'springLauncher')?.params).toEqual({
      m1: 1,
      m2: 2,
      k: 20,
      d: 0.1,
    });
  });

  it('uses valid slider ranges and steps for every default, and puts the 2D cart front at distance s', () => {
    const params = (scene: PhysicsScene) =>
      Object.fromEntries(scene.params.map(({ key, min, max }) => [key, [min, max]]));
    expect(params(coastingCart)).toMatchObject({
      m: [5, 60],
      v0: [0, 5],
      length: [2, 8],
    });
    expect(params(cargoTow)).toMatchObject({
      m: [12, 100],
      F: [0, 200],
      length: [2, 6],
    });
    expect(params(springLauncher)).toMatchObject({ d: [0.5, 12] });
    const scenes = [coastingCart, cargoTow, springLauncher];
    for (const scene of scenes) {
      for (const def of scene.params.filter((param) => param.kind === 'number')) {
        const initial = scene.defaults[def.key];
        if (initial === undefined) continue;
        const shown = fromSI(initial, def.unit ?? '1');
        expect(shown, `${scene.id}/${def.key}: minimum`).toBeGreaterThanOrEqual(
          def.min ?? -Infinity,
        );
        expect(shown, `${scene.id}/${def.key}: maximum`).toBeLessThanOrEqual(def.max ?? Infinity);
        if (def.step !== undefined && def.min !== undefined) {
          const steps = (shown - def.min) / def.step;
          expect(Math.abs(steps - Math.round(steps)), `${scene.id}/${def.key}: step`).toBeLessThan(
            1e-8,
          );
        }
      }
    }
    const s = 1.37;
    const state = new Float64Array(10);
    state[IS.s] = s;
    for (const scene of [coastingCart, cargoTow]) {
      const cart = scene.bodies[0];
      expect(cart).toBeDefined();
      expect((cart?.position(state, scene.defaults).x ?? Number.NaN) + 0.45).toBeCloseTo(s, 12);
    }
  });

  it.each([9.8, 9.81, 10])('keeps both Bài 18 challenges reachable at g = %s m/s²', (g) => {
    const firstStep = { ...dumpBed.defaults, g, theta: (22 * Math.PI) / 180 };
    const beforeStep = { ...firstStep, theta: (21 * Math.PI) / 180 };
    expect(evaluate(dumpBed, DUMP_BED_CHALLENGE, firstStep, {}).state).toBe('done');
    expect(evaluate(dumpBed, DUMP_BED_CHALLENGE, beforeStep, {}).state).not.toBe('done');

    const start = { ...bagSlide.defaults, ...BAG_SLIDE_CHALLENGE.start, g };
    const speeds = Array.from({ length: 101 }, (_, i) => i * 0.05);
    expect(
      speeds.some(
        (v0) => evaluate(bagSlide, BAG_SLIDE_CHALLENGE, { ...start, v0 }, {}).state === 'done',
      ),
    ).toBe(true);
  });

  it('coasts to the finish at the default speed and agrees across closed form, engine and DOPRI5', () => {
    const p = coastingCart.defaults;
    const solved = answer(coastingCart, p, 'time_end');
    expect(coastingArrival(p)).toBe(3);
    expect(solved.value).toBe(3);
    expect(solved.check).toBeCloseTo(solved.value, 8);
    expect(answer(coastingCart, p, 'speed_end').value).toBe(2);
    expect(answer(coastingCart, p, 'acceleration').value).toBe(0);

    const result = runIncline(coastingEngineParams(p));
    expect(result.engine.finished()).toBe(true);
    expect(result.state[IS.s]).toBeCloseTo(p.length ?? 20, 8);
    expect(result.state[IS.v]).toBeCloseTo(p.v0 ?? 0, 8);
  });

  it('reports no finite coasting arrival from rest', () => {
    const p = { ...coastingCart.defaults, v0: 0 };
    expect(coastingArrival(p)).toBeNull();
    const solution = coastingCart.solve(p, 'vi');
    expect(solution.answers.map((item) => item.id)).toEqual(['acceleration']);
    expect(
      coastingCart
        .scienceCard(p)
        .equations.map((equation) => equation.tex)
        .map((tex) => pickTex(tex, 'vi'))
        .join(' '),
    ).not.toContain('L/v_0');
    expect(
      coastingCart
        .scienceCard({ ...p, v0: 2 })
        .equations.map((equation) => equation.tex)
        .map((tex) => pickTex(tex, 'vi'))
        .join(' '),
    ).toContain('L/v_0');
    expect(solution.steps.map((step) => step.text.vi).join(' ')).toContain('không đến vạch');
    const result = runIncline(coastingEngineParams(p));
    expect(result.engine.finished()).toBe(true);
    expect(result.state[IS.v]).toBe(0);
  });

  it('solves the loaded-cart pull, checks it with DOPRI5 and reaches the finish in the engine', () => {
    const p = cargoTow.defaults;
    const arrival = answer(cargoTow, p, 'time_end');
    expect(cargoArrival(p)).toBeCloseTo(Math.sqrt(16 / 3), 12);
    expect(arrival.value).toBeCloseTo(Math.sqrt(16 / 3), 12);
    expect(arrival.check).toBeCloseTo(arrival.value, 7);
    expect(answer(cargoTow, p, 'work').value).toBe(240);
    expect(answer(cargoTow, p, 'kinetic_end').check).toBeCloseTo(240, 7);

    const result = runIncline(cargoEngineParams(p));
    expect(result.engine.finished()).toBe(true);
    expect(result.state[IS.s]).toBeCloseTo(p.length ?? 20, 8);
    expect(result.state[IS.v]).toBeCloseTo(Math.sqrt(12), 7);
  });

  it('gives the pull that brings the loaded cart to the line with the empty one', () => {
    const p = cargoTow.defaults;
    const pull = answer(cargoTow, p, 'pull_same_time');
    expect(pull.value).toBeCloseTo(200, 12);
    expect(pull.check).toBeCloseTo(200, 6);
    expect(answer(cargoTow, { ...p, F: pull.value }, 'arrival_gap').value).toBeCloseTo(0, 12);
  });

  it('keeps the finish timer below the 3D / 2D switch, whatever the length of the track', () => {
    // The stage of a 1366 × 768 window under a row of simulations with its question, the tools on
    // the left and the title above; the switch ends 103 px below the top.
    const stage = { width: 808, height: 361, left: 21, top: 3 };
    for (const scene of [coastingCart, cargoTow])
      for (let length = 2; length <= 8; length += 0.5) {
        const p = { ...scene.defaults, length };
        const { texts } = drawn(scene, p, new Float64Array(8), {}, stage);
        const reading = texts.find((m) => m.text === '–');
        // The box is 26 px high, its reading written 7 px below its middle.
        expect((reading?.y1 ?? 0) - 20, `${scene.id} ${String(length)} m`).toBeGreaterThan(106);
      }
  });

  it('answers the question of each simulation first', () => {
    for (const lesson of ['newtonLaws', 'newtonThirdLaw', 'collisions', 'workPower'])
      for (const sim of lessonSims(lesson)) {
        const scene = [coastingCart, cargoTow, springLauncher].find(({ id }) => id === sim.id);
        if (!scene) continue;
        const p = { ...scene.defaults, ...sim.params };
        expect(sim.answer, sim.id).toBeDefined();
        expect(answer(scene, p, sim.answer).value, sim.id).not.toBeNaN();
      }
  });

  it('keeps the empty reference moving when F = 0 and withholds unreachable finish quantities', () => {
    const p = { ...cargoTow.defaults, F: 0 };
    const solution = cargoTow.solve(p, 'vi');
    expect(solution.answers.map((item) => item.id)).toEqual(['acceleration', 'empty_time']);
    expect(answer(cargoTow, p, 'empty_time').value).toBeCloseTo(Math.sqrt(1.6), 12);
    expect(solution.steps.map((step) => step.text.vi).join(' ')).toContain(
      'Xe rỗng tham chiếu vẫn dùng lực kéo',
    );
    expect(solution.steps.map((step) => step.text.vi).join(' ')).toContain('không đến vạch');
    expect(solution.steps.map((step) => step.tex ?? '').join(' ')).not.toContain('FL=');
    const assumptions = cargoTow
      .scienceCard(p)
      .assumptions.map((text) => text.vi)
      .join(' ');
    expect(assumptions).toContain('12 kg');
    expect(assumptions).toContain('giả định minh họa');
    expect(
      cargoTow
        .scienceCard(p)
        .assumptions.map((text) => text.en)
        .join(' '),
    ).toContain('pending teacher review');
  });

  it('checks the loaded and empty arrival gap with two independent event integrations', () => {
    const p = cargoTow.defaults;
    const inputs: ReturnType<typeof import('./cargoTow/variants').cargoInput>[] = [];
    const eventTimes = [7, 2] as const;
    const gap = numericArrivalGap(p, (input) => {
      inputs.push(input);
      return { t: eventTimes[inputs.length - 1] ?? 0, v: 0 };
    });
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toMatchObject({ m: p.m, F: p.F, length: p.length });
    expect(inputs[1]).toMatchObject({ m: 12, F: 60, length: p.length });
    expect(gap).toBe(5);
    expect(answer(cargoTow, p, 'arrival_gap').check).toBe(numericArrivalGap(p));
  });

  it('opens each Newton row preset with the learner’s gravity setting', async () => {
    const previous = useSettingsStore.getState().defaultGravity;
    useSettingsStore.setState({ defaultGravity: 10 });
    try {
      for (const [lesson, id] of [
        ['newtonLaws', 'coastingCart'],
        ['newtonLaws', 'cargoTow'],
        ['newtonThirdLaw', 'springLauncher'],
      ] as const) {
        const entry = lessonSims(lesson).find((item) => item.id === id);
        await sim.open(id, {
          lesson,
          resume: false,
          ...(entry?.params ? { params: entry.params } : {}),
        });
        expect(useSimStore.getState().params.g, id).toBe(10);
      }
    } finally {
      sim.shutdown();
      useSettingsStore.setState({ defaultGravity: previous });
    }
  });

  it('keeps the prediction answers computed and the target challenges reachable at three g values', () => {
    const cases = [
      { scene: coastingCart, challenge: COASTING_CART_CHALLENGE, params: { v0: 3 } },
      { scene: cargoTow, challenge: CARGO_TOW_CHALLENGE, params: { F: 200 } },
    ] as const;
    for (const g of [9.8, 9.81, 10]) {
      for (const item of cases) {
        const p = { ...item.scene.defaults, ...item.params, g };
        expect(evaluate(item.scene, item.challenge, p, {}).state, `${item.scene.id}, g=${g}`).toBe(
          'done',
        );
      }
    }
    expect(observe(coastingCart, COASTING_CART_POE, coastingCart.defaults)?.correct).toBe(2);
    expect(observe(cargoTow, CARGO_TOW_POE, cargoTow.defaults)?.correct).toBe(1);
  });
});
