import { describe, expect, it } from 'vitest';
import { dopri5 } from '@/core/ode/dopri5';
import { Camera } from '../render/camera';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import type { ThemeColors } from '../types';
import { MAX_ROLL, REST_HOLD, TL, ThirdLawEngine, runLength } from './engine';
import {
  cartWidth,
  contactTime,
  finalVelocities,
  omega,
  roughEdges,
  stateAt,
  stopDistances,
  stopTimes,
  thirdLawInput,
  type ThirdLawInput,
} from './model';
import { newtonThirdLaw, numericSeparation, numericStop } from './scenes';

/** Both carts integrated from their own start (cart 1 at x = 0): positions and velocities at t. */
function reference(q: ThirdLawInput, t: number) {
  const half = (cartWidth(q.m1) + cartWidth(q.m2)) / 2;
  const r = dopri5(
    (_t, y, dy) => {
      const F = q.k * Math.max(0, q.l0 - ((y[2] ?? 0) - (y[0] ?? 0) - half));
      dy[0] = y[1] ?? 0;
      dy[1] = -F / q.m1;
      dy[2] = y[3] ?? 0;
      dy[3] = F / q.m2;
    },
    [0, 0, half + q.l0 - q.d, 0],
    0,
    t,
    { rtol: 1e-12, atol: 1e-14, hMax: contactTime(q) / 50 },
  );
  return { x1: r.y[0] ?? 0, v1: r.y[1] ?? 0, x2: r.y[2] ?? 0, v2: r.y[3] ?? 0 };
}

/**
 * One cart on its rough stretch, integrated from where and how fast it arrives (DOPRI5 on
 * dv/dt = −μₗg·sign v, stopped by the v = 0 event and then held at rest): its position at t.
 */
function rollReference(q: ThirdLawInput, x0: number, v0: number, tau: number) {
  const a = q.mu * q.g;
  const dir = Math.sign(v0);
  const r = dopri5(
    (_t, y, dy) => {
      dy[0] = y[1] ?? 0;
      dy[1] = -dir * a;
    },
    [x0, v0],
    0,
    tau,
    {
      rtol: 1e-12,
      atol: 1e-14,
      events: [{ id: 'stop', g: (_t, y) => dir * (y[1] ?? 0), direction: -1, terminal: true }],
    },
  );
  return { x: r.y[0] ?? 0, v: r.stoppedBy === 'stop' ? 0 : (r.y[1] ?? 0) };
}

const smooth = (q: ThirdLawInput): ThirdLawInput => ({ ...q, mu: 0 });
const CASES: [string, ThirdLawInput][] = [
  ['defaults', smooth(thirdLawInput(newtonThirdLaw.defaults))],
  ['equal masses', { m1: 3, m2: 3, k: 500, d: 0.08, l0: 0.15, mu: 0, g: 9.81 }],
  ['light against heavy', { m1: 0.1, m2: 10, k: 2000, d: 0.12, l0: 0.15, mu: 0, g: 9.81 }],
];
const ROUGH: [string, ThirdLawInput][] = [
  ['defaults', thirdLawInput(newtonThirdLaw.defaults)],
  ['equal masses, rough', { m1: 3, m2: 3, k: 500, d: 0.08, l0: 0.15, mu: 0.08, g: 9.8 }],
  ['light against heavy, rough', { m1: 0.2, m2: 5, k: 300, d: 0.05, l0: 0.15, mu: 0.2, g: 10 }],
];

describe("Newton's third law: two carts pushed apart by a spring", () => {
  it.each(CASES)('%s: closed form = DOPRI5 while pushing and after (gap, velocities)', (_n, q) => {
    const x0 = stateAt(q, 0).x1;
    for (const f of [0.1, 0.5, 0.9, 1, 1.5, 3]) {
      const t = f * contactTime(q);
      const exact = stateAt(q, t);
      const ref = reference(q, t);
      // The reference starts cart 1 at 0: compare displacements and the gap, not raw positions.
      expect(exact.x1 - x0).toBeCloseTo(ref.x1, 9);
      expect(exact.x2 - exact.x1).toBeCloseTo(ref.x2 - ref.x1, 9);
      expect(exact.v1).toBeCloseTo(ref.v1, 9);
      expect(exact.v2).toBeCloseTo(ref.v2, 9);
    }
  });

  it.each(CASES)('%s: equal and opposite forces, momentum 0, energy ½kd² throughout', (_n, q) => {
    const e = new ThirdLawEngine();
    e.reset({ ...q, tEnd: 2 * contactTime(q) });
    const s = new Float64Array(e.stateSize);
    const E0 = 0.5 * q.k * q.d ** 2;
    let steps = 0;
    while (!e.finished() && steps < 1e6) {
      e.step();
      steps++;
      e.readState(s);
      expect(s[TL.F12]).toBe(-(s[TL.F21] ?? 0));
      expect(q.m1 * (s[TL.v1] ?? 0) + q.m2 * (s[TL.v2] ?? 0)).toBeCloseTo(0, 12);
      expect(s[TL.F12] ?? -1).toBeGreaterThanOrEqual(0);
      expect(e.diagnostics().invariants.energy).toBeCloseTo(E0, 10);
    }
    expect(steps).toBeGreaterThan(0);
    // After the push the carts coast with the velocities of the closed form.
    const { v1, v2 } = finalVelocities(q);
    expect(s[TL.v1]).toBeCloseTo(v1, 12);
    expect(s[TL.v2]).toBeCloseTo(v2, 12);
    expect(s[TL.F12]).toBe(0);
    expect(s[TL.f1]).toBe(0);
  });

  it('the speeds are in the inverse ratio of the masses; the heavier cart is slower', () => {
    for (const [m1, m2] of [
      [1, 2],
      [4, 1],
      [2.5, 2.5],
    ] as const) {
      const q = thirdLawInput({ ...newtonThirdLaw.defaults, m1, m2 });
      const { v1, v2 } = finalVelocities(q);
      expect(Math.abs(v1) / Math.abs(v2)).toBeCloseTo(m2 / m1, 12);
      expect(v1).toBeLessThan(0);
      expect(v2).toBeGreaterThan(0);
    }
  });

  it('the push lasts a quarter period of the relative motion, ω = √(k/μ)', () => {
    const q = thirdLawInput(newtonThirdLaw.defaults);
    // m1 1 kg, m2 2 kg: μ = 2/3 kg; k 20 N/m: ω = √30 rad/s, a push of about 0,29 s.
    expect(omega(q)).toBeCloseTo(Math.sqrt(30), 12);
    expect(contactTime(q)).toBeCloseTo(Math.PI / (2 * Math.sqrt(30)), 12);
    expect(contactTime(q)).toBeGreaterThan(0.25);
    expect(numericSeparation(q)?.t).toBeCloseTo(contactTime(q), 9);
  });

  it('every cross-check agrees, at the slider ends and over a sweep', () => {
    const sets = [...sliderEnds(newtonThirdLaw), ...sliderSweep(newtonThirdLaw, 200, 255)];
    const misses = sets.map((p) => checkMisses(newtonThirdLaw, p)).filter((m) => m.length > 0);
    expect(misses).toEqual([]);
    for (const p of sets) {
      const checked = newtonThirdLaw.solve(p, 'vi').answers.filter((a) => a.check !== undefined);
      // The push (5); on rough stretches also both stopping distances and times and their ratio.
      expect(checked.length).toBe(thirdLawInput(p).mu > 0 ? 10 : 5);
    }
  });

  it('the run is long enough to see both carts stop (or coast), and the view frames them', () => {
    for (const p of sliderEnds(newtonThirdLaw)) {
      const q = thirdLawInput(p);
      const tEnd = runLength(q);
      expect(tEnd).toBeGreaterThan(contactTime(q) + 0.19);
      const v = newtonThirdLaw.view(p);
      const end = stateAt(q, tEnd);
      expect(end.x1).toBeGreaterThan(v.xMin);
      expect(end.x2).toBeLessThan(v.xMax);
    }
  });

  it('refuses only a compression of 0; the drawn spring is always longer than d', () => {
    const v = (d: number) => newtonThirdLaw.validate?.({ ...newtonThirdLaw.defaults, d }) ?? [];
    expect(v(0.05)).toEqual([]);
    expect(v(0.15)).toEqual([]);
    expect(v(0)).toHaveLength(1);
    const q = thirdLawInput({ ...newtonThirdLaw.defaults, d: 0.15 });
    expect(q.l0).toBeGreaterThan(q.d);
  });

  it('Science Card: exact, with the third law first and its sources', () => {
    const c = newtonThirdLaw.scienceCard(newtonThirdLaw.defaults);
    expect(c.confidence).toBe('exact');
    expect(c.equations[0]?.tex).toBe('\\vec{F}_{2\\to 1} = -\\vec{F}_{1\\to 2}');
    expect(c.sources.length).toBeGreaterThanOrEqual(2);
  });

  it('the solution states the equal forces first and numbers in the learner’s format', () => {
    const vi = newtonThirdLaw.solve(newtonThirdLaw.defaults, 'vi');
    // k 20 N/m, d 10 cm: F = 2 N, written with a decimal comma.
    expect(vi.steps[0]?.tex).toContain('20\\cdot 0{,}1 = 2\\,\\text{N}');
    const v1 = vi.answers.find((a) => a.id === 'v1_after')?.value ?? 0;
    expect(v1).toBeCloseTo((-2 / 3) * 0.1 * Math.sqrt(30), 12);
  });
});

describe("Newton's third law: the carts slow down on rough stretches and stop (01/12/2026)", () => {
  it.each(ROUGH)('%s: closed form = DOPRI5 on the rough stretches, then at rest', (_n, q) => {
    const tc = contactTime(q);
    const sep = stateAt(q, tc);
    const { T1, T2 } = stopTimes(q);
    for (const tau of [0.1, 0.5, 0.9, 1.2, 2].map((f) => f * Math.max(T1, T2))) {
      const exact = stateAt(q, tc + tau);
      const r1 = rollReference(q, sep.x1, sep.v1, tau);
      const r2 = rollReference(q, sep.x2, sep.v2, tau);
      expect(exact.x1).toBeCloseTo(r1.x, 9);
      expect(exact.v1).toBeCloseTo(r1.v, 9);
      expect(exact.x2).toBeCloseTo(r2.x, 9);
      expect(exact.v2).toBeCloseTo(r2.v, 9);
    }
    // The push itself is the smooth-track motion: the rough stretches start where it ends.
    expect(sep.x1).toBeCloseTo(roughEdges(q).left, 12);
    expect(sep.x2).toBeCloseTo(roughEdges(q).right, 12);
    expect(sep.v1).toBeCloseTo(finalVelocities(q).v1, 12);
  });

  it.each(ROUGH)('%s: energy ½kd² is kept counting the heat; both carts end at rest', (_n, q) => {
    const e = new ThirdLawEngine();
    e.reset({ ...q });
    const s = new Float64Array(e.stateSize);
    const E0 = 0.5 * q.k * q.d ** 2;
    let steps = 0;
    while (!e.finished() && steps < 1e6) {
      e.step();
      steps++;
      e.readState(s);
      expect(e.diagnostics().invariants.energy).toBeCloseTo(E0, 10);
      // Newton's second law on each cart: the spring and the rolling resistance.
      expect(s[TL.a1]).toBeCloseTo(((s[TL.F21] ?? 0) + (s[TL.f1] ?? 0)) / q.m1, 12);
      expect(s[TL.a2]).toBeCloseTo(((s[TL.F12] ?? 0) + (s[TL.f2] ?? 0)) / q.m2, 12);
      // The resistance is μₗmg against the motion, never a push.
      expect((s[TL.f1] ?? 0) * (s[TL.v1] ?? 0)).toBeLessThanOrEqual(0);
      expect(Math.abs(s[TL.f2] ?? 0)).toBeLessThanOrEqual(q.mu * q.m2 * q.g * (1 + 1e-12));
    }
    expect(s[TL.v1]).toBe(0);
    expect(s[TL.v2]).toBe(0);
    expect(s[TL.f1]).toBe(0);
    // The run ends REST_HOLD after the later stop.
    const { T1, T2 } = stopTimes(q);
    expect(e.time()).toBeCloseTo(contactTime(q) + Math.max(T1, T2) + REST_HOLD, 2);
  });

  it('same deceleration μₗg: the distances go as the squared speeds, s₁/s₂ = (m₂/m₁)²', () => {
    for (const [m1, m2] of [
      [1, 2],
      [4, 1],
      [2.5, 2.5],
    ] as const) {
      const q = thirdLawInput({ ...newtonThirdLaw.defaults, m1, m2, mu: 0.05, g: 9.8 });
      const { s1, s2 } = stopDistances(q);
      expect(s1 / s2).toBeCloseTo((m2 / m1) ** 2, 12);
      const { v1 } = finalVelocities(q);
      expect(numericStop(q, Math.abs(v1))?.s).toBeCloseTo(s1, 10);
    }
  });

  it('momentum stays 0 while the spring pushes, and not on the rough stretches (m₁ ≠ m₂)', () => {
    const q = thirdLawInput(newtonThirdLaw.defaults);
    const p = (t: number) => {
      const s = stateAt(q, t);
      return q.m1 * s.v1 + q.m2 * s.v2;
    };
    expect(p(0.5 * contactTime(q))).toBeCloseTo(0, 12);
    // Cart 1 (1 kg, to the left) and cart 2 (2 kg) both slow at μₗg: the total grows by
    // μₗg(m₁ − m₂) per second while both roll.
    const dt = 0.1;
    expect((p(contactTime(q) + dt) - p(contactTime(q))) / dt).toBeCloseTo(
      q.mu * q.g * (q.m1 - q.m2),
      10,
    );
  });

  it('a nearly smooth track is shown for MAX_ROLL at most; μₗ = 0 coasts as before', () => {
    const slow = thirdLawInput({ ...newtonThirdLaw.defaults, k: 2000, d: 0.12, mu: 0.005 });
    expect(runLength(slow)).toBeCloseTo(contactTime(slow) + MAX_ROLL, 12);
    const free = thirdLawInput({ ...newtonThirdLaw.defaults, mu: 0 });
    expect(Number.isFinite(stopTimes(free).T1)).toBe(false);
    expect(newtonThirdLaw.solve({ ...newtonThirdLaw.defaults, mu: 0 }, 'vi').answers).toHaveLength(
      6,
    );
  });

  it.each(['vi', 'en'] as const)(
    '%s: each friction force has its own name, side by side',
    (locale) => {
      const p = { ...newtonThirdLaw.defaults, g: 9.8 };
      const q = thirdLawInput(p);
      const written: { run: string; x: number }[] = [];
      const ctx = new Proxy<Record<string, unknown>>(
        {},
        {
          get: (own, key) =>
            key === 'measureText'
              ? (run: string) => ({ width: run.length * 7 })
              : key === 'fillText'
                ? (run: string, x: number) => written.push({ run, x })
                : (own[String(key)] ?? (() => undefined)),
        },
      ) as unknown as CanvasRenderingContext2D;
      const cam = new Camera();
      cam.resize(808, 361);
      cam.fit(newtonThirdLaw.view(p), 48, 0, 0, 21, 4);
      const colors = new Proxy({}, { get: (_o, key) => String(key) }) as ThemeColors;
      // Just after the spring lets go: the two backs are nearest to each other.
      const opts = { locale, time: 0, vectors: true, trail: true, selected: null, colors };
      const state = Float64Array.from({ length: 16 }, () => 0);
      const engine = new ThirdLawEngine();
      engine.reset(newtonThirdLaw.engineParams?.(p) ?? p);
      do {
        engine.step();
        engine.readState(state);
      } while (state[TL.f1] === 0 || state[TL.f2] === 0);
      newtonThirdLaw.draw({ ctx, cam, state, p, opts: { ...opts, intervened: false } });
      const [one, two] = locale === 'vi' ? ['ms1', 'ms2'] : ['1', '2'];
      const at = (run: string) => written.filter((w) => w.run === run).at(-1)?.x ?? NaN;
      expect(q.mu).toBeGreaterThan(0);
      expect(at(two) - at(one)).toBeGreaterThan(30);
    },
  );

  it('Science Card: the rough stretches add their law, their equations and Bài 18', () => {
    const rough = newtonThirdLaw.scienceCard({ ...newtonThirdLaw.defaults, g: 9.8 });
    const flat = newtonThirdLaw.scienceCard({ ...newtonThirdLaw.defaults, mu: 0 });
    expect(rough.equations.length).toBe(flat.equations.length + 2);
    expect(rough.sources.map((s) => s.id)).toContain('sgk-vl10-kntt-b18');
    expect(flat.sources.map((s) => s.id)).not.toContain('sgk-vl10-kntt-b18');
    expect(rough.model.vi).toContain('dừng lại');
    expect(flat.assumptions[0]?.vi).toContain('nhẵn');
  });

  it('defaults: the carts stop within a few seconds (cart 1 about 0,68 m, cart 2 about 0,17 m)', () => {
    const q = thirdLawInput({ ...newtonThirdLaw.defaults, g: 9.8 });
    const { s1, s2 } = stopDistances(q);
    const { T1, T2 } = stopTimes(q);
    // v₁′ = −(2/3)·0,1·√30 m/s, a = 0,01·9,8 m/s².
    const v1 = (2 / 3) * 0.1 * Math.sqrt(30);
    expect(s1).toBeCloseTo(v1 ** 2 / (2 * 0.098), 12);
    expect(s1).toBeGreaterThan(0.6);
    expect(s2).toBeCloseTo(s1 / 4, 12);
    expect(T1).toBeLessThan(5);
    expect(T2).toBeCloseTo(T1 / 2, 12);
  });
});
