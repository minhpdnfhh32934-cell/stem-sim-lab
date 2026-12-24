import { describe, expect, it } from 'vitest';
import { createEngine } from '@/core/sim/engine';
import '@/workers/engines';
import { CHALLENGES, answerValue, evaluate, startParams } from '@/learn/challenges';
import { POES, observe } from '@/learn/poe';
import { fmtAnswer } from '@/physics/common/tex';
import { compareCheck } from '@/physics/tolerance';
import { forceSet, resultant } from '@/physics/forces/model';
import { lessonOf, lessonSims } from '@/physics/registry';
import type { Params } from '@/physics/types';
import { RING_METERS_CHALLENGE, RING_METERS_POE } from './learning';
import {
  angleOfHandle,
  meterForces,
  meterForcesByComponents,
  meterLine,
  readings,
  ringForceParams,
  ringInput,
} from './model';
import { ringMeters } from './scenes';
import { RING_METER, RING_RUN_LENGTH } from './variants';

const rad = (deg: number) => (deg * Math.PI) / 180;
const start = ringMeters.defaults;
const at = (p: Params) => ringInput({ ...start, ...p });
const answer = (p: Params, id: string) => answerValue(ringMeters, { ...start, ...p }, id);

/** Every setting of the sliders. */
function* grid(): Generator<Params> {
  for (const div of RING_METER.divisions)
    for (let Fc = 2; Fc <= 5; Fc += 0.5)
      for (let a1 = 15; a1 <= 75; a1 += 1)
        for (let a2 = 15; a2 <= 75; a2 += 1) yield { a1: rad(a1), a2: rad(a2), Fc, div };
}

describe('ringMeters', () => {
  it('reads 2.9 N and 2.1 N for the 4.0 N of one meter, and 5.0 N is not their resultant', () => {
    const { F1, F2 } = meterForces(at({}));
    expect(F1).toBeCloseTo(2.9282, 4);
    expect(F2).toBeCloseTo(2.0706, 4);
    const r = readings(at({}));
    expect([r.r1, r.r2, r.r]).toEqual([2.9, 2.1, 4]);
    expect(r.R).toBeCloseTo(3.99655, 5);
    expect(r.difference).toBeCloseTo(-0.00345, 5);
    expect(r.bound).toBeCloseTo(0.15, 12);
    const coarse = readings(at({ div: 0.2 }));
    expect([coarse.r1, coarse.r2, coarse.r]).toEqual([3, 2, 4]);
    expect(coarse.R).toBeCloseTo(4.01321, 5);
    const even = readings(at({ a1: rad(60), a2: rad(60) }));
    expect([even.r1, even.r2, even.r, even.difference]).toEqual([4, 4, 4, 0]);
  });

  it('writes what is built from the readings with the digits of the meter', () => {
    const shown = (div: number) =>
      ringMeters
        .solve({ ...start, div }, 'vi')
        .answers.filter(({ id }) => ['r', 'R_read', 'difference'].includes(id))
        .map((a) => fmtAnswer('vi', a));
    expect(shown(0.1)).toEqual(['4,0 N', '4,0 N', '0,0 N']);
    expect(shown(0.05)[0]).toBe('4,00 N');
  });

  it('keeps the two results within 1.5 divisions and the meters within 10 N at every setting', () => {
    let worst = 0;
    let largest = 0;
    for (const p of grid()) {
      const q = ringInput(p);
      const r = readings(q);
      worst = Math.max(worst, Math.abs(r.difference) / q.div);
      largest = Math.max(largest, r.r1, r.r2, r.r);
      const [f, check] = [meterForces(q), meterForcesByComponents(q)];
      if (
        !compareCheck(f.F1, check.F1).agrees ||
        !compareCheck(f.F2, check.F2).agrees ||
        !compareCheck(r.R, Math.hypot(r.x, r.y)).agrees ||
        !resultant(forceSet(ringForceParams(q))).balanced
      )
        expect.fail(JSON.stringify(p));
    }
    expect(worst).toBeLessThanOrEqual(1.5);
    expect(worst).toBeGreaterThan(1.3);
    expect(largest).toBeLessThan(RING_METER.range);
    expect(largest).toBeGreaterThan(9.6);
  });

  it('one meter or two is only another picture: the answers stay', () => {
    expect(ringMeters.solve({ ...start, pull: 1 }, 'vi')).toEqual(ringMeters.solve(start, 'vi'));
  });

  it('writes a reading with the digits of its meter', () => {
    const text = (p: Params) =>
      ringMeters
        .solve({ ...start, ...p }, 'vi')
        .steps.map((step) => step.tex)
        .join(' ');
    expect(text({})).toContain('r = 4{,}0\\,\\text{N}');
    expect(text({ div: 0.05 })).toContain('r_1 = 2{,}95\\,\\text{N}');
  });

  it('stays on O in the engine for the whole run, as the replay says', async () => {
    const engine = await createEngine(ringMeters.engineId);
    for (const p of [
      start,
      { ...start, a1: rad(15), a2: rad(15) },
      { ...start, a1: rad(75), a2: rad(75), Fc: 5 },
    ]) {
      const run = ringMeters.engineParams?.(p) ?? p;
      engine.reset(run);
      const out = new Float64Array(engine.stateSize);
      while (!(engine.finished?.() ?? false)) {
        engine.step();
        engine.readState(out);
        expect([...out]).toEqual([...(ringMeters.exactState?.(run, engine.time()) ?? [])]);
      }
      expect(engine.time()).toBeCloseTo(RING_RUN_LENGTH, 6);
    }
  });

  it('is pulled round by the outer end of each meter, in whole degrees within the slider', () => {
    const [left, right] = ringMeters.bodies;
    for (const [body, key] of [
      [left, 'a1'],
      [right, 'a2'],
    ] as const)
      for (let deg = 15; deg <= 75; deg += 1) {
        const p = { ...start, [key]: rad(deg) };
        const end = body?.position(new Float64Array(4), p) ?? { x: 0, y: 0 };
        expect(body?.dragTo?.(end.x, end.y, p, {})).toEqual({ [key]: rad(deg) });
      }
    expect(left?.position(new Float64Array(4), start).x).toBeLessThan(0);
    // Past the line of the cord, and below the board: the ends of the slider.
    expect(angleOfHandle(-1, 0.2, 0.5)).toBe(rad(15));
    expect(angleOfHandle(-1, -0.5, -0.4)).toBe(rad(75));
    expect(left?.active?.({ ...start, pull: 1 })).toBe(false);
  });

  it('slides the rod out by F/k and keeps the longest meter on the board', () => {
    const rest = meterLine(0);
    const pulled = meterLine(5);
    expect(pulled.outer - rest.outer).toBeCloseTo(0.1, 12);
    expect(pulled.hook).toBe(rest.hook);
    expect(pulled.pointer).toBeCloseTo(rest.pointer, 12); // the pointer goes with the rod
    const longest = meterLine(5 * (Math.sin(rad(75)) / Math.sin(rad(150))));
    expect(longest.foot * Math.sin(rad(75)) + 0.025).toBeLessThan(0.8);
    expect(longest.outer - longest.pointer).toBeLessThan(0.35);
  });

  it('says why a value from a file cannot be shown', () => {
    expect(ringMeters.validate?.(start)).toEqual([]);
    expect(ringMeters.validate?.({ ...start, a1: rad(75), a2: rad(75), Fc: 5 })).toEqual([]);
    expect(ringMeters.validate?.({ ...start, Fc: 12 })[0]?.vi).toContain('giới hạn đo 10 N');
    expect(ringMeters.validate?.({ ...start, a1: 0, a2: 0 })[0]?.vi).toContain('15°');
    expect(ringMeters.validate?.({ ...start, a1: rad(120), a2: rad(60) })).toHaveLength(1);
    expect(ringMeters.validate?.({ ...start, Fc: 0 })).toHaveLength(1);
    for (const div of [0, 0.07]) expect(ringMeters.validate?.({ ...start, div })).toHaveLength(1);
    // The panels around the message still read the scene.
    for (const wrong of [{ a1: 0, a2: 0 }, { Fc: 0 }, { Fc: 1e6 }, { a1: Math.PI, a2: 0 }]) {
      expect(() => ringMeters.solve({ ...start, ...wrong }, 'vi')).not.toThrow();
      expect(() => ringMeters.scienceCard({ ...start, ...wrong })).not.toThrow();
    }
  });

  it('is a simulation of the row of forceComposition, not a topic of its own', () => {
    expect(lessonOf('ringMeters')).toBe('forceComposition');
    expect(lessonSims('forceComposition').map(({ id }) => id)).toEqual([
      'forceComposition',
      'ringMeters',
    ]);
    expect(CHALLENGES).toContain(RING_METERS_CHALLENGE);
    expect(POES).toContain(RING_METERS_POE);
  });

  it('is solved only near 60°, not by the angle of the other meter halved or by 45°', () => {
    const p = startParams(ringMeters, RING_METERS_CHALLENGE);
    const state = (deg: number) =>
      evaluate(ringMeters, RING_METERS_CHALLENGE, { ...p, a1: rad(deg) }, {}).state;
    const solved = Array.from({ length: 61 }, (_, i) => 15 + i).filter((d) => state(d) === 'done');
    expect(solved).toEqual([59, 60, 61]);
    expect(state(30)).toBe('trying');
  });

  it('answers its prediction from the solver: the single meter does not notice the angle', () => {
    expect(observe(ringMeters, RING_METERS_POE, { ...start })).toMatchObject({
      before: 4,
      after: 4,
      correct: 2,
    });
    expect(answer({ a2: rad(60) }, 'F1')).toBeCloseTo(3.4641, 4);
  });
});
