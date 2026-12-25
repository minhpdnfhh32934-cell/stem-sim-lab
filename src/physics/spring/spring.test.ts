import { describe, expect, it } from 'vitest';
import { dopri5 } from '@/core/ode/dopri5';
import { EngineRunner } from '@/core/sim/runner';
import { SP, SpringEngine, springInput, staticExtension } from './engine';
import { amplitudePhase, omega0, period, propagate, regime, type Oscillator } from './model';
import { DRAG_OMEGA } from '../common/drag';
import { drawn } from '../field/testing';
import { CHECK_TOL, checkMisses, sliderSweep } from '../testing';
import {
  bounds,
  hangingForceScale,
  hookeSpring,
  numericPeriod,
  periodUncheckable,
  phaseCircle,
  shortestLength,
  springPendulum,
} from './scenes';

function reference(o: Oscillator, x0: number, v0: number, t: number): number {
  const r = dopri5(
    (_t, y, d) => {
      d[0] = y[1] ?? 0;
      d[1] = (-o.k * (y[0] ?? 0) - o.b * (y[1] ?? 0)) / o.m;
    },
    [x0, v0],
    0,
    t,
    { rtol: 1e-12, atol: 1e-14 },
  );
  return r.y[0] ?? 0;
}

describe('spring cross-checks (#112)', () => {
  // Near critical damping the second zero crossing is ~e⁻³⁵ smaller than the first: below the
  // check's old absolute tolerance, so DOPRI5 reported 1,841 s / 2,892 s for 2,227 s / 4,514 s.
  it.each([
    ['springPendulum: near critical damping', springPendulum, { b: 9.9 }],
    ['hookeSpring: near critical damping', hookeSpring, { vertical: 0, x0: -0.26, b: 6.3 }],
    ['springPendulum: b 9,9986', springPendulum, { b: 9.9986 }],
    // Starts at equilibrium: the start is not a crossing; the crossings are T/2 and T.
    ['springPendulum: starts at equilibrium', springPendulum, { x0: 0, v0: 1, b: 9.9 }],
  ] as const)('%s', (_name, scene, p) => {
    const params = { ...scene.defaults, ...p };
    expect(scene.solve(params, 'vi').answers.some((a) => a.check !== undefined)).toBe(true);
    expect(checkMisses(scene, params)).toEqual([]);
  });

  it.each([
    ['springPendulum', springPendulum],
    ['hookeSpring', hookeSpring],
  ] as const)('%s: every check agrees over a slider sweep', (_name, scene) => {
    const sets = sliderSweep(scene, 400, 112);
    const misses = sets
      .map((p) => ({ p, miss: checkMisses(scene, p) }))
      .filter((r) => r.miss.length > 0);
    expect(misses).toEqual([]);
    // The sweep really checks: most sets carry a check (a check that went missing would pass).
    const checked = sets.filter((p) =>
      scene.solve(p, 'vi').answers.some((a) => a.check !== undefined),
    ).length;
    expect(checked).toBeGreaterThan(sets.length / 4);
  });

  it.each([
    // γ = 9,7039 s⁻¹, ω₀ = 9,7044 rad/s: T_d ≈ 64,8 s, x shrinks by ~1e-273 over one period.
    ['k 97, m 1,03, b 19,99', { k: 97, m: 1.03, b: 19.99 }],
    // γ = 1,732 s⁻¹, ω₀ = 1,73205 rad/s: T_d ≈ 474 s, x shrinks by ~1e-356 (below double precision).
    ['k 15, m 5, b 17,32', { k: 15, m: 5, b: 17.32 }],
  ] as const)(
    'a hair from critical damping on the slider grid (%s): checked, and it agrees',
    (_n, p) => {
      const params = { ...springPendulum.defaults, ...p };
      const period = springPendulum.solve(params, 'vi').answers.find((a) => a.id === 'period');
      expect(period?.check).toBeDefined();
      expect(checkMisses(springPendulum, params)).toEqual([]);
    },
  );

  it('within 1e-7 of critical damping (typed, off the slider grid): no check, and the card says why', () => {
    // m 0,25, k 100: critical b = 10. 1 − γ/ω₀ = 5e-8 below the margin, 2e-7 above it.
    const near = { ...springPendulum.defaults, b: 10 * (1 - 5e-8) };
    expect(periodUncheckable(springInput(near))).toBe(true);
    expect(numericPeriod(springInput(near))).toBeNull();
    const period = springPendulum.solve(near, 'vi').answers.find((a) => a.id === 'period');
    expect(period).toBeDefined();
    expect(period?.check).toBeUndefined();
    expect(springPendulum.scienceCard(near).confidenceNote?.vi).toContain('không kiểm chứng');
    const above = { ...springPendulum.defaults, b: 10 * (1 - 2e-7) };
    expect(periodUncheckable(springInput(above))).toBe(false);
    expect(checkMisses(springPendulum, above)).toEqual([]);
    expect(springPendulum.scienceCard(above).confidenceNote?.vi).toContain(
      'chu kì kiểm chứng bằng Dormand–Prince',
    );
  });

  it('the check stays quick on the UI thread near critical damping (under 50 ms)', () => {
    for (const b of [9.99, 9.999, 9.9999]) {
      const t0 = performance.now();
      springPendulum.solve({ ...springPendulum.defaults, b }, 'vi');
      expect(performance.now() - t0, `b ${String(b)}`).toBeLessThan(50);
    }
  });
});

describe('oscillator exact propagator', () => {
  it.each([
    ['undamped', { m: 0.25, k: 100, b: 0 }],
    ['underdamped', { m: 0.25, k: 100, b: 1 }],
    ['critical', { m: 0.25, k: 100, b: 2 * Math.sqrt(100 * 0.25) }],
    ['overdamped', { m: 0.25, k: 100, b: 30 }],
  ] as const)('%s case matches high-accuracy integration', (_name, o) => {
    let x = 0.05;
    let v = 0.3;
    for (let i = 0; i < 480; i++) [x, v] = propagate(o, x, v, 1 / 240);
    expect(x).toBeCloseTo(reference(o, 0.05, 0.3, 2), 9);
  });

  it('classifies damping regimes', () => {
    expect(regime({ m: 1, k: 4, b: 0 })).toBe('none');
    expect(regime({ m: 1, k: 4, b: 4 })).toBe('critical');
    expect(regime({ m: 1, k: 4, b: 1 })).toBe('under');
    expect(regime({ m: 1, k: 4, b: 10 })).toBe('over');
  });

  it('T = 2π√(m/k) and A = √(x0² + (v0/ω)²)', () => {
    const o = { m: 0.4, k: 40, b: 0 };
    expect(period(o)).toBeCloseTo(2 * Math.PI * 0.1, 12);
    expect(amplitudePhase(o, 0.03, 0.4).A).toBeCloseTo(0.05, 12);
  });
});

describe('spring engine and scenes', () => {
  it('vertical spring: static extension mg/k and energy conservation', () => {
    const q = springInput({ vertical: 1, m: 0.2, k: 50, g: 9.81 });
    expect(staticExtension(q)).toBeCloseTo((0.2 * 9.81) / 50, 12);
    const e = new SpringEngine();
    e.reset({ vertical: 1, m: 0.2, k: 50, g: 9.81, x0: 0.02, v0: 0, b: 0, tEnd: 5 });
    const run = new EngineRunner(e, 1000);
    let f;
    for (let i = 0; i < 300; i++) f = run.frame(1 / 60, 1);
    if (!f || 'code' in f) throw new Error('frame');
    expect(f.stats.maxRelDrift).toBeLessThan(1e-12);
    const st = new Float64Array(5);
    e.readState(st);
    expect(st[SP.x]).toBeCloseTo(0.02 * Math.cos(Math.sqrt(50 / 0.2) * e.time()), 10);
  });

  it('numeric period agrees with 2π√(m/k)', () => {
    const q = springInput({ m: 0.25, k: 100, x0: 0.05, v0: 0, b: 0 });
    expect(numericPeriod(q)).toBeCloseTo(period(q), 9);
  });

  it('scene solutions agree with their checks', () => {
    for (const sc of [hookeSpring, springPendulum]) {
      const sol = sc.solve(sc.defaults, 'vi');
      expect(sol.answers.length).toBeGreaterThan(2);
      for (const a of sol.answers)
        if (a.check !== undefined) expect(a.check).toBeCloseTo(a.value, 8);
    }
  });
});

describe('holding the mass', () => {
  const held = (p: Record<string, number>, x: number, seconds: number) => {
    const e = new SpringEngine();
    e.reset({ ...springPendulum.defaults, ...p });
    e.input({ kind: 'dragStart', body: 0, x: 0.05, y: 0 });
    e.input({ kind: 'dragMove', body: 0, x, y: 0 });
    for (let i = 0; i < seconds * 240; i++) e.step();
    const s = new Float64Array(5);
    e.readState(s);
    return s;
  };

  it('a light, strongly damped mass rests where hand and spring balance, never blows up', () => {
    const W2 = DRAG_OMEGA * DRAG_OMEGA;
    for (const p of [
      { m: 0.01, k: 100, b: 20 },
      { m: 0.01, k: 100, b: 10 },
      { m: 0.01, k: 1000, b: 3 },
      { m: 0.02, k: 100, b: 20 },
      { m: 0.25, k: 100, b: 0 },
    ]) {
      const s = held(p, 0.1, 20);
      expect(s[SP.x], JSON.stringify(p)).toBeCloseTo((W2 * p.m * 0.1) / (p.k + W2 * p.m), 6);
      expect(s[SP.v], JSON.stringify(p)).toBeCloseTo(0, 6);
    }
  });
});

describe('a spring pressed past its coils', () => {
  it('the card is approximate and the solution says so; the defaults stay exact', () => {
    for (const [scene, p] of [
      [springPendulum, { m: 1, k: 100, v0: 5 }],
      [hookeSpring, { x0: -0.3 }],
      // Strong damping, still past the wall on the first swing.
      [springPendulum, { m: 5, k: 10, v0: -5, b: 5 }],
    ] as const) {
      const params = { ...scene.defaults, ...p };
      const card = scene.scienceCard(params);
      expect(card.confidence).toBe('approx');
      expect(card.confidenceNote?.vi).toContain('nén sát vòng');
      expect(card.confidenceNote?.en).toContain('coils');
      expect(
        scene
          .solve(params, 'vi')
          .notes?.map((n) => n.vi)
          .join(),
      ).toContain('nén sát vòng');
    }
    for (const scene of [springPendulum, hookeSpring]) {
      expect(scene.scienceCard(scene.defaults).confidence).toBe('exact');
      expect(scene.scienceCard(scene.defaults).confidenceNote?.vi).not.toContain('nén sát vòng');
      expect(scene.solve(scene.defaults, 'vi').notes ?? []).toEqual([]);
    }
  });

  it('the note names the natural length it rests on: a problem may not give it', () => {
    for (const [scene, p, cm] of [
      // "vật nặng 1 kg, lò xo 100 N/m, truyền vận tốc 4 m/s": l₀ is SimLab's own 30 cm.
      [springPendulum, { m: 1, k: 100, x0: 0, v0: 4 }, 30],
      [hookeSpring, { x0: -0.3 }, 20],
    ] as const) {
      const params = { ...scene.defaults, ...p };
      const said = [
        scene.scienceCard(params).confidenceNote,
        ...(scene.solve(params, 'vi').notes ?? []),
      ];
      expect(said).toHaveLength(2);
      for (const n of said) {
        expect(n?.vi).toContain(`chiều dài tự nhiên l₀ = ${String(cm)} cm`);
        expect(n?.en).toContain(`natural length l₀ = ${String(cm)} cm`);
      }
    }
  });

  it('the shortest length is that of the engine', () => {
    for (const p of [
      { vertical: 0, m: 1, k: 100, v0: 5, b: 0 },
      { vertical: 1, m: 1, k: 100, v0: 5, b: 0 },
      { vertical: 1, m: 0.5, k: 60, x0: -0.2, b: 1 },
      { vertical: 0, m: 5, k: 1, x0: 0.3, v0: 5, b: 4 },
      { vertical: 0, m: 0.25, k: 100, x0: 0.1, v0: 0, b: 20 },
    ]) {
      const params = { ...springPendulum.defaults, ...p };
      const q = springInput(params);
      const e = new SpringEngine();
      e.reset(params);
      const s = new Float64Array(5);
      let least = Infinity;
      for (let i = 0; i < 240 * 40; i++) {
        e.readState(s);
        least = Math.min(least, q.l0 + (s[SP.ext] ?? 0));
        e.step();
      }
      expect(Math.abs(shortestLength(q) - least), JSON.stringify(p)).toBeLessThan(1e-3);
    }
  });
});

describe('the picture of the spring', () => {
  const state = (o: { x?: number; v?: number; F?: number }) => {
    const s = new Float64Array(8);
    s[SP.x] = o.x ?? 0;
    s[SP.v] = o.v ?? 0;
    s[SP.F] = o.F ?? 0;
    return s;
  };

  it('the line of the unstretched spring is Δl₀ = mg/k above VTCB, with its name between them', () => {
    for (const scene of [hookeSpring, springPendulum]) {
      const p = { ...scene.defaults, vertical: 1 };
      const { marks, texts, cam } = drawn(scene, p, state({ F: 0.2 * 9.81 }));
      // The dotted line is the one whose left end the name stands at.
      const name = texts.find((t) => t.text === 'lò xo không biến dạng');
      const line = marks.find(
        (m) => m.op === 'stroke' && m.y0 === m.y1 && m.x0 === (name?.x1 ?? 0) + 4,
      );
      const rest = cam.toScreen(0, 0).sy;
      expect((rest - (line?.y0 ?? 0)) / cam.scale).toBeCloseTo(staticExtension(springInput(p)), 9);
      const gap = texts.find((t) => t.text === 'Δl₀');
      expect(((gap?.y0 ?? 0) + (gap?.y1 ?? 0)) / 2).toBeCloseTo((rest + (line?.y0 ?? 0)) / 2, 6);
    }
  });

  it('hanging, both forces leave the block beside its axis, and F_đh is named clear of the coil', () => {
    for (const scene of [hookeSpring, springPendulum]) {
      const p = { ...scene.defaults, vertical: 1 };
      const q = springInput(p);
      const { A, bs } = bounds(q);
      const k = hangingForceScale(q);
      expect(q.m * q.g * k).toBeGreaterThan(0.8 * bs);
      expect(q.k * (staticExtension(q) + A) * k).toBeLessThan(0.61 * (q.l0 + staticExtension(q)));
      const { texts, cam } = drawn(scene, p, state({ x: -A, F: q.k * (staticExtension(q) + A) }));
      const F = texts.filter((t) => t.color === 'force' && t.x1 < cam.width / 2);
      // The coil is 9 px wide on each side of the axis.
      expect(F.length).toBeGreaterThan(0);
      expect(Math.max(...F.map((t) => t.x1))).toBeLessThan(cam.toScreen(0, 0).sx - 9);
    }
  });

  it('forces are green and v blue whichever way the spring lies; +A and −A are named', () => {
    for (const vertical of [0, 1]) {
      const p = { ...springPendulum.defaults, vertical };
      const { texts } = drawn(springPendulum, p, state({ x: 0.01, v: 0.6, F: 1.5 }));
      const colour = (name: string) => texts.find((t) => t.text === name)?.color;
      expect(colour('F')).toBe('force');
      expect(colour('v')).toBe('velocity');
      expect(colour('+A')).toBe('muted');
      expect(colour('−A')).toBe('muted');
      if (vertical) expect(colour('P')).toBe('force');
    }
  });

  it('both lessons open slowly enough to follow the arrows', () => {
    for (const scene of [hookeSpring, springPendulum]) {
      const speed = scene.suggestedSpeed?.(scene.defaults) ?? 1;
      // On screen a swing takes 1.5 s; the nearest step of the time bar is ×0,25.
      expect(speed).toBeGreaterThan(0.16);
      expect(speed).toBeLessThan(0.35);
      expect(scene.suggestedSpeed?.({ ...scene.defaults, m: 5, k: 1 })).toBe(1);
    }
  });
});

describe('damped spring: period only where there is an oscillation', () => {
  const base = { vertical: 0, m: 0.25, k: 100, x0: 0.05, v0: 0, l0: 0.3, g: 9.81 };
  const answer = (b: number, id: string) =>
    springPendulum.solve({ ...base, b }, 'en').answers.find((a) => a.id === id);

  it('underdamped (b = 8): reports the pseudo-period 2π/ω_d, cross-checked numerically', () => {
    // ω0 = 20, γ = 16 → ω_d = 12 rad/s, T_d = 2π/12 ≈ 0.5236 s (not 2π/20 ≈ 0.3142 s).
    const T = answer(8, 'period');
    expect(T?.value).toBeCloseTo((2 * Math.PI) / 12, 12);
    expect(T?.check).toBeDefined();
    expect(T?.check ?? 0).toBeCloseTo((2 * Math.PI) / 12, 8);
    expect(answer(8, 'frequency')?.value).toBeCloseTo(12 / (2 * Math.PI), 12);
    expect(numericPeriod(springInput({ ...base, b: 8 }))).toBeCloseTo((2 * Math.PI) / 12, 8);
  });

  it('overdamped (b = 15) and critical: no period or frequency, ω0 stays as the natural value', () => {
    for (const b of [15, 10]) {
      expect(answer(b, 'period')).toBeUndefined();
      expect(answer(b, 'frequency')).toBeUndefined();
      expect(answer(b, 'omega')?.value).toBeCloseTo(20, 12);
    }
  });

  it('undamped: period 2π/ω0 as before', () => {
    expect(answer(0, 'period')?.value).toBeCloseTo((2 * Math.PI) / 20, 12);
  });

  it('the Hooke default (light damping) reports the damped period', () => {
    const q = springInput(hookeSpring.defaults);
    const w0 = Math.sqrt(q.k / q.m);
    const gamma = q.b / (2 * q.m);
    const T = hookeSpring.solve(hookeSpring.defaults, 'en').answers.find((a) => a.id === 'period');
    expect(T?.value).toBeCloseTo((2 * Math.PI) / Math.sqrt(w0 * w0 - gamma * gamma), 12);
  });
});

describe('phase space and phase circle (#54 item 3)', () => {
  const p = { m: 0.25, k: 100, x0: 0.05, v0: 0.3, b: 0, tEnd: 5 };

  it('an undamped oscillator traces the ellipse x²/A² + v²/(ωA)² = 1', () => {
    const e = new SpringEngine();
    e.reset(p);
    const run = new EngineRunner(e, 1000);
    const q = springInput(p);
    const w = omega0(q);
    const { A } = amplitudePhase(q, q.x0, q.v0);
    const st = new Float64Array(5);
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      run.frame(1 / 60, 1);
      e.readState(st);
      const x = st[SP.x] ?? 0;
      const v = st[SP.v] ?? 0;
      worst = Math.max(worst, Math.abs((x * x) / (A * A) + (v * v) / (w * A) ** 2 - 1));
    }
    expect(worst).toBeLessThan(CHECK_TOL);
  });

  it('the phase circle: the tip (x, −v/ω) stays on the radius-A circle; hidden with damping', () => {
    const g = springPendulum.graphs.find((d) => d.id === 'phasor');
    const tip = g?.series[0];
    if (!g?.x || !tip) throw new Error('no phase circle');
    const q = springInput(p);
    const { A } = amplitudePhase(q, q.x0, q.v0);
    for (const [x, y] of phaseCircle(p)) expect(Math.hypot(x, y)).toBeCloseTo(A, 12);
    const e = new SpringEngine();
    e.reset(p);
    const run = new EngineRunner(e, 1000);
    const st = new Float64Array(5);
    for (let i = 0; i < 50; i++) {
      run.frame(1 / 60, 1);
      e.readState(st);
      expect(Math.hypot(g.x.value(st, p), tip.value(st, p))).toBeCloseTo(A, 9);
    }
    expect(tip.when?.(p)).toBe(true);
    expect(tip.when?.({ ...p, b: 0.05 })).toBe(false);
    expect(hookeSpring.graphs.some((d) => d.id === 'phase')).toBe(true);
  });
});
