import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { dopri5 } from '@/core/ode/dopri5';
import { answerValue, challengesFor } from '@/learn/challenges';
import { drawn } from '../field/testing';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import { FC, ForcesEngine } from './engine';
import { forceSet, resultant, resultantByAngles, runLength } from './model';
import { forceComposition, nameSide } from './scenes';

const D = Math.PI / 180;
const base = forceComposition.defaults;

describe('adding and resolving forces (VL10 Bài 13)', () => {
  it('names F₁ and F₂ outside their parallelogram, whichever way it turns', () => {
    for (const a1 of [0, 40, 170])
      for (const turn of [90, 30, -30, -120]) {
        const a = [a1 * D, (a1 + turn) * D];
        // The side of force i on which the other one lies (1: to its left).
        const inside = (i: 0 | 1) => Math.sign(Math.sin((a[1 - i] ?? 0) - (a[i] ?? 0)));
        expect([nameSide(a, 0), nameSide(a, 1)]).toEqual([-inside(0), -inside(1)]);
      }
  });

  it('keeps the strings and the parallelogram in the picture from the start to the end of a run', () => {
    for (const over of [{}, { count: 2 }, { count: 2, a1: 200 * D, a2: 250 * D }, { F3: 10 }]) {
      const p = { ...base, ...over };
      const engine = new ForcesEngine();
      engine.reset(p);
      const state = new Float64Array(engine.stateSize);
      for (const end of [false, true]) {
        while (end && !engine.finished()) engine.step();
        engine.readState(state);
        const { marks, cam } = drawn(forceComposition, p, state);
        const lines = marks.filter(
          (m) => m.op === 'stroke' && ['muted', 'faint'].includes(m.color),
        );
        expect(lines.length).toBeGreaterThan(3);
        // The title and the time bar lie over the 48 px of margin.
        expect(Math.min(...lines.map((m) => m.y0)), JSON.stringify(over)).toBeGreaterThan(46);
        expect(Math.max(...lines.map((m) => m.y1))).toBeLessThan(cam.height - 46);
        expect(Math.min(...lines.map((m) => m.x0))).toBeGreaterThan(46);
        expect(Math.max(...lines.map((m) => m.x1))).toBeLessThan(cam.width - 46);
      }
    }
  });

  it('3 N along Ox and 4 N along Oy add to 5 N at 53,13°', () => {
    const R = resultant(forceSet({ ...base, count: 2, F1: 3, a1: 0, F2: 4, a2: 90 * D }));
    expect(R.size).toBeCloseTo(5, 12);
    expect(R.angle / D).toBeCloseTo(Math.atan2(4, 3) / D, 10);
  });

  it('the parallelogram rule: R² = F₁² + F₂² + 2F₁F₂cos α, from 0° to 180°', () => {
    for (const alpha of [0, 30, 60, 90, 120, 150, 180]) {
      const q = forceSet({ ...base, count: 2, F1: 3, a1: 20 * D, F2: 4, a2: (20 + alpha) * D });
      const expected = Math.sqrt(9 + 16 + 24 * Math.cos(alpha * D));
      expect(resultant(q).size).toBeCloseTo(expected, 12);
      expect(resultantByAngles(q)).toBeCloseTo(expected, 12);
    }
  });

  it('components and the angles-only formula agree over a slider sweep (two and three forces)', () => {
    const sets = [...sliderEnds(forceComposition), ...sliderSweep(forceComposition, 300, 13)];
    for (const p of sets) {
      const q = forceSet(p);
      expect(Math.abs(resultant(q).size - resultantByAngles(q))).toBeLessThan(1e-9);
    }
    expect(sets.map((p) => checkMisses(forceComposition, p)).filter((m) => m.length > 0)).toEqual(
      [],
    );
  });

  it('the second route is another calculation, not the same sum again', () => {
    const q = forceSet(base);
    expect(resultantByAngles(q)).not.toBe(resultant(q).size);
    expect(resultantByAngles(q)).toBeCloseTo(resultant(q).size, 12);
  });

  it('the second route keeps its digits near balance', () => {
    // 3, 4 and 5 N, the third a hair off: R is 5δ, far below the forces.
    for (const off of [1e-3, 1e-5, 1e-7]) {
      const p = { ...base, count: 3, F1: 3, a1: 0, F2: 4, a2: 90 * D, F3: 5 };
      expect(checkMisses(forceComposition, { ...p, a3: Math.atan2(-4, -3) + off })).toEqual([]);
    }
  });

  it('the balance challenge is won only by forces that really balance', () => {
    const c = challengesFor('forceComposition').find((x) => x.id === 'forceComposition.balance');
    const { tol } = c?.goal as { tol: number };
    const with3 = (F3: number) => ({ ...base, ...c?.start, F3 });
    const R = (F3: number) => answerValue(forceComposition, with3(F3), 'R');
    expect(R(5)).toBeLessThan(tol);
    expect(resultant(forceSet(with3(5))).balanced).toBe(true);
    expect(R(4.99)).toBeGreaterThan(tol);
  });

  it('balanced forces: the ring never moves, and the solution says so', () => {
    // 3 N at 0°, 4 N at 90° and 5 N exactly opposite their resultant.
    const back = Math.atan2(4, 3) + Math.PI;
    const p = { ...base, count: 3, F1: 3, a1: 0, F2: 4, a2: 90 * D, F3: 5, a3: back };
    expect(resultant(forceSet(p)).size).toBeLessThan(1e-12);
    const e = new ForcesEngine();
    e.reset(p);
    const s = new Float64Array(e.stateSize);
    while (!e.finished()) {
      e.step();
      e.readState(s);
      expect(Math.hypot(s[FC.x] ?? 0, s[FC.y] ?? 0)).toBeLessThan(1e-12);
    }
    const last = forceComposition.solve(p, 'vi').steps.at(-1)?.text.vi ?? '';
    expect(last).toMatch(/^Hợp lực bằng 0/);
  });

  it('unbalanced forces: the engine follows ½·(R/m)·t², as DOPRI5 does', () => {
    const p = { ...base, m: 2.5 };
    const q = forceSet(p);
    const R = resultant(q);
    const e = new ForcesEngine();
    e.reset(p);
    const s = new Float64Array(e.stateSize);
    while (!e.finished()) e.step();
    e.readState(s);
    const T = e.time();
    expect(T).toBeCloseTo(runLength(q), 2);
    const ref = dopri5(
      (_t, y, dy) => {
        dy[0] = y[2] ?? 0;
        dy[1] = y[3] ?? 0;
        dy[2] = R.x / q.m;
        dy[3] = R.y / q.m;
      },
      [0, 0, 0, 0],
      0,
      T,
      { rtol: 1e-12, atol: 1e-14 },
    );
    expect(s[FC.x]).toBeCloseTo(ref.y[0] ?? 0, 10);
    expect(s[FC.y]).toBeCloseTo(ref.y[1] ?? 0, 10);
    expect(s[FC.vx]).toBeCloseTo(ref.y[2] ?? 0, 10);
    // It moves along the resultant.
    expect(Math.atan2(s[FC.y] ?? 0, s[FC.x] ?? 0)).toBeCloseTo(R.angle, 10);
  });

  it('tiny forces still move the ring; only forces that cancel leave it still', () => {
    const end = (p: Record<string, number>) => {
      const e = new ForcesEngine();
      e.reset(p);
      while (!e.finished()) e.step();
      const s = new Float64Array(e.stateSize);
      e.readState(s);
      return { t: e.time(), x: s[FC.x] ?? NaN, y: s[FC.y] ?? NaN };
    };
    const pull = { ...base, count: 2, F1: 2e-10, F2: 3e-10, a1: 0, a2: 0, m: 0.1 };
    const tiny = end(pull);
    expect(tiny.x / (0.5 * 5e-9 * tiny.t ** 2)).toBeCloseTo(1, 12);
    // The solution says the same as the picture, in formulas KaTeX can write.
    expect(forceComposition.solve(pull, 'vi').answers.map((x) => x.id)).toContain('theta');
    // The last two have a direction, or the balancing force one, of about 1e-5°.
    const side = { ...pull, count: 3, F3: 1e-16, a3: 90 * D };
    for (const p of [pull, side, { ...side, a1: Math.PI, a2: Math.PI }, { ...pull, a2: 1e-7 * D }])
      for (const locale of ['vi', 'en'] as const)
        for (const step of forceComposition.solve(p, locale).steps)
          katex.renderToString(step.tex ?? '', { throwOnError: true, strict: 'error' });
    // It pulls for the whole 3 s, not the 2 s of a ring at rest.
    expect(end({ ...pull, m: 1 }).t).toBeCloseTo(3, 2);
    const still = end({ ...base, count: 2, F1: 7, F2: 7, a1: 40 * D, a2: -140 * D, m: 0.1 });
    expect([still.x, still.y]).toEqual([0, 0]);
    const opposed = { ...base, count: 2, F1: 5, F2: 5, a1: 0, a2: Math.PI };
    expect(forceComposition.solve(opposed, 'vi').answers.map((x) => x.value)).toEqual([0, 0, 0, 0]);
  });

  it('the balance challenge is solvable at its preset direction (−127°)', () => {
    const p = { ...base, count: 3, a3: -127 * D, F3: 5 };
    expect(resultant(forceSet(p)).size).toBeLessThan(0.025);
  });

  it('no Vietnamese abbreviation in the formulas (an English page shows them too)', () => {
    for (const loc of ['vi', 'en'] as const) {
      const tex = forceComposition
        .solve(base, loc)
        .steps.map((s) => s.tex ?? '')
        .join(' ');
      expect(tex).not.toMatch(/cb\}/);
    }
  });
});
