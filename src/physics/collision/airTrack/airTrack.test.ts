import { describe, expect, it } from 'vitest';
import { AIR_TRACK_CHALLENGE, AIR_TRACK_POE } from './learning';
import { answerValue, evaluate } from '@/learn/challenges';
import { observe } from '@/learn/poe';
import type { Params } from '../../types';
import { compareCheck } from '../../tolerance';
import { sliderEnds, sliderSweep } from '../../testing';
import { CS, CollisionEngine } from '../engine';
import { discsOn, knobAt, speedAt, timerText } from './draw';
import {
  FLAG,
  GLIDER,
  MASSES,
  TRACK,
  airInput,
  airRun,
  gateState,
  gliders,
  measuredMomentum,
  type Pass,
} from './model';
import { airTrack } from './scenes';

const start = airTrack.defaults;
const answers = (p: Params) =>
  Object.fromEntries(airTrack.solve({ ...start, ...p }, 'vi').answers.map((a) => [a.id, a]));
const measured = (p: Params) => {
  const q = airInput(p);
  return measuredMomentum(q, airRun(q));
};
/** Every mass pair and both bumpers, over the given speeds. */
const grid = (speeds: number[], tau: number): Params[] =>
  MASSES.flatMap((m1) =>
    MASSES.flatMap((m2) => [0, 1].flatMap((e) => speeds.map((v1) => ({ m1, m2, e, v1, tau })))),
  );
const steps = Array.from({ length: 31 }, (_, i) => Number((0.3 + i / 100).toFixed(2)));

/** Runs the real engine to its end and calls `see` at every step. */
function run(p: Params, see: (s: Float64Array, t: number) => void) {
  const engine = new CollisionEngine();
  engine.reset(airTrack.engineParams?.(p) ?? p);
  const s = new Float64Array(engine.stateSize);
  engine.readState(s);
  see(s, 0);
  for (let i = 0; i < 3000 && !engine.finished(); i++) {
    engine.step();
    engine.readState(s);
    see(s, engine.time());
  }
  expect(engine.finished()).toBe(true);
  return s;
}

describe('two gliders on an air track', () => {
  it('start values, computed apart from this code (momentum and restitution, a 2 × 2 system)', () => {
    const a = answers({});
    expect(a.v1_after?.value).toBeCloseTo(0.3, 12);
    expect(a.v2_after?.value).toBeCloseTo(0.3, 12);
    expect(a.dt_before?.value).toBeCloseTo(0.111111111, 9);
    expect(a.dt2_after?.value).toBeCloseTo(0.166666667, 9);
    expect(a.p_before?.value).toBeCloseTo(0.18018018, 8);
    expect(a.p_after?.value).toBeCloseTo(0.179640719, 8);
    expect(a.deviation?.value).toBeCloseTo(-0.002994, 6);
    expect(a.p_total_after?.value).toBeCloseTo(0.18, 12);
    expect(a.K_kept?.value).toBeCloseTo(2 / 3, 12);
    expect(airRun(airInput(start)).tEnd).toBeCloseTo(2.3277778, 7);
    expect(measured({ tau: 0.01 }).deviation).toBeCloseTo(-0.0294118, 7);
    expect(measured({ e: 1 }).deviation).toBeCloseTo(0.0020079, 6);
    expect(answers({ e: 1 }).K_kept?.value).toBeCloseTo(1, 12);
  });

  // The rounded readings and what is worked out from them have no check: near half a division a
  // difference of 1e-12 s flips the rounding, so a second calculation could disagree by a digit.
  it('checks the true values only, and they agree over the sliders and both bumpers', () => {
    for (const p of [...sliderSweep(airTrack, 120, 30), ...sliderEnds(airTrack)])
      for (const a of airTrack.solve(p, 'en').answers) {
        const rounded = ['p_before', 'p_after', 'deviation'].includes(a.id);
        expect(a.check === undefined, a.id).toBe(rounded);
        if (a.check !== undefined)
          expect(compareCheck(a.value, a.check).agrees, `${a.id} ${JSON.stringify(p)}`).toBe(true);
      }
  });

  it('reads the same gate times from the positions of the real engine', () => {
    for (const p of [
      start,
      { ...start, e: 1 },
      { ...start, m1: 0.2, m2: 0.5, e: 1, v1: 0.6 },
      { ...start, m1: 0.5, m2: 0.4, e: 1, v1: 0.3 },
    ]) {
      const r = airRun(airInput(p));
      const cut = (gate: number, x: number, from: number, v: number) => {
        const edges = [-1, 1].map((side) => (gate + (side * Math.sign(v) * FLAG) / 2 - x) / v);
        return edges.map((dt) => from + dt);
      };
      let first: number[] | null = null;
      let last: number[][] = [];
      run(p, (s, t) => {
        const [x1 = 0, v1 = 0, x2 = 0, v2 = 0] = [s[CS.x1], s[CS.vx1], s[CS.x2], s[CS.vx2]];
        if ((s[CS.count] ?? 0) < 0.5) first = cut(TRACK.gate1, x1, t, v1);
        else
          last = [cut(v1 > 0 ? TRACK.gate2 : TRACK.gate1, x1, t, v1), cut(TRACK.gate2, x2, t, v2)];
      });
      const same = (times: number[] | null | undefined, pass: Pass | null) => {
        const [a = NaN, b = NaN] = times ?? [];
        expect(b).toBeCloseTo(pass?.out ?? NaN, 9);
        expect(b - a).toBeCloseTo(pass?.dt ?? NaN, 9);
      };
      same(first, r.before);
      same(last[0], r.after1);
      same(last[1], r.after2);
    }
  });

  it('the exact state is the engine’s at every step, the collision included', () => {
    for (const p of [start, { ...start, v1: 0.3 }, ...sliderSweep(airTrack, 15, 4)]) {
      const params = airTrack.engineParams?.(p) ?? {};
      const { tc } = airRun(airInput(p));
      let worst = 0;
      run(p, (s, t) => {
        const exact = airTrack.exactState?.(params, t) ?? new Float64Array(10);
        s.forEach((value, i) => {
          // At the very instant of the collision either pair of velocities is right.
          const jump = i !== CS.x1 && i !== CS.x2;
          if (jump && Math.abs(t - tc) < 1e-9) return;
          worst = Math.max(worst, Math.abs(value - (exact[i] ?? NaN)));
        });
      });
      expect(worst, JSON.stringify(p)).toBeLessThan(1e-9);
    }
  });

  it('the gliders stay on the track, never touch again, and the stop holds glider 2', () => {
    let longest = 0;
    for (const p of grid([0.3, 0.45, 0.6], 0.001)) {
      const r = airRun(airInput(p));
      longest = Math.max(longest, r.tEnd);
      const params = airTrack.engineParams?.(p) ?? {};
      for (let i = 0; i <= 60; i++) {
        const t = (r.tEnd * i) / 60;
        const s = airTrack.exactState?.(params, t) ?? new Float64Array(10);
        const g = gliders(s);
        expect(g.x1 - GLIDER / 2).toBeGreaterThan(TRACK.start + 0.13);
        expect(g.x2 + GLIDER / 2).toBeLessThan(TRACK.end);
        expect(g.x2 - g.x1).toBeGreaterThan(GLIDER - 1e-9);
        expect(g.held).toBe(r.held !== null && t >= r.held);
        if (g.held) expect(g.v2).toBe(0);
      }
      const end = gateState(airTrack.exactState?.(params, r.tEnd) ?? new Float64Array(10), r);
      expect(end).toEqual({ cut1: false, cut2: false, before: true, after1: true, after2: true });
    }
    expect(longest).toBeCloseTo(8.6167, 4);
  });

  it('the momentum graph keeps its sum when the stop holds glider 2, and says so', () => {
    const p = { ...start, e: 1 };
    const { held } = airRun(airInput(p));
    expect(held).not.toBeNull();
    const [p1, p2, total, stop] = airTrack.graphs[0]?.series ?? [];
    expect(stop?.when?.(p)).toBe(true);
    expect(stop?.when?.(start)).toBe(false);
    expect(stop?.label.vi).toContain('Xe 2 bị giữ lại');
    for (const t of [0, 1, (held ?? 0) - 0.01, (held ?? 0) + 0.01]) {
      const s = airTrack.exactState?.(airTrack.engineParams?.(p) ?? {}, t) ?? new Float64Array(10);
      const all = [p1, p2, stop].reduce((sum, series) => sum + (series?.value(s, p) ?? NaN), 0);
      expect(all).toBeCloseTo(0.18, 12);
      expect(total?.value(s, p)).toBeCloseTo(t > (held ?? 0) ? 0.06 : 0.18, 12);
    }
  });

  it('equal masses with springs: glider 1 stands still and has no reading', () => {
    for (const m of MASSES) {
      const p = { ...start, m1: m, m2: m, e: 1 };
      const q = airInput(p);
      const r = airRun(q);
      expect(r.v1After).toBe(0);
      expect(r.after1).toBeNull();
      expect(timerText('vi', q, r, 'after1', true)).toBe('đứng yên');
      expect(answers(p)).not.toHaveProperty('dt1_after');
      expect(answers(p).p_after?.value).toBeGreaterThan(0);
      // The engine's own end, too: 5.6e-17 m/s is standing still.
      for (const v1 of steps)
        run({ ...p, v1 }, (s) => {
          const g = gliders(s);
          if (g.collided) expect(g.v1).toBe(0);
        });
    }
    const q = airInput(start);
    expect(timerText('vi', q, airRun(q), 'before', false)).toBe('–');
    expect(timerText('vi', q, airRun(q), 'before', true)).toBe('0,111 s');
  });

  it('two equal totals differ by 0 %, never by rounding noise', () => {
    for (const p of [...grid(steps, 0.001), ...grid(steps, 0.01)]) {
      const d = Math.abs(measured(p).deviation);
      expect(d === 0 || d > 1e-12, JSON.stringify(p)).toBe(true);
    }
  });

  it('the largest deviations the Science Card states', () => {
    const largest = (speeds: number[], tau: number) =>
      Math.max(...grid(speeds, tau).map((p) => Math.abs(measured(p).deviation)));
    expect(largest(steps, 0.001)).toBeCloseTo(0.0093, 4);
    expect(largest(steps, 0.01)).toBeCloseTo(0.105, 3);
    const typed = Array.from({ length: 3001 }, (_, i) => 0.3 + i / 10000);
    expect(largest(typed, 0.001)).toBeCloseTo(0.011, 3);
    expect(largest(typed, 0.01)).toBeCloseTo(0.114, 3);
  });

  it('refuses values off the controls, and never throws on them', () => {
    expect(airTrack.validate?.(start)).toEqual([]);
    for (const p of [{ m1: 0.25 }, { v1: 0 }, { v1: 0.7 }, { e: 0.5 }, { tau: 0.002 }, { m2: 0 }]) {
      expect(airTrack.validate?.({ ...start, ...p }), JSON.stringify(p)).toHaveLength(1);
      expect(() => airTrack.solve({ ...start, ...p }, 'vi')).not.toThrow();
    }
  });

  it('the launcher knob sets a slider step, and the discs make up the mass', () => {
    for (const v of steps) expect(speedAt(knobAt(v))).toBe(v);
    expect(speedAt(-2)).toBe(0.6);
    expect(speedAt(2)).toBe(0.3);
    for (const m of MASSES) expect(0.2 + 0.1 * discsOn(m)).toBeCloseTo(m, 12);
  });

  it('the challenge starts unsolved and any equal pair solves it; the prediction is “same”', () => {
    const states = MASSES.flatMap((m1) =>
      MASSES.map((m2) => ({
        equal: m1 === m2,
        state: evaluate(
          airTrack,
          AIR_TRACK_CHALLENGE,
          { ...start, m1, m2 },
          { m1: 'user', m2: 'user' },
        ).state,
      })),
    );
    for (const { equal, state } of states) expect(state === 'done').toBe(equal);
    expect(answerValue(airTrack, start, 'K_kept')).toBeCloseTo(2 / 3, 12);
    const seen = observe(airTrack, AIR_TRACK_POE, start);
    expect(seen?.before).toBeCloseTo(0.18, 12);
    expect(seen?.after).toBeCloseTo(0.18, 12);
    expect(AIR_TRACK_POE.choices[seen?.correct ?? -1]).toEqual({ kind: 'direction', dir: 'same' });
  });
});
