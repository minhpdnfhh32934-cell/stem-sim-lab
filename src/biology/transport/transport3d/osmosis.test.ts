import { describe, expect, it } from 'vitest';
import { C } from '@/core/constants';
import { RHO, osmosisData } from '../osmosisData';
import {
  SOLUTE_DRAWN,
  TUBE,
  WATER_DRAWN,
  levelY,
  osmosisFrameAt,
  osmosisModel3d,
  rulerMinorTicks,
  rulerTicks,
  sampleIndex,
  soluteAt,
  waterAt,
  type OsmosisData,
  type Vec3,
} from './osmosis';
import { halfAxis } from './uTube';

type Inputs = { c0: number; i: number; tC: number; h0: number };
/** The lesson's data, as the 2D and 3D views get it (same tEnd and 240 samples). */
const data = (over: Partial<Inputs> = {}): OsmosisData =>
  osmosisData({ c0: 1, i: 1, tC: 25, h0: 0.2, ...over });

const CASES: Partial<Inputs>[] = [
  {},
  { c0: 5, i: 3, h0: 0.5 },
  { c0: 0.1, h0: 0.05, tC: 0 },
  // The water arm runs dry before Π is balanced.
  { c0: 5, i: 3, h0: 0.05 },
];

describe('osmosis in 3D', () => {
  it('heights are the trajectory’s samples (the one at or before t); h_L + h_R = 2h₀', () => {
    for (const over of CASES) {
      const d = data(over);
      const m = osmosisModel3d(d);
      d.traj.t.forEach((t, k) => {
        const f = osmosisFrameAt(m, t);
        expect(f.index).toBe(k);
        expect(f.hL).toBe(d.traj.hL[k]);
        expect(f.hR).toBeCloseTo(Math.max(0, 2 * d.p.h0 - (d.traj.hL[k] ?? 0)), 15);
        expect(f.dh).toBeCloseTo(f.hL - f.hR, 15);
        expect(f.pi).toBeCloseTo(d.p.i * ((d.p.c0 * d.p.h0) / f.hL) * C.R * d.p.T, 6);
        expect(f.rhoGdh).toBeCloseTo(RHO * C.gn * f.dh, 9);
      });
      // Between two samples the earlier one shows.
      const mid = ((d.traj.t[10] ?? 0) + (d.traj.t[11] ?? 0)) / 2;
      expect(sampleIndex(d, mid)).toBe(10);
      expect(osmosisFrameAt(m, d.tEnd * 2).index).toBe(240);
    }
  });

  it('the final Δh is the model’s equilibrium (or the dry tube’s 2h₀)', () => {
    for (const over of CASES) {
      const d = data(over);
      const f = osmosisFrameAt(osmosisModel3d(d), d.tEnd);
      if (d.eq.dry) expect(f.dh).toBeCloseTo(d.eq.dh, 12);
      // Six time constants of the linearised equation: within 1 % of the exact equilibrium.
      else expect(Math.abs(f.dh - d.eq.dh) / d.eq.dh).toBeLessThan(0.01);
    }
  });

  it('one vertical scale for both columns and the ruler; the tallest liquid fits the tube', () => {
    for (const over of CASES) {
      const d = data(over);
      const m = osmosisModel3d(d);
      expect(levelY(m, 0.1) / 0.1).toBeCloseTo(m.perMetre, 12);
      const tallest = Math.max(...d.traj.hL, d.eq.hL);
      expect(levelY(m, tallest)).toBeLessThanOrEqual(TUBE.height);
      const ticks = rulerTicks(m);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBeCloseTo(m.rulerCm, 9);
      expect(levelY(m, m.rulerCm / 100)).toBeLessThanOrEqual(TUBE.height + 1e-9);
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(11);
    }
  });

  it('the solute stays on its side of the membrane, its count constant, spreading as the column rises', () => {
    const d = data();
    const m = osmosisModel3d(d);
    const p: Vec3 = [0, 0, 0];
    /** Points of the solution's half of the tube's axis, close together. */
    const axis = (top: number) => {
      const pts = halfAxis(-1, top, 40);
      return pts.flatMap((q, i) => {
        const next = pts[i + 1] ?? q;
        return Array.from({ length: 50 }, (_, k): [number, number] => [
          q.x + ((next.x - q.x) * k) / 50,
          q.y + ((next.y - q.y) * k) / 50,
        ]);
      });
    };
    const spread = (t: number) => {
      const f = osmosisFrameAt(m, t);
      const line = axis(levelY(m, f.hL));
      let lo = Infinity;
      let hi = -Infinity;
      for (let j = 0; j < SOLUTE_DRAWN; j++) {
        soluteAt(m, f, j, 3.7, p);
        // Inside the bore, whether in the channel, the bend or the arm.
        const off = Math.min(...line.map(([x, y]) => Math.hypot(p[0] - x, p[1] - y, p[2])));
        expect(off).toBeLessThanOrEqual(TUBE.r);
        expect(p[0]).toBeLessThan(-2 * TUBE.soluteR);
        expect(p[1]).toBeLessThanOrEqual(levelY(m, f.hL));
        lo = Math.min(lo, p[1]);
        hi = Math.max(hi, p[1]);
      }
      return { span: hi - lo, f };
    };
    const start = spread(0);
    const end = spread(d.tEnd);
    expect(end.span).toBeGreaterThan(start.span);
    // Some of it stands at the membrane, which it cannot pass.
    const near = Array.from({ length: SOLUTE_DRAWN }, (_, j) => soluteAt(m, end.f, j, 0, p)[0]);
    expect(Math.max(...near)).toBeGreaterThan(-0.6);
    // c = c₀h₀/h_L: the same amount of solute in a taller column.
    expect(end.f.c * end.f.hL).toBeCloseTo(start.f.c * start.f.hL, 12);
  });

  it('water molecules stay in the bottom channel and move only while water crosses', () => {
    const d = data();
    const m = osmosisModel3d(d);
    const p: Vec3 = [0, 0, 0];
    const xs = (t: number) => {
      const f = osmosisFrameAt(m, t);
      return Array.from({ length: WATER_DRAWN }, (_, j) => {
        waterAt(m, f, j, 0, p);
        expect(Math.hypot(p[1] + TUBE.r, p[2])).toBeLessThanOrEqual(TUBE.r);
        expect(Math.abs(p[0])).toBeLessThanOrEqual(TUBE.a);
        return p[0];
      });
    };
    expect(xs(d.tEnd * 0.3)).not.toEqual(xs(0));
    // At the end the level has settled: the molecules stand still.
    const last = d.traj.t.at(-1) ?? d.tEnd;
    expect(xs(last)).toEqual(xs(last + d.tEnd));
  });

  it('small ruler marks split each numbered step evenly, never on a numbered mark', () => {
    for (const over of CASES) {
      const m = osmosisModel3d(data(over));
      const major = rulerTicks(m);
      const minor = rulerMinorTicks(m);
      const lead = Math.round(m.tickCm / 10 ** Math.floor(Math.log10(m.tickCm) + 1e-9));
      const parts = lead === 2 ? 4 : 5;
      expect(minor).toHaveLength((major.length - 1) * (parts - 1));
      const all = [...major, ...minor].sort((a, b) => a - b);
      for (let k = 1; k < all.length; k++)
        expect((all[k] ?? 0) - (all[k - 1] ?? 0)).toBeCloseTo(m.tickCm / parts, 9);
      for (const cm of minor) expect(major.some((t) => Math.abs(t - cm) < 1e-9)).toBe(false);
    }
  });
});
