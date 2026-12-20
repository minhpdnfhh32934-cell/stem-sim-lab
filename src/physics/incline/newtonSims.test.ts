import { describe, expect, it } from 'vitest';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { CHALLENGES } from '@/learn/challenges';
import { POES } from '@/learn/poe';
import type { PhysicsScene } from '../types';
import { lessonOf, lessonSims, loadScene } from '../registry';
import { InclineEngine, IS } from './engine';
import { cargoTow } from './cargoTow/scenes';
import { CARGO_TOW_CHALLENGE, CARGO_TOW_POE } from './cargoTow/learning';
import { COASTING_CART_CHALLENGE, COASTING_CART_POE } from './coastingCart/learning';
import { coastingCart } from './coastingCart/scenes';
import { cargoArrival, cargoEngineParams } from './cargoTow/variants';
import { coastingArrival, coastingEngineParams } from './coastingCart/variants';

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
  it('registers the two lesson-only scenes without adding them to the library', async () => {
    expect(lessonSims('newtonLaws').map(({ id }) => id)).toEqual([
      'newtonLaws',
      'coastingCart',
      'cargoTow',
    ]);
    expect(lessonOf('coastingCart')).toBe('newtonLaws');
    expect(lessonOf('cargoTow')).toBe('newtonLaws');
    expect((await loadScene('coastingCart')).engineId).toBe('phys.incline');
    expect((await loadScene('cargoTow')).engineId).toBe('phys.incline');
    expect(CHALLENGES).toContain(COASTING_CART_CHALLENGE);
    expect(CHALLENGES).toContain(CARGO_TOW_CHALLENGE);
    expect(POES).toContain(COASTING_CART_POE);
    expect(POES).toContain(CARGO_TOW_POE);
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'coastingCart')?.params).toEqual({
      m: 15,
      v0: 2,
      length: 6,
      g: 9.81,
    });
    expect(lessonSims('newtonLaws').find(({ id }) => id === 'cargoTow')?.params).toEqual({
      m: 40,
      F: 60,
      length: 4,
      g: 9.81,
    });
  });

  it('uses the revised slider ranges and puts the 2D cart front at distance s', () => {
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
    const s = 1.37;
    const state = new Float64Array(10);
    state[IS.s] = s;
    for (const scene of [coastingCart, cargoTow]) {
      const cart = scene.bodies[0];
      expect(cart).toBeDefined();
      expect((cart?.position(state, scene.defaults).x ?? Number.NaN) + 0.45).toBeCloseTo(s, 12);
    }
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
    expect(coastingCart.solve(p, 'vi').answers.some((item) => item.id === 'time_end')).toBe(false);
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
