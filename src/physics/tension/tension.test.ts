import { describe, expect, it } from 'vitest';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import { TensionEngine, hangingNow } from './engine';
import {
  CLOSE_SECONDS,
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

  it('an angle that would make a string push, or leave the beam, is refused with its own reason', () => {
    const said = (a1: number, a2: number, strings = 2) =>
      stringTension.validate?.({ ...base, strings, a1: a1 * D, a2: a2 * D }).map((e) => e.vi);
    expect(said(-30, 45)).toEqual(['Góc giữa dây trái và phương thẳng đứng không được âm.']);
    // Not "both strings vertical", although the angles add up to 0.
    expect(said(-30, 30)).toEqual(['Góc giữa dây trái và phương thẳng đứng không được âm.']);
    expect(said(30, (-0.5 * 180) / Math.PI)).toEqual([
      'Góc giữa dây phải và phương thẳng đứng không được âm.',
    ]);
    for (const [a1, a2] of [
      [90, 45],
      [30, 2 / D],
      [4.45 / D, 45],
    ] as const)
      expect(said(a1, a2), `${a1}, ${a2}`).toEqual([expect.stringContaining('nhỏ hơn 90°')]);
    // Past the slider and still a lamp on two strings; and one string has no angle to refuse.
    expect(said(88, 0)).toEqual([]);
    expect(said(-30, 100, 1)).toEqual([]);
  });

  it('two vertical strings: refused, and the solution explains why', () => {
    const p = { ...base, a1: 0, a2: 0 };
    expect(stringTension.validate?.(p)).toHaveLength(1);
    const s = stringTension.solve(p, 'vi');
    expect(s.answers.map((a) => a.id)).toEqual(['P']);
    expect(s.steps.at(-1)?.text.vi).toMatch(/không cho biết mỗi dây/);
  });

  it('one string: the engine holds the tension still in a short run', () => {
    const e = new TensionEngine();
    const p = { ...base, strings: 1 };
    e.reset(p);
    const s = new Float64Array(e.stateSize);
    e.readState(s);
    const start = Array.from(s);
    expect(start.slice(0, 3)).toEqual([weight(hanging(p)), 0, weight(hanging(p))]);
    while (!e.finished()) {
      e.step();
      e.readState(s);
      expect(Array.from(s)).toEqual(start);
    }
    expect(e.time()).toBeCloseTo(5, 9);
  });

  it('two strings: a run closes them to a quarter of their angles and back, balanced all along', () => {
    for (const [a1, a2] of [
      [30, 60],
      [85, 85],
      [0, 85],
      [85, 10],
    ] as const) {
      const p = { ...base, a1: a1 * D, a2: a2 * D };
      const e = new TensionEngine();
      e.reset(p);
      const s = new Float64Array(e.stateSize);
      e.readState(s);
      const start = Array.from(s);
      const { T1, T2 } = tensions(hanging(p));
      expect(start).toEqual([T1, T2, weight(hanging(p)), a1 * D, a2 * D]);
      const P = weight(hanging(p));
      const k = forceScale(hanging(p), 0.42);
      // Share of the learner's angles at 0, 2.5, 5, 7.5 and 10 s.
      const shares = new Map([
        [0, 1],
        [150, 0.625],
        [300, 0.25],
        [450, 0.625],
        [600, 1],
      ]);
      for (let n = 0; n <= 600; n++) {
        if (n > 0) e.step();
        e.readState(s);
        const [t1 = NaN, t2 = NaN, , b1 = NaN, b2 = NaN] = s;
        const share = shares.get(n);
        if (share !== undefined) {
          expect(b1).toBeCloseTo(share * a1 * D, 12);
          expect(b2).toBeCloseTo(share * a2 * D, 12);
        }
        // The two component equations at the angles of this moment.
        expect(t2 * Math.sin(b2) - t1 * Math.sin(b1)).toBeCloseTo(0, 9);
        expect(t1 * Math.cos(b1) + t2 * Math.cos(b2)).toBeCloseTo(P, 9);
        // Largest at the learner's angles, so the frame and the scale of the arrows hold.
        expect(Math.max(t1 - T1, t2 - T2)).toBeLessThan(1e-9);
        const at = hangingLayout(hanging(p), hangingNow(s, hanging(p)));
        const own = hangingLayout(hanging(p));
        expect(at.depth).toBe(own.depth);
        expect(at.left).toBeGreaterThanOrEqual(own.left);
        expect(at.right).toBeLessThanOrEqual(own.right);
        expect(k * t1).toBeLessThan(Math.hypot(at.depth, at.left));
        expect(k * t2).toBeLessThan(Math.hypot(at.depth, at.right));
        expect(e.finished()).toBe(n === 600);
      }
      expect(e.time()).toBe(CLOSE_SECONDS);
      expect(Array.from(s)).toEqual(start);
    }
  });

  it('draws and lists the hooks of the moment, and the learner’s own while there is no state', () => {
    const e = new TensionEngine();
    e.reset(base);
    const s = new Float64Array(e.stateSize);
    e.writeState(s, CLOSE_SECONDS / 2);
    e.readState(s);
    const right = stringTension.bodies.find((b) => b.id === 'hook-right');
    expect(right?.position(s, base).x).toBeCloseTo(
      hangingLayout(hanging(base)).depth * Math.tan(15 * D),
      12,
    );
    const angle = right?.properties?.(s, base).find((q) => q.symbol === '\\alpha_2');
    expect(angle?.value).toBeCloseTo(15 * D, 12);
    for (const none of [new Float64Array(5), new Float64Array(3), new Float64Array(0)])
      expect(right?.position(none, base).x).toBe(hangingLayout(hanging(base)).right);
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
