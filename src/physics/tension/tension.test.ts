import { describe, expect, it } from 'vitest';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import { TS, TensionEngine } from './engine';
import {
  HANG,
  angleOfHook,
  forceScale,
  hanging,
  hangingLayout,
  tensions,
  tensionsByComponents,
  weight,
} from './model';
import { stringTension } from './scenes';

const D = Math.PI / 180;
const base = { ...stringTension.defaults, g: 9.81 };

describe('weight and string tension (VL10 Bài 17)', () => {
  it('one vertical string carries the whole weight', () => {
    const h = hanging({ ...base, strings: 1, m: 3 });
    expect(tensions(h).T1).toBeCloseTo(3 * 9.81, 12);
  });

  it('a tension equal to the weight is not called larger', () => {
    for (const a2 of [25, 78]) {
      const notes = stringTension.solve({ ...base, a1: 0, a2: a2 * D }, 'vi').notes ?? [];
      expect(notes.map((n) => n.vi).join(' '), String(a2)).not.toContain('lớn hơn cả trọng lực');
    }
  });

  it('two strings at the same angle: T = P/(2 cos α), more than P beyond 60°', () => {
    for (const a of [10, 30, 60, 80]) {
      const h = hanging({ ...base, a1: a * D, a2: a * D });
      const T = weight(h) / (2 * Math.cos(a * D));
      expect(tensions(h).T1).toBeCloseTo(T, 10);
      expect(tensions(h).T2).toBeCloseTo(T, 10);
    }
    const steep = stringTension.solve({ ...base, a1: 80 * D, a2: 80 * D }, 'vi');
    expect(steep.notes?.length).toBe(1);
    // At exactly 60° each string pulls with the full weight.
    const h60 = hanging({ ...base, a1: 60 * D, a2: 60 * D });
    expect(tensions(h60).T1 / weight(h60)).toBeCloseTo(1, 12);
  });

  it('Lamy’s rule = the two component equations solved directly, over every slider', () => {
    const sets = [...sliderEnds(stringTension), ...sliderSweep(stringTension, 300, 17)].map(
      (p) => ({ ...p, g: p.g ?? 9.81 }),
    );
    expect(sets.map((p) => checkMisses(stringTension, p)).filter((m) => m.length > 0)).toEqual([]);
    for (const p of sets) {
      const h = hanging(p);
      const a = tensions(h);
      const b = tensionsByComponents(h);
      if (!b || !h.two) continue;
      // And the knot really balances: horizontal and vertical sums vanish.
      expect(a.T2 * Math.sin(h.a2) - a.T1 * Math.sin(h.a1)).toBeCloseTo(0, 9);
      expect(a.T1 * Math.cos(h.a1) + a.T2 * Math.cos(h.a2)).toBeCloseTo(weight(h), 9);
    }
  });

  it('two vertical strings: refused, and the solution explains why', () => {
    const p = { ...base, a1: 0, a2: 0 };
    expect(stringTension.validate?.(p)).toHaveLength(1);
    const s = stringTension.solve(p, 'vi');
    expect(s.answers.map((a) => a.id)).toEqual(['P']);
    expect(s.steps.at(-1)?.text.vi).toMatch(/không cho biết mỗi dây/);
  });

  it('the engine holds the tensions still (a static scene)', () => {
    const e = new TensionEngine();
    e.reset(base);
    const s = new Float64Array(e.stateSize);
    const { T1, T2 } = tensions(hanging(base));
    for (let i = 0; i < 100; i++) {
      e.step();
      e.readState(s);
      expect(s[TS.T1]).toBe(T1);
      expect(s[TS.T2]).toBe(T2);
    }
  });

  it('the "equal tensions" challenge: symmetric angles give a ratio of 1', () => {
    const r = stringTension
      .solve({ ...base, a1: 30 * D, a2: 30 * D }, 'vi')
      .answers.find((a) => a.id === 'ratio');
    expect(r?.value).toBeCloseTo(1, 12);
  });

  it('draws every pair of angles true, with both hooks on the beam', () => {
    for (let a1 = 0; a1 <= 85; a1++)
      for (let a2 = 0; a2 <= 85; a2++) {
        const h = hanging({ ...base, a1: a1 * D, a2: a2 * D });
        const { depth, left, right } = hangingLayout(h);
        const misses = [Math.atan2(-left, depth) - h.a1, Math.atan2(right, depth) - h.a2];
        if (
          Math.max(...misses.map(Math.abs)) > 1e-9 ||
          right - left > HANG.beam + 1e-9 ||
          depth > HANG.depth
        )
          expect.fail(`${String(a1)}° / ${String(a2)}°`);
      }
    const flat = hangingLayout(hanging({ ...base, a1: 85 * D, a2: 85 * D }));
    expect(flat.depth).toBeCloseTo(0.175, 3);
    expect(flat.right).toBeCloseTo(2, 9);
    expect(hangingLayout(hanging({ ...base, strings: 1 }))).toEqual({
      depth: 1,
      left: 0,
      right: 0,
    });
  });

  it('a hook left where it is drawn gives its angle back, except past 76° beside a vertical cable', () => {
    const [left, right] = ['hook-left', 'hook-right'].map((id) =>
      stringTension.bodies.find((b) => b.id === id),
    );
    const none = new Float64Array(3);
    for (let a = 0; a <= 85; a++)
      for (let other = 0; other <= 85; other++) {
        if (other === 0 && (a > 75 || a === 0)) continue;
        for (const [body, own, kept] of [
          [left, 'a1', 'a2'],
          [right, 'a2', 'a1'],
        ] as const) {
          const p = { ...base, [own]: a * D, [kept]: other * D };
          const next = body?.dragTo?.(body.position(none, p).x, 0, p, {})[own] ?? NaN;
          if (Math.abs(next - a * D) > 1e-12)
            expect.fail(`${own} ${String(a)}° / ${String(other)}°`);
        }
      }
    // Past the end of the beam, across the knot, and beside a vertical cable.
    const deg = (x: number, a2: number) =>
      Math.round(angleOfHook(hanging({ ...base, a2: a2 * D }), 'left', x) / D);
    expect([deg(-9, 60), deg(1, 60), deg(-9, 0), deg(1, 0)]).toEqual([85, 0, 76, 1]);
    expect(left?.active?.({ ...base, strings: 1 })).toBe(false);
    // The solution says so where the hook stops short of the slider.
    expect(stringTension.solve({ ...base, a2: 0 }, 'vi').notes?.at(-1)?.vi).toContain(
      'thanh trượt',
    );
  });

  it('keeps its three arrows on one scale, none past its hook', () => {
    for (const [a1, a2] of [
      [30, 60],
      [0, 85],
      [85, 85],
      [1, 1],
      [85, 60],
    ] as const) {
      const h = hanging({ ...base, a1: a1 * D, a2: a2 * D });
      const { T1, T2 } = tensions(h);
      const { depth, left, right } = hangingLayout(h);
      const k = forceScale(h, 0.7);
      expect(k * Math.max(T1, T2, weight(h))).toBeLessThanOrEqual(0.7 + 1e-12);
      expect(k * T1).toBeLessThan(Math.hypot(depth, left));
      expect(k * T2).toBeLessThan(Math.hypot(depth, right));
    }
  });
});
