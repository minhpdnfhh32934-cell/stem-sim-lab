import { describe, expect, it } from 'vitest';
import { pickTex } from '@/core/data/dataset';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { CHALLENGES } from '@/learn/challenges';
import { POES } from '@/learn/poe';
import { lessonOf, lessonSims, loadScene } from '@/physics/registry';
import { TL, ThirdLawEngine, runLength } from '../engine';
import { stateAt, thirdLawInput } from '../model';
import { numericSeparation } from '../scenes';
import { SPRING_LAUNCHER_CHALLENGE, SPRING_LAUNCHER_POE } from './learning';
import { springLauncher } from './scenes';

function answer(id: string) {
  const result = springLauncher
    .solve(springLauncher.defaults, 'vi')
    .answers.find((item) => item.id === id);
  if (!result) throw new Error(`springLauncher: missing answer ${id}`);
  return result;
}

describe('spring launcher lesson scene', () => {
  it('is only a simulation in the Newton III lesson row', async () => {
    expect(lessonSims('newtonThirdLaw').map(({ id }) => id)).toEqual([
      'newtonThirdLaw',
      'springLauncher',
    ]);
    expect(lessonOf('springLauncher')).toBe('newtonThirdLaw');
    expect((await loadScene('springLauncher')).engineId).toBe('phys.thirdLaw');
    expect(CHALLENGES).toContain(SPRING_LAUNCHER_CHALLENGE);
    expect(POES).toContain(SPRING_LAUNCHER_POE);
  });

  it('checks the closed-form separation with DOPRI5 and the engine state', () => {
    const p = springLauncher.defaults;
    const q = thirdLawInput({ ...p, mu: 0 });
    const check = numericSeparation(q);
    expect(check).not.toBeNull();
    expect(answer('tc').check).toBeCloseTo(answer('tc').value, 8);
    expect(answer('v1_after').check).toBeCloseTo(answer('v1_after').value, 8);
    expect(answer('v2_after').check).toBeCloseTo(answer('v2_after').value, 8);
    expect(answer('momentum_after').value).toBeCloseTo(0, 12);
    expect(answer('energy_after').value).toBeCloseTo(0.5 * q.k * q.d ** 2, 12);
    expect(answer('energy_after').check).toBeCloseTo(answer('energy_after').value, 8);

    const engine = new ThirdLawEngine();
    const params = springLauncher.engineParams?.(p) ?? p;
    engine.reset(params);
    for (let i = 0; i < Math.ceil(runLength(q) / engine.dt); i++) engine.step();
    expect(engine.finished()).toBe(true);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    const expected = stateAt(q, engine.time());
    expect(state[TL.x1]).toBeCloseTo(expected.x1, 9);
    expect(state[TL.v1]).toBeCloseTo(expected.v1, 9);
    expect(state[TL.x2]).toBeCloseTo(expected.x2, 9);
    expect(state[TL.v2]).toBeCloseTo(expected.v2, 9);
  });

  it('states when the spring energy has become the carts’ kinetic energy', () => {
    const equations = springLauncher.scienceCard(springLauncher.defaults).equations;
    const energy = equations.find((equation) => pickTex(equation.tex, 'vi').includes('kd^2'));
    expect(energy?.label?.vi).toContain('Sau khi tách');
    expect(energy?.label?.vi).toContain('trước đó');
    expect(energy?.label?.en).toContain('After separation');
    expect(energy?.label?.en).toContain('remains in the spring');
  });

  it('makes its equal-speed challenge reachable at g = 9.8, 9.81 and 10', () => {
    for (const g of [9.8, 9.81, 10]) {
      const p = { ...springLauncher.defaults, m1: 2, g };
      expect(evaluate(springLauncher, SPRING_LAUNCHER_CHALLENGE, p, {}).state, `g=${g}`).toBe(
        'done',
      );
    }
    expect(observe(springLauncher, SPRING_LAUNCHER_POE, springLauncher.defaults)?.correct).toBe(2);
  });
});
