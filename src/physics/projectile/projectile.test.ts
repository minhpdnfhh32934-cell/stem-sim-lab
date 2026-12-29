import { pickTex } from '@/core/data/dataset';
import { describe, expect, it } from 'vitest';
import { EngineRunner, isRunnerError } from '@/core/sim/runner';
import { projectile } from './analytic';
import { PS, ProjectileEngine } from './engine';
import {
  droneDrop,
  freeFall,
  horizontalProjectile,
  numericCheck,
  obliqueProjectile,
  shotPut,
  tableEdge,
} from './scenes';
import { compareCheck } from '../tolerance';

const deg = (d: number) => (d * Math.PI) / 180;

describe('projectile — closed form', () => {
  it('a throw to the left has a range, never a negative one', () => {
    const s = horizontalProjectile.solve(
      { ...horizontalProjectile.defaults, v0: -15, h0: 45, g: 9.81 },
      'vi',
    );
    const range = s.answers.find((a) => a.id === 'range');
    expect(range?.value).toBeCloseTo(45.434, 2);
    expect(compareCheck(range?.value ?? 0, range?.check ?? NaN).agrees).toBe(true);
  });

  it('textbook horizontal throw: h = 45 m, v0 = 10 m/s, g = 10 → t = 3 s, L = 30 m', () => {
    const r = projectile({ v0: 10, angle: 0, h0: 45, g: 10 });
    expect(r.flightTime).toBeCloseTo(3, 12);
    expect(r.range).toBeCloseTo(30, 12);
    expect(r.impactSpeed).toBeCloseTo(Math.sqrt(100 + 900), 12);
  });

  it('free fall from 20 m with g = 10 → t = 2 s, v = 20 m/s', () => {
    const r = projectile({ v0: 0, angle: -Math.PI / 2, h0: 20, g: 10 });
    expect(r.flightTime).toBeCloseTo(2, 12);
    expect(r.impactSpeed).toBeCloseTo(20, 12);
  });

  it('ground-level launch: range = v0² sin 2α / g and 45° is optimal', () => {
    const g = 9.81;
    const r45 = projectile({ v0: 20, angle: deg(45), h0: 0, g });
    expect(r45.range).toBeCloseTo((20 * 20) / g, 10);
    const r30 = projectile({ v0: 20, angle: deg(30), h0: 0, g });
    const r60 = projectile({ v0: 20, angle: deg(60), h0: 0, g });
    expect(r30.range).toBeCloseTo(r60.range, 10); // complementary angles
    expect(r45.range).toBeGreaterThan(r30.range);
  });

  it.each([
    [15, 30, 20],
    [25, 60, 0],
    [8, -20, 30],
    [0, 0, 12],
  ])('matches Dormand–Prince integration (v0=%d, α=%d°, h0=%d)', (v0, a, h0) => {
    const inp = { v0, angle: deg(a), h0, g: 9.81 };
    const r = projectile(inp);
    const n = numericCheck(inp);
    expect(n.flightTime).toBeCloseTo(r.flightTime, 9);
    expect(n.range).toBeCloseTo(r.range, 8);
    expect(n.maxHeight).toBeCloseTo(r.maxHeight, 8);
    expect(n.impactSpeed).toBeCloseTo(r.impactSpeed, 8);
  });
});

describe('projectile engine', () => {
  it('lands exactly where the analytic solution says (not just within Δt)', () => {
    const p = { v0: 15, angle: deg(30), h0: 20, g: 9.81 };
    const engine = new ProjectileEngine();
    engine.reset(p);
    const runner = new EngineRunner(engine, 1000);
    let f;
    for (let i = 0; i < 400 && !engine.finished(); i++) f = runner.frame(1 / 60, 1);
    if (!f || isRunnerError(f)) throw new Error('no frame');
    const r = projectile(p);
    expect(engine.finished()).toBe(true);
    expect(engine.time()).toBeCloseTo(r.flightTime, 10);
    expect(f.curr[PS.x]).toBeCloseTo(r.range, 9);
    expect(f.curr[PS.y]).toBe(0);
    expect(f.stats.maxRelDrift).toBeLessThan(1e-12);
  });

  it('dragging marks an intervention and throwing keeps the drag velocity', () => {
    const engine = new ProjectileEngine();
    engine.reset({ v0: 0, angle: 0, h0: 5, g: 9.81 });
    expect(engine.input({ kind: 'dragStart', body: 0, x: 0, y: 5 })).toBe(true);
    for (let i = 0; i < 60; i++) {
      engine.input({ kind: 'dragMove', body: 0, x: i * 0.05, y: 5 });
      engine.step();
    }
    engine.input({ kind: 'dragEnd', body: 0 });
    const s = new Float64Array(7);
    engine.readState(s);
    expect(s[PS.vx]).toBeGreaterThan(1); // moving right with the pointer
    expect(s[PS.y]).toBeGreaterThan(4.5); // held up while dragged
  });
});

describe('projectile scenes', () => {
  it('each scene produces a solution whose answers agree with the numeric check', () => {
    for (const scene of [obliqueProjectile, horizontalProjectile, droneDrop, tableEdge, freeFall]) {
      const sol = scene.solve(scene.defaults, 'vi');
      expect(sol.answers.length).toBeGreaterThan(1);
      for (const a of sol.answers) {
        if (a.check === undefined) continue;
        expect(compareCheck(a.value, a.check).agrees).toBe(true);
      }
      const card = scene.scienceCard(scene.defaults);
      expect(card.confidence).toBe(scene.id === 'droneDrop' ? 'approx' : 'exact');
      expect(card.sources.length).toBeGreaterThan(0);
    }
  });

  it('free fall maps a signed v0 onto an upward/downward launch', () => {
    const up = freeFall.engineParams!({ h0: 0, v0: 10, g: 10, m: 1 });
    expect(up.angle).toBeCloseTo(Math.PI / 2, 12);
    const sol = freeFall.solve({ h0: 0, v0: 10, g: 10, m: 1 }, 'vi');
    expect(sol.answers.find((a) => a.id === 'time_of_flight')!.value).toBeCloseTo(2, 12);
    expect(sol.answers.find((a) => a.id === 'max_height')!.value).toBeCloseTo(5, 12);
  });

  it('horizontal throw refuses h₀ = 0', () => {
    expect(horizontalProjectile.validate!({ v0: 5, h0: 0, g: 9.81, m: 1 })).toHaveLength(1);
  });
});

describe('a launch from the ground with no upward velocity', () => {
  it('oblique: angle ≤ 0 from h0 = 0 is rejected (it lands at once)', () => {
    const p = { ...obliqueProjectile.defaults, v0: 15, angle: deg(-30), h0: 0 };
    expect(obliqueProjectile.validate?.(p).length).toBeGreaterThan(0);
    expect(obliqueProjectile.validate?.({ ...p, angle: 0 }).length).toBeGreaterThan(0);
    expect(obliqueProjectile.validate?.(obliqueProjectile.defaults)).toEqual([]);
    expect(obliqueProjectile.validate?.({ ...p, h0: 2 })).toEqual([]);
  });

  it('free fall: h0 = 0 with v0 ≤ 0 is rejected; thrown up from the ground is fine', () => {
    const p = { ...freeFall.defaults, h0: 0, v0: 0 };
    expect(freeFall.validate?.(p).length).toBeGreaterThan(0);
    expect(freeFall.validate?.({ ...p, v0: -3 }).length).toBeGreaterThan(0);
    expect(freeFall.validate?.({ ...p, v0: 5 })).toEqual([]);
    expect(freeFall.validate?.(freeFall.defaults)).toEqual([]);
  });

  it('the card never claims agreement with an infinite or large deviation', () => {
    for (const card of [
      obliqueProjectile.scienceCard({ ...obliqueProjectile.defaults, angle: deg(-30), h0: 0 }),
      freeFall.scienceCard({ ...freeFall.defaults, h0: 0, v0: 0 }),
    ]) {
      expect(card.confidenceNote?.en ?? '').not.toMatch(/Infinity|NaN/);
      expect(card.confidence).not.toBe('exact');
    }
    expect(obliqueProjectile.scienceCard(obliqueProjectile.defaults).confidence).toBe('exact');
  });

  it('each card shows its own equations and writes the deviation the way a learner does', () => {
    const tex = (s: typeof freeFall) =>
      s.scienceCard(s.defaults).equations.map((e) => pickTex(e.tex, 'vi'));
    // A horizontal or vertical throw has no launch angle to show (α = 0 or ±90°).
    for (const s of [horizontalProjectile, freeFall]) expect(tex(s).join(' ')).not.toMatch(/alpha/);
    expect(tex(obliqueProjectile).join(' ')).toMatch(/alpha/);
    expect(tex(horizontalProjectile)).toContain('x = v_0\\, t');
    expect(tex(freeFall).join(' ')).not.toMatch(/(^|[^_])x =/);
    for (const s of [freeFall, horizontalProjectile, obliqueProjectile]) {
      const note = s.scienceCard(s.defaults).confidenceNote;
      // "5·10⁻¹⁶" or "0", never the machine's "4.6e-16" / "0.0e+0".
      expect(note?.vi).not.toMatch(/\de[+-]\d/);
      expect(note?.en).not.toMatch(/\de[+-]\d/);
      expect(note?.vi).toMatch(/sai lệch tương đối (0|\d·10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)\)/);
    }
  });
});

describe('projectile drag cards', () => {
  it('labels live drag estimates as current settings for each throw illustration', () => {
    for (const scene of [shotPut, droneDrop, tableEdge]) {
      const params = { ...scene.defaults, v0: (scene.defaults.v0 ?? 0) + 1 };
      const validity = scene.scienceCard(params).validity;
      const defaultValidity = scene.scienceCard(scene.defaults).validity;
      expect(validity?.vi, scene.id).toMatch(/giá trị (đang đặt|hiện tại)/);
      expect(validity?.en, scene.id).toMatch(/current settings/i);
      expect(validity?.en, scene.id).not.toMatch(/defaults/i);
      expect(validity?.en, scene.id).not.toBe(defaultValidity?.en);
    }
  });
});
