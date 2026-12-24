import { describe, expect, it } from 'vitest';
import { evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import { sliderEnds, sliderSweep } from '../../testing';
import { InclineEngine, IS } from '../engine';
import { RAMP_WINCH_CHALLENGE, RAMP_WINCH_POE } from './learning';
import { numericClimb, rampInput, rampLayout, rampLengthAt, rampWorks } from './model';
import { rampWinch } from './scenes';

const value = (p: Record<string, number>, id: string) =>
  rampWinch.solve(p, 'vi').answers.find((a) => a.id === id)?.value ?? NaN;

const SETS = [
  ...sliderSweep(rampWinch, 60, 7),
  ...sliderEnds(rampWinch),
  // A set where the closed-form segments of the incline have no end (its |a| is only rounding).
  { L: 4.817, m: 73.07, mu: 0.00595, v: 0.741, g: 22.12 },
];

describe('rampWinch: the same lift on ramps of different length', () => {
  // Recomputed outside this repository by stepping along the ramp and summing the works.
  it.each([
    [3, 241.787, 725.362, 0.54097],
    [1.5, 349.343, 524.015, 0.74884],
    [6, 181.473, 1088.841, 0.36038],
  ])('L = %d m', (L, F, work, H) => {
    const p = { ...rampWinch.defaults, L };
    expect(value(p, 'F')).toBeCloseTo(F, 2);
    expect(value(p, 'work_pull')).toBeCloseTo(work, 2);
    expect(value(p, 'work_useful')).toBeCloseTo(392.4, 9);
    expect(value(p, 'efficiency')).toBeCloseTo(H, 4);
  });

  it('costs no extra work without friction, and never prints a minus zero', () => {
    for (const L of [1.5, 3, 6]) {
      const p = { ...rampWinch.defaults, mu: 0, L };
      expect(value(p, 'work_pull')).toBeCloseTo(392.4, 9);
      expect(value(p, 'efficiency')).toBeCloseTo(1, 12);
      expect(Object.is(value(p, 'work_friction'), 0)).toBe(true);
    }
  });

  it('shares the work of the pull between the lift and friction', () => {
    for (const p of SETS) {
      const q = rampInput(p);
      const w = rampWorks(q, q.L);
      expect((w.pull + w.friction - w.useful) / w.pull).toBeCloseTo(0, 12);
      const check = numericClimb(q);
      expect(check.v / q.v).toBeCloseTo(1, 9);
      expect(check.t / q.time).toBeCloseTo(1, 9);
    }
  });

  it('runs at a steady speed and ends at the top, as the replay says at every step', () => {
    for (const p of SETS) {
      const params = rampWinch.engineParams?.(p) ?? p;
      const engine = new InclineEngine();
      engine.reset(params);
      const state = new Float64Array(engine.stateSize);
      const steps = Math.ceil(rampInput(p).time / engine.dt) + 5;
      let k = 0;
      let worst = 0;
      while (!engine.finished() && k < steps) {
        engine.step();
        k++;
        engine.readState(state);
        const exact = rampWinch.exactState?.(params, engine.time()) ?? new Float64Array(6);
        for (const i of [IS.s, IS.v, IS.friction, IS.N, IS.off])
          worst = Math.max(
            worst,
            Math.abs((state[i] ?? NaN) - (exact[i] ?? NaN)) / Math.max(1, Math.abs(exact[i] ?? 0)),
          );
        worst = Math.max(worst, Math.abs(state[IS.a] ?? NaN) / (p.g ?? 9.81));
      }
      expect(worst, JSON.stringify(p)).toBeLessThan(1e-9);
      expect(state[IS.off], JSON.stringify(p)).toBe(1);
      expect(state[IS.s]).toBeCloseTo(params.length ?? NaN, 9);
    }
  });

  it('lifts the crate by exactly the same height, its front edge on the top edge at the end', () => {
    for (const L of [1.5, 3, 6]) {
      const q = rampInput({ L });
      const { crate, board, deck, foot, outline } = rampLayout(q);
      expect(crate(L).y - crate(0).y).toBeCloseTo(1, 12);
      // h is marked between the same corner of the first and the last place of the crate.
      expect((outline(L)[0]?.y ?? NaN) - (outline(0)[0]?.y ?? NaN)).toBeCloseTo(1, 12);
      expect(Math.hypot(foot, deck)).toBeCloseTo(board, 12);
      const front = crate(L).x + 0.2 * q.cos + 0.2 * q.sin;
      expect(front).toBeCloseTo(0, 12);
    }
  });

  it('dragging the foot sets the slider length whose foot is nearest, inside the slider', () => {
    const footOf = (L: number) => rampLayout(rampInput({ L })).foot;
    for (const L of [1.5, 2.3, 3, 6]) expect(rampLengthAt(footOf(L) + 0.01)).toBe(L);
    expect(rampLengthAt(5)).toBe(1.5);
    expect(rampLengthAt(-50)).toBe(6);
  });

  it('refuses a hand-edited file outside the sliders and never throws on one', () => {
    for (const odd of [{ L: 0.5 }, { L: NaN }, { mu: -1 }, { v: 0 }, { m: 0 }]) {
      const p = { ...rampWinch.defaults, ...odd };
      expect(rampWinch.validate?.(p), JSON.stringify(odd)).toHaveLength(1);
      expect(() => rampWinch.solve(p, 'vi')).not.toThrow();
    }
    expect(rampWinch.validate?.({ ...rampWinch.defaults, L: 0.5 })[0]?.vi).toBe(
      'Chiều dài dốc phải nằm trong khoảng 1,5 m – 6 m.',
    );
  });
});

describe('rampWinch: challenge and prediction', () => {
  it.each([9.8, 9.81, 10])('200 N: g = %d has a slider step for it, naive ideas miss it', (g) => {
    const start = { ...rampWinch.defaults, g };
    const state = (L: number) =>
      evaluate(rampWinch, RAMP_WINCH_CHALLENGE, { ...start, L }, {}).state;
    expect(state(3)).toBe('trying');
    const winners = Array.from({ length: 46 }, (_, i) => (15 + i) / 10).filter(
      (L) => state(L) === 'done',
    );
    expect(winners.length).toBeGreaterThan(0);
    // "Forget friction" (L = mgh/200) and "the pull is inversely proportional to L".
    expect(state((40 * g) / 200)).toBe('trying');
    expect(state((value(start, 'F') * 3) / 200)).toBe('trying');
  });

  it('a ramp twice as long costs more work', () => {
    const seen = observe(rampWinch, RAMP_WINCH_POE, rampWinch.defaults);
    expect(seen?.before).toBeCloseTo(725.362, 2);
    expect(seen?.after).toBeCloseTo(1088.841, 2);
    expect(RAMP_WINCH_POE.choices[seen?.correct ?? -1]).toEqual({ kind: 'direction', dir: 'up' });
  });
});
