import { describe, expect, it } from 'vitest';
import { pickTex } from '@/core/data/dataset';
import { pendulumPeriodExact } from '@/core/math/special';
import { PE, PendulumEngine, pendulumInput } from './engine';
import { drawn } from '../field/testing';
import type { Params } from '../types';
import {
  arrowScales,
  maxAngle,
  numericPeriodPendulum,
  separatrix,
  simplePendulum,
  wrapAngle,
} from './scenes';

describe('simple pendulum', () => {
  it('RK4 engine: period from zero crossings matches the elliptic formula', () => {
    const p = { L: 1, theta0: Math.PI / 3, omega0: 0, m: 0.5, c: 0, g: 9.81, tEnd: 10 };
    const e = new PendulumEngine();
    e.reset(p);
    const s = new Float64Array(6);
    let prev = p.theta0;
    const crossings: number[] = [];
    for (let i = 0; i < 2400; i++) {
      e.step();
      e.readState(s);
      const th = s[PE.th]!;
      if (prev > 0 && th <= 0) {
        // Linear interpolation inside the step is enough at this step size.
        const frac = prev / (prev - th);
        crossings.push(e.time() - e.dt + frac * e.dt);
      }
      prev = th;
    }
    const T = pendulumPeriodExact(1, 9.81, Math.PI / 3);
    expect(crossings[1]! - crossings[0]!).toBeCloseTo(T, 5);
  });

  it('energy is conserved to ~1e-12 (RK4 with substeps)', () => {
    const e = new PendulumEngine();
    e.reset({ L: 2, theta0: 1.2, omega0: 0, m: 1, c: 0, g: 9.81 });
    const E0 = e.diagnostics().invariants!.energy;
    for (let i = 0; i < 2400; i++) e.step();
    expect(Math.abs(e.diagnostics().invariants!.energy / E0 - 1)).toBeLessThan(1e-10);
  });

  it('numeric period (Dormand–Prince) equals the exact formula', () => {
    const q = pendulumInput({ L: 1.5, theta0: 1, g: 9.81 });
    expect(numericPeriodPendulum(q)).toBeCloseTo(pendulumPeriodExact(1.5, 9.81, 1), 9);
  });

  it('detects looping over the top', () => {
    expect(maxAngle(pendulumInput({ L: 1, theta0: 0, omega0: 10, g: 9.81 }))).toBeNull();
    expect(maxAngle(pendulumInput({ L: 1, theta0: 0.3, omega0: 0, g: 9.81 }))).toBeCloseTo(0.3, 12);
  });

  it('scene solution: 60° amplitude is ~7.3 % slower than the small-angle period', () => {
    const sol = simplePendulum.solve(simplePendulum.defaults, 'vi');
    const T = sol.answers.find((a) => a.id === 'period')!;
    const T0 = sol.answers.find((a) => a.id === 'period_small')!;
    expect(T.value / T0.value - 1).toBeCloseTo(0.0732, 3);
    expect(T.check).toBeCloseTo(T.value, 8);
    expect(sol.notes?.length).toBe(1);
  });

  it('the note on the small-angle formula starts above 10°, not at 10° (acos rounding)', () => {
    const notes = (deg: number) =>
      simplePendulum.solve({ ...simplePendulum.defaults, theta0: (deg * Math.PI) / 180 }, 'vi')
        .notes;
    for (const deg of [10, -10]) expect(notes(deg)).toEqual([]);
    expect(notes(10.1)).toHaveLength(1);
  });

  it('with damping: only T₀, and a note, since the energy formulas no longer hold', () => {
    const ids = (p: Record<string, number>) =>
      simplePendulum.solve({ ...simplePendulum.defaults, ...p }, 'vi').answers.map((a) => a.id);
    const conserved = ['amplitude', 'period', 'v_max', 'tension_max'];
    expect(ids({})).toEqual(['period_small', ...conserved]);
    // What the undamped formula would say is not what the damped bob does.
    const e = new PendulumEngine();
    e.reset({ ...simplePendulum.defaults, c: 0.5 });
    const s = new Float64Array(6);
    let vMax = 0;
    for (let i = 0; i < 2400; i++) {
      e.step();
      e.readState(s);
      vMax = Math.max(vMax, Math.abs(s[PE.om] ?? 0));
    }
    expect(vMax).toBeLessThan(0.9 * Math.sqrt(2 * 9.81 * 0.5));
    const swings = simplePendulum.solve({ ...simplePendulum.defaults, c: 0.5 }, 'vi');
    expect(swings.answers.map((a) => a.id)).toEqual(['period_small']);
    expect(swings.answers[0]?.label.vi).toContain('không có lực cản');
    expect(swings.notes?.map((n) => n.vi).join()).toContain('Có lực cản');
    expect(swings.notes?.map((n) => n.vi).join()).not.toContain('không dao động');
    // c ≥ 2√(g/l): back to the vertical without swinging.
    const creeps = simplePendulum.solve({ ...simplePendulum.defaults, L: 10, c: 2 }, 'vi');
    expect(creeps.notes?.map((n) => n.vi).join()).toContain('không dao động');
    const elliptic = (c: number) =>
      simplePendulum
        .scienceCard({ ...simplePendulum.defaults, c })
        .equations.some((q) => typeof q.tex === 'string' && q.tex.includes('K('));
    expect(elliptic(0)).toBe(true);
    expect(elliptic(0.5)).toBe(false);
  });
});

describe('dragging the bob', () => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const at = (a: number) => ({ x: Math.sin(a), y: -Math.cos(a) });

  it('over the top it follows the hand, not the long way round', () => {
    const e = new PendulumEngine();
    e.reset(simplePendulum.defaults);
    const s = new Float64Array(6);
    e.input({ kind: 'dragStart', body: 0, ...at(rad(60)) });
    let fastest = 0;
    for (let i = 0; i <= 960; i++) {
      e.input({ kind: 'dragMove', body: 0, ...at(rad(60 + (140 * Math.min(i, 720)) / 720)) });
      e.step();
      e.readState(s);
      fastest = Math.max(fastest, Math.abs(s[PE.om] ?? 0));
    }
    expect(fastest).toBeLessThan(5);
    expect(((s[PE.th] ?? 0) * 180) / Math.PI).toBeCloseTo(200, 0);
  });

  it('after several loops it is held where it is taken', () => {
    const e = new PendulumEngine();
    e.reset({ ...simplePendulum.defaults, omega0: 8 });
    for (let i = 0; i < 1200; i++) e.step();
    const s = new Float64Array(6);
    e.readState(s);
    const taken = s[PE.th] ?? 0;
    expect(taken).toBeGreaterThan(4 * Math.PI);
    e.input({ kind: 'dragStart', body: 0, ...at(taken) });
    for (let i = 0; i < 480; i++) e.step();
    e.readState(s);
    expect(Math.abs((s[PE.th] ?? 0) - taken)).toBeLessThan(0.1);
  });
});

describe('the picture of the pendulum', () => {
  const at = (th: number, om = 0) => {
    const q = pendulumInput(simplePendulum.defaults);
    const s = new Float64Array(6);
    s[PE.th] = s[PE.thS] = th;
    s[PE.om] = om;
    s[PE.T] = q.m * (q.g * Math.cos(th) + q.L * om * om);
    return s;
  };

  it('P and T come out of the bob from the first moment, and T never passes the pivot', () => {
    const q = pendulumInput(simplePendulum.defaults);
    const { kf } = arrowScales(q);
    expect(q.m * q.g * kf).toBeCloseTo(0.3 * q.L, 12);
    // At the 60° release T = mg cos 60°.
    expect(q.m * q.g * 0.5 * kf).toBeGreaterThan(2 * 0.06 * q.L);
    for (const omega0 of [0, 3, 10]) {
      const o = { ...q, omega0 };
      const Tmax = q.m * q.g * 2 + q.m * q.L * omega0 * omega0;
      expect(Tmax * arrowScales(o).kf).toBeLessThanOrEqual(0.9 * q.L * (1 + 1e-12));
    }
  });

  it('α stands across the vertical from the bob, and nothing is named beside the bob but forces', () => {
    for (const th of [0.9, -0.9]) {
      const { marks, texts, cam } = drawn(simplePendulum, simplePendulum.defaults, at(th));
      const alpha = texts.find((t) => t.text.startsWith('α = '));
      const x0 = cam.toScreen(0, 0).sx;
      if (th > 0) expect(alpha?.x1).toBeLessThan(x0);
      else expect(alpha?.x0).toBeGreaterThan(x0);
      // On a plate drawn over the small-angle string, which swings through this place.
      const under = marks.slice(
        0,
        marks.findIndex((m) => m === alpha),
      );
      const plate = under.findLast((m) => m.op === 'fill' && m.color === 'stage');
      expect(plate?.x0).toBeLessThan(alpha?.x0 ?? 0);
      expect(plate?.x1).toBeGreaterThan(alpha?.x1 ?? 0);
      expect(plate?.y0).toBeLessThanOrEqual(alpha?.y0 ?? 0);
      expect(under.findLast((m) => m.op === 'stroke' && m.color === 'faint')).toBeDefined();
      const ring = texts.find((t) => t.text.includes('góc nhỏ'));
      expect(ring?.y1).toBeLessThan(20);
      expect(ring?.x0).toBeCloseTo(60, 6);
    }
  });
});

describe('the picture of a loop and of a slack string', () => {
  it('a looping bob stays inside the picture', () => {
    const p = { ...simplePendulum.defaults, omega0: 8 };
    expect(simplePendulum.validate?.(p)).toEqual([]);
    const box = simplePendulum.view(p);
    const e = new PendulumEngine();
    e.reset(p);
    const s = new Float64Array(6);
    let top = -Infinity;
    for (let i = 0; i < 1200; i++) {
      e.step();
      e.readState(s);
      const b = simplePendulum.bodies[0]?.position(s, p) ?? { x: NaN, y: NaN };
      top = Math.max(top, b.y);
      expect(b.x >= box.xMin && b.x <= box.xMax && b.y >= box.yMin && b.y <= box.yMax).toBe(true);
    }
    expect(top).toBeCloseTo(1, 2);
    // A swing keeps its closer picture.
    expect(simplePendulum.view(simplePendulum.defaults).yMax).toBeCloseTo(0.35, 12);
  });

  const deg = Math.PI / 180;
  const slack = (p: Params, th: number, om = 0, locale: 'vi' | 'en' = 'vi') => {
    const s = new Float64Array(6);
    s[PE.th] = th;
    s[PE.om] = om;
    return drawn(simplePendulum, p, s, { locale }).texts.filter((t) =>
      /bị chùng|go slack/.test(t.text),
    );
  };

  it('dragged above 90°, the picture says that a real string would go slack', () => {
    const p = simplePendulum.defaults;
    expect(slack(p, 150 * deg).map((t) => t.color)).toEqual(['warning']);
    expect(slack(p, 150 * deg, 0, 'en')).toHaveLength(1);
    expect(slack(p, 60 * deg)).toEqual([]);
    // A throw that carries it past the 90° level: said there, not while the string is still taut.
    expect(slack(p, 60 * deg, 4)).toEqual([]);
    expect(slack(p, 100 * deg, 1)).toHaveLength(1);
  });

  it.each([
    ['damped, thrown through the bottom', { c: 0.5, theta0: 0, omega0: 4.5 }, null, false],
    ['a long string, strongly damped', { L: 10, c: 2, theta0: 0, omega0: 3 }, null, false],
    ['held and moved quickly from 60° to −60°', {}, [60, -60, 0.4], false],
    ['released at 120°', { theta0: 120 * deg }, null, true],
  ] as const)(
    'the line stands only on states whose computed tension is below 0: %s',
    (_n, change, hand, ever) => {
      const p: Params = { ...simplePendulum.defaults, ...change };
      const { L, g } = pendulumInput(p);
      const e = new PendulumEngine();
      e.reset(p);
      const at = (d: number) => ({ x: Math.sin(d * deg), y: -Math.cos(d * deg) });
      if (hand) e.input({ kind: 'dragStart', body: 0, ...at(hand[0]) });
      const a = new Float64Array(6);
      const b = new Float64Array(6);
      e.readState(a);
      let shown = 0;
      for (let i = 1; i <= 360; i++) {
        if (hand) {
          const f = Math.min(1, (i * e.dt) / hand[2]);
          e.input({ kind: 'dragMove', body: 0, ...at(hand[0] + f * (hand[1] - hand[0])) });
        }
        e.step();
        e.readState(b);
        for (const s of [a.map((v, k) => (v + (b[k] ?? 0)) / 2), b]) {
          const th = s[PE.th] ?? 0;
          const om = s[PE.om] ?? 0;
          const line = slack(p, th, om).length;
          shown += line;
          if (line > 0) expect(Math.cos(th) + (L * om * om) / g).toBeLessThan(0);
        }
        a.set(b);
      }
      expect(shown > 0).toBe(ever);
    },
  );

  it('a start at exactly 90°, or just fast enough to loop, never shows that line', () => {
    for (const o of [
      { theta0: Math.PI / 2, omega0: 0 },
      { theta0: 0, omega0: Math.sqrt(5 * (9.81 / 0.1)) * (1 + 1e-9) },
    ]) {
      const p = { ...simplePendulum.defaults, L: 0.1, ...o };
      expect(simplePendulum.validate?.(p)).toEqual([]);
      const e = new PendulumEngine();
      e.reset(p);
      const a = new Float64Array(6);
      const b = new Float64Array(6);
      e.readState(a);
      for (let i = 0; i < 480; i++) {
        e.step();
        e.readState(b);
        // The screen shows states halfway between two steps too.
        const { texts } = drawn(
          simplePendulum,
          p,
          a.map((v, k) => (v + (b[k] ?? 0)) / 2),
        );
        expect(texts.some((t) => t.text.includes('bị chùng'))).toBe(false);
        a.set(b);
      }
    }
  });
});

describe('simple pendulum — the string must stay taut', () => {
  const base = { L: 1, theta0: Math.PI / 3, omega0: 0, m: 0.5, c: 0, showSmall: 1, g: 9.81 };
  const deg = (d: number) => (d * Math.PI) / 180;
  const errs = (p: Record<string, number>) => simplePendulum.validate?.(p) ?? [];

  it('rejects an amplitude above 90°, where the tension would turn negative', () => {
    const p = { ...base, theta0: deg(120) };
    // T at release = m (g cos α + l ω²) < 0: a real string would go slack at once.
    const e = new PendulumEngine();
    e.reset(p);
    const s = new Float64Array(8);
    e.readState(s);
    expect(s[PE.T]).toBeLessThan(0);
    expect(errs(p).length).toBeGreaterThan(0);
  });

  it('rejects a push that swings it beyond 90° without looping', () => {
    const p = { ...base, theta0: 0, omega0: 6 }; // amplitude ≈ 146.6°
    expect(maxAngle(pendulumInput(p))).toBeGreaterThan(Math.PI / 2);
    expect(errs(p).length).toBeGreaterThan(0);
  });

  it('rejects a loop that is too slow at the top (v² < g l there)', () => {
    // ω0 = 6.5 rad/s from the bottom: loops (v_top² = 42.25 − 39.24 > 0) but v_top² < g l.
    expect(errs({ ...base, theta0: 0, omega0: 6.5 }).length).toBeGreaterThan(0);
  });

  it('accepts a fast loop, amplitudes up to 90°, and the defaults', () => {
    expect(errs({ ...base, theta0: 0, omega0: 8 })).toEqual([]); // v_top² = 64 − 39.24 > g l
    expect(errs({ ...base, theta0: deg(90) })).toEqual([]);
    expect(errs({ ...base, theta0: deg(-89) })).toEqual([]);
    expect(errs(simplePendulum.defaults)).toEqual([]);
  });

  it('with damping, a start above the 90° level that slows through the slack zone is rejected', () => {
    expect(errs({ ...base, c: 0.1, theta0: 0, omega0: 8 }).length).toBeGreaterThan(0);
    expect(errs({ ...base, c: 0.1, theta0: deg(80) })).toEqual([]);
  });

  it('with damping, rejected exactly when the engine reaches a tension below 0', () => {
    const seen = new Set<boolean>();
    for (const L of [0.5, 2, 10])
      for (const c of [0.2, 0.5, 2])
        for (const omega0 of [3, 6, 10]) {
          const p = { ...base, L, c, theta0: 0, omega0 };
          const e = new PendulumEngine();
          e.reset(p);
          const s = new Float64Array(6);
          let least = Infinity;
          for (let i = 0; i < 240 * 30; i++) {
            e.step();
            e.readState(s);
            least = Math.min(least, s[PE.T] ?? 0);
          }
          expect(errs(p).length > 0, JSON.stringify({ L, c, omega0, least })).toBe(least < 0);
          if (maxAngle(pendulumInput(p)) === null) seen.add(least < 0);
        }
    // Both kinds among those with the energy to go over the top without damping.
    expect(seen.size).toBe(2);
    // Hardly damped: it takes minutes to sink, and still answers at once.
    expect(errs({ ...base, L: 10, c: 0.01, theta0: 0, omega0: 10, g: 1 })).toHaveLength(1);
    expect(errs({ ...base, c: 1e-9, theta0: 0, omega0: 10 })).toHaveLength(1);
  });

  it('a damped start with the energy to go over the top: the solution does not say that it does', () => {
    // 3 rad/s on a 10 m string: without damping it would loop, with c = 2 1/s it turns below 90°.
    const p = { ...base, L: 10, c: 2, theta0: 0, omega0: 3 };
    expect(maxAngle(pendulumInput(p))).toBeNull();
    const { steps, notes } = simplePendulum.solve(p, 'vi');
    expect(steps.map((s) => s.text.vi).join()).not.toContain('quay tròn');
    expect(notes?.map((n) => n.vi).join()).toContain('Có lực cản');
  });
});

describe('phase space: the separatrix E = 2mgL (#54 item 3)', () => {
  const q = pendulumInput({ L: 1, g: 9.81, m: 0.5, c: 0 });

  it('every point of the separatrix has exactly E = 2mgL', () => {
    for (const sign of [1, -1] as const) {
      for (const [a, w] of separatrix(q, sign)) {
        const E = 0.5 * q.m * (q.L * w) ** 2 + q.m * q.g * q.L * (1 - Math.cos(a));
        expect(E).toBeCloseTo(2 * q.m * q.g * q.L, 10);
      }
    }
  });

  it('just inside it the pendulum swings, just outside it goes round', () => {
    const top = 2 * Math.sqrt(q.g / q.L);
    expect(maxAngle({ ...q, theta0: 0, omega0: 0.99 * top })).not.toBeNull();
    expect(maxAngle({ ...q, theta0: 0, omega0: 1.01 * top })).toBeNull();
  });

  it('the phase graph wraps the angle into (−π, π]', () => {
    expect(wrapAngle(Math.PI)).toBe(Math.PI);
    expect(wrapAngle(-Math.PI)).toBe(Math.PI);
    expect(wrapAngle((3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2, 12);
    expect(wrapAngle(0.3 + 4 * Math.PI)).toBeCloseTo(0.3, 12);
    const g = simplePendulum.graphs.find((d) => d.id === 'phase');
    expect(g?.x?.period).toBeCloseTo(2 * Math.PI, 12);
    expect(g?.guides?.(simplePendulum.defaults)).toHaveLength(2);
  });
});

describe('the Science Card says only what holds for these settings', () => {
  const card = (p: Params) =>
    simplePendulum.scienceCard({ ...simplePendulum.defaults, g: 9.81, ...p });
  const tex = (p: Params) => card(p).equations.map((e) => pickTex(e.tex, 'vi'));

  it('damped: the small-angle equation has the damping too, and T₀ is the undamped one', () => {
    const [full, small, period] = tex({ theta0: (5 * Math.PI) / 180, c: 1 });
    for (const e of [full, small]) expect(e).toContain('- c\\,\\dot{\\alpha}');
    expect(small).not.toContain('T_0');
    expect(period).toContain('T_0');
    expect(tex({ c: 0 }).join(' ')).not.toContain('\\dot{\\alpha}');
  });

  it('claims the period check only when the pendulum swings', () => {
    const note = (p: Params) => card(p).confidenceNote?.en ?? '';
    expect(note({ L: 1, theta0: 0.5, omega0: 0, c: 0 })).toContain('Dormand–Prince check');
    // Round and round at 8 rad/s, and hanging still: there is no period to compare.
    for (const p of [
      { L: 1, theta0: 0, omega0: 8, c: 0 },
      { L: 1, theta0: 0, omega0: 0, c: 0 },
    ])
      expect(note(p)).not.toContain('Dormand');
    expect(tex({ L: 1, theta0: 0, omega0: 8, c: 0 }).join(' ')).not.toContain('K(');
  });
});
