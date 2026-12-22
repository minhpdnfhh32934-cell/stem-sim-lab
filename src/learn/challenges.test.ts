import { describe, expect, it } from 'vitest';
import { loadScene, sceneIds } from '@/physics/registry';
import type { Params, PhysicsScene } from '@/physics/types';
import { fromSI, toSI } from '@/core/units';
import { formatNumber, tFor } from '@/app/i18n';
import {
  answerValue,
  CHALLENGES,
  challengesFor,
  evaluate,
  optimum,
  OPTIMUM_TOL,
  startParams,
  type Challenge,
} from './challenges';

async function scene(id: string): Promise<PhysicsScene> {
  return loadScene(id);
}

/**
 * Scan one control, then bisect a sign change: where is the target hit within half the
 * tolerance? `null` when it is not (or the goal is not a target).
 */
function rootOf(s: PhysicsScene, c: Challenge, base: Params): number | null {
  if (c.goal.kind !== 'target') return null;
  const goal = c.goal;
  const key = c.controls[0] ?? '';
  const def = s.params.find((d) => d.key === key);
  const unit = def?.unit ?? '1';
  const lo = toSI(def?.min ?? 0, unit);
  const hi = toSI(def?.max ?? 1, unit);
  const f = (x: number) => {
    const v = answerValue(s, { ...base, [key]: x }, goal.answer);
    return v === null ? null : v - goal.value;
  };
  const N = 400;
  let px: number | null = null;
  let pf: number | null = null;
  for (let i = 0; i <= N; i++) {
    const x = lo + ((hi - lo) * i) / N;
    const fx = f(x);
    if (fx === null) {
      px = null;
      pf = null;
      continue;
    }
    if (Math.abs(fx) <= goal.tol / 2) return x;
    if (px !== null && pf !== null && Math.sign(fx) !== Math.sign(pf)) {
      let a = px;
      let b = x;
      let fa = pf;
      for (let k = 0; k < 60; k++) {
        const m = (a + b) / 2;
        const fm = f(m);
        if (fm === null) break;
        if (Math.abs(fm) <= goal.tol / 2) return m;
        if (Math.sign(fm) === Math.sign(fa)) {
          a = m;
          fa = fm;
        } else b = m;
      }
    }
    px = x;
    pf = fx;
  }
  return null;
}

const reachable = (s: PhysicsScene, c: Challenge, base: Params) =>
  c.goal.kind !== 'target' || rootOf(s, c, base) !== null;

/**
 * The learner moves a slider: some slider position next to the root must already be within the
 * tolerance (a tolerance finer than one step needs a typed-in value nobody would guess).
 */
function onSliderStep(s: PhysicsScene, c: Challenge, base: Params): boolean {
  if (c.goal.kind !== 'target') return true;
  const goal = c.goal;
  const root = rootOf(s, c, base);
  const key = c.controls[0] ?? '';
  const def = s.params.find((d) => d.key === key);
  if (root === null || !def || def.step === undefined) return root !== null;
  const unit = def.unit ?? '1';
  const min = def.min ?? 0;
  const k0 = Math.round((fromSI(root, unit) - min) / def.step);
  const kMax = Math.floor(((def.max ?? min) - min) / def.step + 1e-9);
  return [k0 - 1, k0, k0 + 1].some((k) => {
    if (k < 0 || k > kMax) return false;
    const v = answerValue(s, { ...base, [key]: toSI(min + k * def.step!, unit) }, goal.answer);
    return v !== null && Math.abs(v - goal.value) <= goal.tol;
  });
}

describe('challenges (answers checked by the engine)', () => {
  it('every physics topic has at least one challenge', () => {
    for (const id of sceneIds()) expect(challengesFor(id).length, id).toBeGreaterThan(0);
  });

  it('texts never break inside an equation ("t = 5 s"), and a mode switch is named', async () => {
    for (const c of CHALLENGES) {
      for (const text of [c.title, c.task, c.hint]) {
        // ASCII spaces around "=" let the line break inside it; use U+00A0.
        expect(text.vi, c.id).not.toMatch(/ =|= /);
        expect(text.en, c.id).not.toMatch(/ =|= /);
      }
      const s = await loadScene(c.topic);
      const mode = c.start?.mode;
      if (mode === undefined || mode === s.defaults.mode) continue;
      const label = s.params.find((d) => d.key === 'mode')?.choices?.find((x) => x.value === mode);
      expect(c.task.vi, c.id).toContain(label?.label.vi ?? '?');
      // Not the button's name: after a try it reads “Làm lại thử thách”.
      expect(c.task.vi, c.id).toContain('khi bạn bắt đầu thử thách');
      expect(c.task.en, c.id).toContain('when you start the challenge');
      expect(c.task.vi, c.id).not.toContain(tFor('vi')('learn.start'));
      // A target in the thousands is grouped like the rest of the screen ("8.000 V/m").
      if (c.goal.kind === 'target' && c.goal.value >= 1000) {
        expect(c.title.vi, c.id).toContain(formatNumber('vi', c.goal.value));
        expect(c.title.en, c.id).toContain(formatNumber('en', c.goal.value));
      }
    }
  });

  it('ids are unique and controls are real parameters', async () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
    for (const c of CHALLENGES) {
      const s = await scene(c.topic);
      for (const k of c.controls)
        expect(
          s.params.some((d) => d.key === k),
          `${c.id}.${k}`,
        ).toBe(true);
      expect(
        s.solve(s.defaults, 'vi').answers.some((a) => a.id === c.goal.answer),
        c.id,
      ).toBe(true);
    }
  });

  it('places the drone challenge mat at the default range returned by solve()', async () => {
    const challenge = CHALLENGES.find((x) => x.id === 'droneDrop.landingMat');
    if (!challenge || challenge.goal.kind !== 'target')
      throw new Error('missing drone landing mat');
    const s = await scene(challenge.topic);
    const range = s.solve(s.defaults, 'vi').answers.find((answer) => answer.id === 'range')?.value;
    expect(range).toBeDefined();
    expect(challenge.goal.value).toBe(range);
  });

  it('states the table-edge tolerance and keeps 1 m reachable on actual slider steps', async () => {
    const challenge = CHALLENGES.find((x) => x.id === 'tableEdge.mat1');
    if (!challenge || challenge.goal.kind !== 'target')
      throw new Error('missing table-edge 1 m challenge');
    expect(challenge.title.vi).toContain('khoảng 1 m');
    expect(challenge.title.en).toContain('about 1 m');
    expect(challenge.task.vi).toContain('sai lệch tối đa 5 cm');
    expect(challenge.task.en).toContain('within 5 cm');

    const s = await scene(challenge.topic);
    for (const g of [9.8, 9.81, 10]) {
      const start = startParams(s, challenge, g);
      expect(onSliderStep(s, challenge, start), `g = ${g}`).toBe(true);
    }
  });

  it('targets an exact scoring zero for both basket challenges', () => {
    const basket = CHALLENGES.filter((challenge) => challenge.topic.startsWith('basketShot'));
    expect(basket).toHaveLength(2);
    for (const challenge of basket) {
      expect(challenge.goal).toEqual({ answer: 'basket_miss', kind: 'target', value: 0, tol: 0 });
    }
  });

  for (const g of [9.81, 9.8, 10]) {
    it(`each challenge starts unsolved and can be solved inside the sliders (g = ${g})`, async () => {
      for (const c of CHALLENGES) {
        const s = await scene(c.topic);
        const start = startParams(s, c, g);
        expect(s.validate?.(start) ?? [], c.id).toEqual([]);
        const status = evaluate(s, c, start, {});
        expect(status.state, c.id).toBe('trying');
        expect(reachable(s, c, start), `${c.id} reachable`).toBe(true);
        expect(onSliderStep(s, c, start), `${c.id} reachable on a slider step`).toBe(true);
      }
    }, 120_000);
  }

  it('a "max" goal is found by search and accepted near the optimum', async () => {
    const c = CHALLENGES.find((x) => x.id === 'obliqueProjectile.maxRange');
    if (!c) throw new Error('missing');
    const s = await scene(c.topic);
    const start = startParams(s, c);
    const best = optimum(s, c, start);
    // From level ground the range is largest at 45° (closed form v0²/g).
    expect(best.params.angle ?? 0).toBeCloseTo(Math.PI / 4, 2);
    expect(best.value).toBeCloseTo(15 ** 2 / 9.81, 3);
    const at44 = { ...start, angle: (44 * Math.PI) / 180 };
    expect(evaluate(s, c, at44, { angle: 'user' }, best.value).state).toBe('done');
  }, 60_000);

  it('finds the shot-put optimum below 45° and on the actual angle slider steps', async () => {
    const challenge = CHALLENGES.find((x) => x.id === 'shotPut.maxRange');
    if (!challenge) throw new Error('missing shot-put optimum challenge');
    const s = await scene('shotPut');
    const angle = s.params.find((param) => param.key === 'angle');
    if (!angle || angle.unit !== 'deg' || angle.step === undefined)
      throw new Error('shot-put angle slider missing');
    for (const g of [9.8, 9.81, 10]) {
      const start = startParams(s, challenge, g);
      const best = optimum(s, challenge, start);
      const bestAngleDegrees = ((best.params.angle ?? 0) * 180) / Math.PI;
      const v0 = start.v0 ?? 0;
      const h0 = start.h0 ?? 0;
      const closedFormAngle = Math.atan(v0 / Math.sqrt(v0 ** 2 + 2 * g * h0));
      expect(best.params.angle, `closed form, g = ${g}`).toBeCloseTo(closedFormAngle, 4);
      expect(bestAngleDegrees, `g = ${g}`).toBeGreaterThan(41);
      expect(bestAngleDegrees, `g = ${g}`).toBeLessThan(43);
      expect(bestAngleDegrees, `g = ${g}`).toBeLessThan(45);

      const minimum = angle.min ?? 0;
      const steps = Math.floor(((angle.max ?? minimum) - minimum) / angle.step + 1e-9);
      let sliderBest = -Infinity;
      let sliderBestParams = start;
      for (let i = 0; i <= steps; i++) {
        const candidate = { ...start, angle: toSI(minimum + i * angle.step, angle.unit) };
        const value = answerValue(s, candidate, 'range') ?? -Infinity;
        if (value > sliderBest) {
          sliderBest = value;
          sliderBestParams = candidate;
        }
      }
      expect((best.value - sliderBest) / Math.abs(best.value), `g = ${g}`).toBeLessThanOrEqual(
        OPTIMUM_TOL,
      );
      expect(
        evaluate(s, challenge, sliderBestParams, { angle: 'user' }, best.value).state,
        `slider candidate accepted, g = ${g}`,
      ).toBe('done');
    }
  });

  it('changing a parameter that is not a control asks for a restart', async () => {
    const c = CHALLENGES.find((x) => x.id === 'freeFall.t2');
    if (!c) throw new Error('missing');
    const s = await scene(c.topic);
    const st = evaluate(s, c, startParams(s, c), { g: 'user' });
    expect(st).toEqual({ state: 'changed', keys: ['g'] });
  });
});
