import { describe, expect, it, vi } from 'vitest';
import { dopri5 } from '@/core/ode/dopri5';
import { IntegrationError } from '@/core/ode/types';
import { challengesFor, optimum } from '@/learn/challenges';
import { drawn } from '../field/testing';
import { compareCheck } from '../tolerance';
import { numericAmplitude, forcedLaw } from './check';
import { ResonanceEngine, RE } from './engine';
import { amplitudeAt, forced, resonance, stateAt, steady } from './model';
import { amplitudeCurve, forcedOscillation } from './scenes';

vi.mock('./check', { spy: true });

const base = forced({}); // m 0.5 kg, k 50 N/m (ω₀ = 10 rad/s), b 0.5 kg/s (γ = 0.5 1/s), F₀ 1 N, Ω 8

describe('forced damped oscillator (#54 item 9)', () => {
  it('steady amplitude and phase follow the closed form', () => {
    const { A, phi } = steady(base);
    expect(A).toBeCloseTo(2 / Math.hypot(100 - 64, 2 * 0.5 * 8), 12);
    expect(phi).toBeCloseTo(Math.atan2(8, 36), 12);
    // At Ω = ω₀ the lag is a quarter period.
    expect(steady({ ...base, W: 10 }).phi).toBeCloseTo(Math.PI / 2, 12);
  });

  it('starts from x₀, v₀ and agrees with DOPRI5 on the equation of motion', () => {
    for (const o of [base, { ...base, x0: 0.05, v0: -0.3 }, { ...base, b: 30, W: 3 }]) {
      const s0 = stateAt(o, 0);
      expect(s0.x).toBeCloseTo(o.x0, 12);
      expect(s0.v).toBeCloseTo(o.v0, 12);
      for (const t of [0.7, 3.1, 12.4]) {
        const r = dopri5(forcedLaw(o), [o.x0, o.v0], 0, t, { rtol: 1e-12, atol: 1e-14 });
        const s = stateAt(o, t);
        expect(Math.abs(s.x - (r.y[0] ?? 0))).toBeLessThan(1e-9);
        expect(Math.abs(s.v - (r.y[1] ?? 0))).toBeLessThan(1e-8);
        // a from Newton's law, the same as the state's.
        expect(s.a).toBeCloseTo((s.Fd - o.k * s.x - o.b * s.v) / o.m, 10);
      }
    }
  });

  it('the integrated motion settles on the steady amplitude', () => {
    const chk = numericAmplitude({ ...base, x0: 0.05 });
    expect(chk).not.toBeNull();
    expect(Math.abs((chk ?? 0) / steady(base).A - 1)).toBeLessThan(1e-6);
  });

  it('the check is integrated when it is read, never by the search of the challenge', () => {
    const integrate = vi.mocked(numericAmplitude);
    integrate.mockClear();
    const [challenge] = challengesFor('forcedOscillation');
    if (!challenge) throw new Error('the resonance challenge is gone');
    // 804 solutions, of which it reads the closed form only: 7 s of a frozen app before.
    expect(optimum(forcedOscillation, challenge).value).toBeCloseTo(0.2, 2);
    expect(integrate).not.toHaveBeenCalled();
    const A = forcedOscillation.solve({}, 'vi').answers.find((a) => a.id === 'A');
    expect([A?.check, A?.check]).toEqual([numericAmplitude(base), numericAmplitude(base)]);
    expect(integrate).toHaveBeenCalledTimes(1 + 2);
  });

  it('a typed problem too long to integrate has no check, and the closed form all the same', () => {
    const integrate = vi.mocked(numericAmplitude);
    integrate.mockClear();
    const typed = { m: 1, k: 1000, b: 0.04, Omega: 30 };
    expect(forcedOscillation.validate?.(typed)).toEqual([]);
    const A = forcedOscillation.solve(typed, 'vi').answers.find((a) => a.id === 'A');
    expect(A?.value).toBe(steady(forced(typed)).A);
    expect([A?.check, A?.check]).toEqual([undefined, undefined]);
    expect(integrate).toHaveBeenCalledTimes(1);
  });

  it('the solution says when the check was not run, and the card that this can happen', () => {
    const notes = (p: Record<string, number>) => forcedOscillation.solve(p, 'vi').notes ?? [];
    expect(notes({})).toEqual([]);
    // The step limit of the integration, then its time limit (the free part lives for hours).
    for (const typed of [
      { m: 1, k: 1000, b: 0.04, Omega: 30 },
      { m: 1, k: 50, b: 0.001, Omega: 8 },
    ]) {
      expect(notes(typed).map((n) => n.vi)).toEqual([
        expect.stringContaining('chưa được kiểm chéo'),
      ]);
      expect(notes(typed)[0]?.en).toContain('not cross-checked');
    }
    const note = forcedOscillation.scienceCard({}).confidenceNote;
    expect(note?.vi).toContain('không kiểm chéo');
    expect(note?.en).toContain('no cross-check');
  });

  it('a check that fails for any other reason is a fault, never "no check"', () => {
    for (const fault of [
      new TypeError('a bug'),
      new IntegrationError('dopri5: non-finite state at t=1'),
    ]) {
      vi.mocked(numericAmplitude).mockImplementationOnce(() => {
        throw fault;
      });
      const A = forcedOscillation.solve({}, 'vi').answers.find((a) => a.id === 'A');
      expect(() => A?.check).toThrow(fault);
    }
  });

  it('the check waits for an overdamped slow mode and for a large free part (#119)', () => {
    for (const o of [
      // γ ≈ 30 > ω₀ ≈ 9,9: the free part decays at ≈ 1,6 1/s, not at γ.
      { m: 0.15, k: 14.7, b: 9.05, F0: 0.84, W: 27.3, x0: -0.13, v0: 0 },
      // Ω ≪ ω₀ ≈ 19 and x₀ ≈ 50·A: the free part weighs ω₀/Ω more in x² + (v/Ω)².
      { m: 0.42, k: 155, b: 1.96, F0: 0.62, W: 1.6, x0: -0.19, v0: 0 },
    ])
      expect(Math.abs((numericAmplitude(o) ?? 0) / steady(o).A - 1)).toBeLessThan(1e-9);
  });

  it('the weakest damping on the sliders still gets a check, and it agrees (#196 review)', () => {
    // b = 0,1 kg/s with m = 1 kg: γ = 0,05 1/s, the slowest settling the sliders allow.
    for (const b of [0.1, 0.15])
      for (const m of [1, 0.95])
        for (const k of [5, 50, 200])
          for (const W of [0.5, 8, 30])
            for (const x0 of [-0.2, 0, 0.2]) {
              const o = { m, k, b, F0: 1, W, x0, v0: 0 };
              const chk = numericAmplitude(o);
              expect(chk, JSON.stringify(o)).not.toBeNull();
              expect(compareCheck(steady(o).A, chk ?? Number.NaN).agrees, JSON.stringify(o)).toBe(
                true,
              );
            }
  }, 60_000);

  it('resonance: the peak of A(Ω) is at √(ω₀² − 2γ²), none under strong damping', () => {
    const r = resonance(base);
    expect(r?.W).toBeCloseTo(Math.sqrt(100 - 0.5), 12);
    expect(r?.A).toBeCloseTo(amplitudeAt(base, r?.W ?? 0), 12);
    for (const d of [-0.05, 0.05])
      expect(amplitudeAt(base, (r?.W ?? 0) + d)).toBeLessThan(r?.A ?? 0);
    const strong = { ...base, b: 10 }; // γ = 10 > ω₀/√2
    expect(resonance(strong)).toBeNull();
    const curve = amplitudeCurve({ b: 10 });
    expect(curve.every(([, A], i) => i === 0 || A < (curve[i - 1]?.[1] ?? Infinity))).toBe(true);
  });

  it('the engine reads the closed form at t = n·Δt', () => {
    const e = new ResonanceEngine();
    e.reset({ x0: 0.05 });
    for (let i = 0; i < 480; i++) e.step();
    const out = new Float64Array(e.stateSize);
    e.readState(out);
    const s = stateAt({ ...base, x0: 0.05 }, e.time());
    expect(out[RE.x]).toBe(s.x);
    expect(out[RE.Fd]).toBe(s.Fd);
    expect(out[RE.F]).toBeCloseTo(-50 * s.x, 12);
  });

  it('at resonance the block keeps clear of its wall and stays in the picture', () => {
    const { defaults, view } = forcedOscillation;
    // Small swings keep the usual picture: a 30 cm spring.
    expect(view(defaults).xMin).toBeCloseTo(-0.405, 12);
    expect(view(defaults).yMax).toBeCloseTo(0.22, 12);
    for (const o of [{ b: 0.3 }, { b: 0.1 }, { b: 0.1, F0: 10 }]) {
      const p = { ...defaults, Omega: 10, ...o };
      const e = new ResonanceEngine();
      e.reset(p);
      const s = new Float64Array(e.stateSize);
      const nearest = new Float64Array(e.stateSize);
      let far = -Infinity;
      for (let i = 0; i < 60 * 240; i++) {
        e.step();
        e.readState(s);
        if ((s[RE.x] ?? 0) < (nearest[RE.x] ?? 0)) nearest.set(s);
        far = Math.max(far, s[RE.x] ?? 0);
      }
      const box = view(p);
      expect(nearest[RE.x], JSON.stringify(o)).toBeGreaterThan(box.xMin);
      expect(far, JSON.stringify(o)).toBeLessThan(box.xMax);
      const { marks, cam } = drawn(forcedOscillation, p, nearest, { vectors: false });
      const wall = marks.find((m) => m.op === 'stroke' && m.color === 'ground' && m.x0 === m.x1);
      // The block is drawn about its own middle, which stands at x.
      const body = marks.find((m) => m.op === 'fill' && m.color === 'body');
      expect(body?.x0, JSON.stringify(o)).toBeLessThan(0);
      const edge = cam.toScreen(nearest[RE.x] ?? 0, 0).sx + (body?.x0 ?? 0);
      expect(edge, JSON.stringify(o)).toBeGreaterThanOrEqual(wall?.x0 ?? Infinity);
    }
  });

  it('the scene: needs damping; the solution carries the DOPRI5 check of A', () => {
    expect(forcedOscillation.validate?.({ ...forcedOscillation.defaults, b: 0 })).toHaveLength(1);
    const sol = forcedOscillation.solve(forcedOscillation.defaults, 'vi');
    const A = sol.answers.find((a) => a.id === 'A');
    expect(A?.value).toBeCloseTo(steady(base).A, 12);
    expect(Math.abs((A?.check ?? 0) / (A?.value ?? 1) - 1)).toBeLessThan(1e-6);
    expect(sol.answers.map((a) => a.id)).toContain('omegaR');
  });
});
