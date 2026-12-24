import { describe, expect, it } from 'vitest';
import { dopri5 } from '@/core/ode';
import {
  LV_DRIFT_WARN,
  logistic,
  logisticInflection,
  lotkaVolterra,
  lvDrift,
  lvEquilibrium,
  lvInvariant,
  lvSegment,
} from './ecology/ecology';
import { logisticTop } from './ecology/data';
import {
  apparent,
  lambertW,
  rate,
  substrateAt,
  substrateNumeric,
  type EnzymeParams,
} from './enzyme/enzyme';
import { rng } from './genetics/stats';
import {
  brownianStep,
  osmosisEquilibrium,
  osmosisRate,
  osmosisSegment,
  osmosisTrajectory,
  twoCompartment,
  type OsmosisParams,
} from './transport/transport';

describe('ecology', () => {
  it('keeps the logistic chart above a starting population above K', () => {
    expect(logisticTop(1500, 1000)).toBeGreaterThanOrEqual(1500);
    expect(logisticTop(10, 1000)).toBe(1300);
  });

  it('logistic: exact solution matches the ODE, approaches K, inflection at K/2', () => {
    const r = 0.8;
    const K = 1000;
    const N0 = 10;
    const num = dopri5(
      (_t, y, d) => {
        d[0] = r * (y[0] ?? 0) * (1 - (y[0] ?? 0) / K);
      },
      [N0],
      0,
      12,
      { rtol: 1e-11, atol: 1e-12 },
    ).y[0]!;
    expect(logistic(N0, r, K, 12)).toBeCloseTo(num, 6);
    expect(logistic(N0, r, K, 100)).toBeCloseTo(K, 6);
    const tInflection = Math.log(K / N0 - 1) / r;
    expect(logistic(N0, r, K, tInflection)).toBeCloseTo(K / 2, 9);
  });

  it('Lotka–Volterra: invariant conserved, equilibrium and small-oscillation period', () => {
    const p = { alpha: 1.1, beta: 0.4, delta: 0.1, gamma: 0.4 };
    const traj = lotkaVolterra(p, 10, 10, 60, 600);
    const v0 = lvInvariant(p, 10, 10);
    for (let i = 0; i < traj.t.length; i++) {
      expect(Math.abs(lvInvariant(p, traj.x[i]!, traj.y[i]!) - v0)).toBeLessThan(1e-7);
    }
    const eq = lvEquilibrium(p);
    const still = lotkaVolterra(p, eq.x, eq.y, 10, 10);
    expect(still.x.at(-1)).toBeCloseTo(eq.x, 8);
    // Small oscillation around the equilibrium: period ≈ 2π/√(αγ).
    const small = lotkaVolterra(p, eq.x * 1.01, eq.y, 3 * eq.period, 3000);
    const peaks: number[] = [];
    for (let i = 1; i < small.x.length - 1; i++) {
      if (small.x[i]! > small.x[i - 1]! && small.x[i]! >= small.x[i + 1]!) peaks.push(small.t[i]!);
    }
    expect(peaks.length).toBeGreaterThanOrEqual(2);
    expect(peaks[1]! - peaks[0]!).toBeCloseTo(eq.period, 1);
  });
});

describe('Lotka–Volterra continued segment by segment (#205 C5)', () => {
  it.each([
    // The lesson's defaults, and a run whose prey collapses below 10⁻¹⁰⁰.
    [{ alpha: 1, beta: 0.1, delta: 0.075, gamma: 1.5 }, 10, 5, 30],
    [{ alpha: 3, beta: 0.01, delta: 0.3, gamma: 0.1 }, 100, 1, 30],
  ] as const)(
    'ten segments, each from the last sample, are the run in one go (%j)',
    (p, x0, y0, span) => {
      const k = 10;
      const n = 800;
      const whole = lotkaVolterra(p, x0, y0, k * span, k * n);
      let seg = lotkaVolterra(p, x0, y0, span, n);
      const t = [...seg.t];
      const u = [...seg.u];
      const v = [...seg.v];
      for (let j = 1; j < k; j++) {
        const last = seg.t.length - 1;
        seg = lvSegment(p, { t: seg.t[last]!, u: seg.u[last]!, v: seg.v[last]! }, span, n);
        t.push(...seg.t.slice(1));
        u.push(...seg.u.slice(1));
        v.push(...seg.v.slice(1));
      }
      expect(t).toHaveLength(whole.t.length);
      let gap = 0;
      t.forEach((ti, i) => {
        expect(Math.abs(ti - whole.t[i]!)).toBeLessThan(1e-9);
        gap = Math.max(gap, Math.abs(u[i]! - whole.u[i]!), Math.abs(v[i]! - whole.v[i]!));
      });
      // ln x and ln y: a relative gap in x and y (measured: 0, the same steps exactly).
      expect(gap).toBeLessThan(1e-9);
      // V along the joined run (measured 2·10⁻¹⁰ and 8·10⁻¹⁰ over these 300 time units).
      expect(lvDrift(p, { u, v })).toBeLessThan(1e-8);
    },
  );

  it('a long endless run (100 segments, 3000 time units) keeps V well below the lesson’s flag', () => {
    const p = { alpha: 1, beta: 0.1, delta: 0.075, gamma: 1.5 };
    let seg = lotkaVolterra(p, 10, 5, 30, 800);
    const u = [...seg.u];
    const v = [...seg.v];
    for (let j = 1; j < 100; j++) {
      const last = seg.t.length - 1;
      seg = lvSegment(p, { t: seg.t[last]!, u: seg.u[last]!, v: seg.v[last]! }, 30, 800);
      u.push(...seg.u.slice(1));
      v.push(...seg.v.slice(1));
    }
    expect(seg.t.at(-1)).toBeCloseTo(3000, 9);
    // Measured 8·10⁻⁹: it grows about linearly, so the flag (10⁻⁶) is days of playing away.
    expect(lvDrift(p, { u, v })).toBeLessThan(1e-7);
    expect(lvDrift(p, { u, v })).toBeLessThan(LV_DRIFT_WARN);
  });
});

describe('ecology at the edges of the sliders', () => {
  it.each([
    [{ alpha: 3, beta: 0.01, delta: 0.3, gamma: 0.1 }, 100, 1, 100],
    [{ alpha: 3, beta: 0.01, delta: 0.3, gamma: 0.1 }, 100, 1, 30],
    [{ alpha: 3, beta: 0.5, delta: 0.3, gamma: 0.1 }, 100, 50, 100],
  ] as const)(
    'Lotka–Volterra keeps V conserved when a population collapses (%j)',
    (p, x0, y0, tEnd) => {
      const traj = lotkaVolterra(p, x0, y0, tEnd, 800);
      // The prey drops below 1e-130 here; its relative accuracy must survive.
      expect(Math.min(...traj.x)).toBeLessThan(1e-100);
      expect(Math.min(...traj.x)).toBeGreaterThan(0);
      expect(lvDrift(p, traj)).toBeLessThan(1e-7);
      expect(lvDrift(p, traj)).toBeLessThan(LV_DRIFT_WARN);
    },
  );

  it('logistic: no inflection for t ≥ 0 when N₀ ≥ K/2', () => {
    expect(logisticInflection(800, 0.5, 1000)).toBeNaN();
    expect(logisticInflection(500, 0.5, 1000)).toBeNaN();
    expect(logisticInflection(1200, 0.5, 1000)).toBeNaN();
    const t = logisticInflection(100, 0.5, 1000);
    expect(t).toBeGreaterThan(0);
    expect(logistic(100, 0.5, 1000, t)).toBeCloseTo(500, 9);
  });
});

describe('enzyme kinetics', () => {
  const base: EnzymeParams = { vmax: 10, km: 2, inhibitor: 0, ki: 1, kind: 'none' };
  it('v = Vmax/2 at [S] = Km', () => {
    expect(rate(base, 2)).toBeCloseTo(5, 12);
  });
  it('inhibitors change Km and Vmax as in the textbook', () => {
    const I = { ...base, inhibitor: 1 };
    expect(apparent({ ...I, kind: 'competitive' })).toEqual({ vmax: 10, km: 4 });
    expect(apparent({ ...I, kind: 'noncompetitive' })).toEqual({ vmax: 5, km: 2 });
    expect(apparent({ ...I, kind: 'uncompetitive' })).toEqual({ vmax: 5, km: 1 });
    // Competitive inhibition is overcome at high [S].
    expect(rate({ ...I, kind: 'competitive' }, 1e6)).toBeCloseTo(10, 3);
  });
  it('Lambert W and the exact [S](t) agree with DOPRI5', () => {
    expect(lambertW(Math.E)).toBeCloseTo(1, 14);
    expect(lambertW(1) * Math.exp(lambertW(1))).toBeCloseTo(1, 14);
    for (const t of [0, 0.5, 2, 5]) {
      expect(substrateAt(base, 20, t)).toBeCloseTo(substrateNumeric(base, 20, t), 7);
    }
    expect(substrateAt(base, 20, 0)).toBeCloseTo(20, 10);
  });
});

describe('diffusion and osmosis', () => {
  it('two compartments: exact solution conserves amount and reaches the mean', () => {
    const r = twoCompartment(10, 0, 1, 3, 0.5, 2);
    expect(r.c1 * 1 + r.c2 * 3).toBeCloseTo(10, 12);
    const far = twoCompartment(10, 0, 1, 3, 0.5, 200);
    expect(far.c1).toBeCloseTo(2.5, 10);
    expect(far.c2).toBeCloseTo(2.5, 10);
  });

  it('osmosis: the U-tube settles where ρgΔh = iCRT (van ’t Hoff)', () => {
    const p: OsmosisParams = { c0: 0.2, i: 1, T: 298.15, h0: 0.1, rho: 1000, g: 9.81, lp: 1e-5 };
    const eq = osmosisEquilibrium(p);
    expect(osmosisRate(p, eq.hL)).toBeCloseTo(0, 9);
    expect(p.rho * p.g * eq.dh).toBeCloseTo(eq.pi, 6);
    const traj = osmosisTrajectory(p, 4000, 40);
    expect(traj.hL.at(-1)).toBeCloseTo(eq.hL, 6);
    // Water always moves INTO the solution arm.
    expect(eq.hL).toBeGreaterThan(p.h0);
    expect(eq.dry).toBe(false);
  });

  it.each([
    { c0: 1, i: 1, T: 298.15, h0: 0.05 },
    { c0: 5, i: 3, T: 313.15, h0: 0.5 },
    { c0: 5, i: 1, T: 298.15, h0: 0.2 },
  ])(
    'osmosis: the finite water arm runs dry (c0=$c0, i=$i, h0=$h0) — never a negative column',
    ({ c0, i, T, h0 }) => {
      const p: OsmosisParams = { c0, i, T, h0, rho: 1000, g: 9.80665, lp: 5e-6 };
      const eq = osmosisEquilibrium(p);
      expect(eq.dry).toBe(true);
      expect(eq.hR).toBe(0);
      expect(eq.hL).toBeCloseTo(2 * h0, 12);
      // Δh can never exceed all the water that was in the right arm.
      expect(eq.dh).toBeLessThanOrEqual(2 * h0 + 1e-12);
      // Not balanced: Π is still larger than ρgΔh when the arm is empty.
      expect(eq.pi).toBeGreaterThan(p.rho * p.g * eq.dh);
      // No flow out of an empty arm.
      expect(osmosisRate(p, 2 * h0)).toBe(0);
      const k = p.lp * (2 * p.rho * p.g + (i * c0 * 8.314462618 * T) / h0);
      const traj = osmosisTrajectory(p, 6 / k, 120);
      for (const hL of traj.hL) {
        expect(hL).toBeLessThanOrEqual(2 * h0);
      }
      expect(traj.hL.at(-1)).toBeCloseTo(2 * h0, 9);
    },
  );

  it.each([
    // The lesson's defaults (no dry arm) and an arm that runs dry part-way.
    { c0: 1, i: 1, T: 298.15, h0: 0.2 },
    { c0: 5, i: 1, T: 298.15, h0: 0.2 },
  ])(
    'osmosis continued span by span from each last sample is the run in one go (c0=$c0) (#205 C5)',
    ({ c0, i, T, h0 }) => {
      const p: OsmosisParams = { c0, i, T, h0, rho: 1000, g: 9.80665, lp: 5e-6 };
      const k = p.lp * (2 * p.rho * p.g + (i * c0 * 8.314462618 * T) / h0);
      // Spans of 1/k: the first ones still move, the later ones stand at the end state.
      const span = 1 / k;
      const n = 240;
      const whole = osmosisTrajectory(p, 10 * span, 10 * n);
      let seg = osmosisTrajectory(p, span, n);
      const t = [...seg.t];
      const h = [...seg.hL];
      for (let j = 1; j < 10; j++) {
        const last = seg.t.length - 1;
        seg = osmosisSegment(p, { t: seg.t[last]!, hL: seg.hL[last]! }, span, n);
        t.push(...seg.t.slice(1));
        h.push(...seg.hL.slice(1));
      }
      expect(t).toHaveLength(whole.t.length);
      let gap = 0;
      t.forEach((ti, m) => {
        expect(Math.abs(ti - whole.t[m]!) / span).toBeLessThan(1e-9);
        gap = Math.max(gap, Math.abs(h[m]! - whole.hL[m]!));
      });
      // Measured: 0 (the same steps).
      expect(gap).toBeLessThan(1e-12);
      const eq = osmosisEquilibrium(p);
      // Towards the end state: the gap is a thousandth of the starting one (1/k is linearised).
      expect(Math.abs(h.at(-1)! - eq.hL)).toBeLessThan(1e-3 * Math.abs(eq.hL - h0));
      for (const v of h) expect(v).toBeLessThanOrEqual(2 * h0);
    },
  );

  it('osmosis: the default U-tube does not run dry', () => {
    const p: OsmosisParams = { c0: 1, i: 1, T: 298.15, h0: 0.2, rho: 1000, g: 9.80665, lp: 5e-6 };
    const eq = osmosisEquilibrium(p);
    expect(eq.dry).toBe(false);
    expect(eq.hR).toBeGreaterThan(0);
    expect(p.rho * p.g * eq.dh).toBeCloseTo(eq.pi, 6);
  });

  it('Brownian motion: mean squared displacement = 4Dt in 2D', () => {
    const rand = rng(3);
    const D = 0.5;
    const dt = 0.01;
    const steps = 200;
    let msd = 0;
    const walkers = 2000;
    for (let w = 0; w < walkers; w++) {
      let x = 0;
      let y = 0;
      for (let s = 0; s < steps; s++) {
        const [dx, dy] = brownianStep(D, dt, rand);
        x += dx;
        y += dy;
      }
      msd += x * x + y * y;
    }
    msd /= walkers;
    expect(Math.abs(msd - 4 * D * dt * steps) / (4 * D * dt * steps)).toBeLessThan(0.05);
  });
});
