import { describe, expect, it } from 'vitest';
import { dopri5 } from '@/core/ode/dopri5';
import { Camera } from '../render/camera';
import { vectorScale } from '../render/draw';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import type { Params } from '../types';
import {
  CS,
  CollisionEngine,
  approach,
  collisionInput,
  initialPositions,
  slideAt,
  slideDecel,
  type CollisionInput,
} from './engine';
import { collide, collideCM, contactTime, kinetic } from './model';
import { MAX_SLIDE, arrowRow, collisions, outcome, timeline, touchesAgain } from './scenes';

const x = (v: number) => ({ x: v, y: 0 });
const nx = { x: 1, y: 0 };

describe('collision model', () => {
  it('elastic head-on with equal masses exchanges velocities', () => {
    const r = collide(1, 1, x(3), x(0), nx, 1);
    expect(r.v1.x).toBeCloseTo(0, 14);
    expect(r.v2.x).toBeCloseTo(3, 14);
  });

  it('elastic 1D matches the textbook formulas and conserves p and K', () => {
    const [m1, m2, v1, v2] = [2, 1, 3, -1];
    const r = collide(m1, m2, x(v1), x(v2), nx, 1);
    expect(r.v1.x).toBeCloseTo(((m1 - m2) * v1 + 2 * m2 * v2) / (m1 + m2), 12);
    expect(r.v2.x).toBeCloseTo(((m2 - m1) * v2 + 2 * m1 * v1) / (m1 + m2), 12);
    expect(m1 * r.v1.x + m2 * r.v2.x).toBeCloseTo(m1 * v1 + m2 * v2, 12);
    expect(kinetic(m1, r.v1) + kinetic(m2, r.v2)).toBeCloseTo(
      kinetic(m1, x(v1)) + kinetic(m2, x(v2)),
      12,
    );
  });

  it('perfectly inelastic: common velocity and maximal KE loss', () => {
    const r = collide(2, 1, x(3), x(-1), nx, 0);
    expect(r.v1.x).toBeCloseTo(5 / 3, 12);
    expect(r.v2.x).toBeCloseTo(5 / 3, 12);
  });

  it('impulse and centre-of-mass derivations agree for oblique collisions', () => {
    const n = { x: Math.sqrt(1 - 0.16), y: 0.4 };
    for (const e of [1, 0.6]) {
      const a = collide(2, 1.3, { x: 2, y: 0.3 }, { x: -0.5, y: 0 }, n, e);
      const b = collideCM(2, 1.3, { x: 2, y: 0.3 }, { x: -0.5, y: 0 }, n, e);
      expect(a.v1.x).toBeCloseTo(b.v1.x, 12);
      expect(a.v2.y).toBeCloseTo(b.v2.y, 12);
    }
  });

  it('equal-mass elastic oblique collision: outgoing velocities are perpendicular', () => {
    const n = { x: Math.sqrt(1 - 0.25), y: 0.5 };
    const r = collide(1, 1, x(2), x(0), n, 1);
    expect(r.v1.x * r.v2.x + r.v1.y * r.v2.y).toBeCloseTo(0, 12);
  });

  it('contact time for approaching disks', () => {
    expect(contactTime({ x: 1, y: 0 }, { x: -2, y: 0 }, 0.2, 1)).toBeCloseTo(0.4, 12);
    expect(contactTime({ x: 1, y: 0 }, { x: 2, y: 0 }, 0.2, 1)).toBeNull();
  });
});

describe('collision engine', () => {
  it('reproduces the analytic post-collision velocities', () => {
    const p = { ...collisions.defaults, mode: 1, e: 0.8, mu: 0 };
    const e = new CollisionEngine();
    e.reset(p);
    for (let i = 0; i < 1200; i++) e.step();
    const s = new Float64Array(10);
    e.readState(s);
    const o = outcome(collisionInput(p));
    expect(s[CS.count]).toBe(1);
    expect(s[CS.vx1]).toBeCloseTo(o.after.v1.x, 12);
    expect(s[CS.vy2]).toBeCloseTo(o.after.v2.y, 12);
  });

  it('scene solution checks agree', () => {
    for (const mode of [0, 1]) {
      const sol = collisions.solve({ ...collisions.defaults, mode }, 'vi');
      for (const a of sol.answers)
        if (a.check !== undefined) expect(a.check).toBeCloseTo(a.value, 10);
    }
  });
});

describe('the lesson as it opens: a smooth table (#81)', () => {
  it('p = 5 kg·m/s and W_đ = 9,5 J stay the same from the first moment to the last', () => {
    const p = collisions.defaults;
    const { tEnd } = timeline(collisionInput(p));
    const e = new CollisionEngine();
    e.reset({ ...p, tEnd });
    const s = new Float64Array(10);
    const series = (id: string) =>
      collisions.graphs.flatMap((g) => g.series).find((x) => x.id === id);
    do {
      e.readState(s);
      expect(series('px')?.value(s, p)).toBeCloseTo(5, 12);
      expect(series('K')?.value(s, p)).toBeCloseTo(9.5, 12);
      e.step();
    } while (!e.finished());
    expect(s[CS.count]).toBe(1);
  });

  it('opens slowly enough to watch the hit, 0,3 s after the start', () => {
    expect(collisions.suggestedSpeed?.(collisions.defaults)).toBeCloseTo(0.25, 12);
    expect(collisions.suggestedSpeed?.({ ...collisions.defaults, v1: 0.2, v2: 0 })).toBe(1);
  });

  it('says how much kinetic energy the collision took', () => {
    const lost = (e: number) =>
      collisions.solve({ ...collisions.defaults, e }, 'vi').answers.find((a) => a.id === 'ke_lost');
    expect(Object.is(lost(1)?.value, 0)).toBe(true);
    // Sticking: K − (m₁ + m₂)V²/2 = 9,5 − 3·(5/3)²/2.
    expect(lost(0)?.value).toBeCloseTo(9.5 - 25 / 6, 12);
  });

  it('the two velocity arrows never share a row, nor cross the numbers on the balls', () => {
    for (const b of [0, 0.4, -0.4])
      for (const scale of [20, 100, 400]) {
        const q = collisionInput({ ...collisions.defaults, mode: 1, b });
        const [low, high] = [arrowRow(q, 0, scale), arrowRow(q, 1, scale)];
        expect(low * high).toBeLessThan(0);
        // Ball 2 is pushed to the side of b: its arrow is on that side.
        expect(Math.sign(high)).toBe(b < 0 ? -1 : 1);
        for (const [i, row] of [low, high].entries())
          expect(Math.abs(row)).toBeGreaterThan((i ? q.r2 : q.r1) + 9 / scale);
      }
  });
});

describe('the picture', () => {
  it.each([
    {},
    { v1: 3, v2: -1, m1: 5, m2: 0.5 },
    { v1: 0.2, v2: -0.2 },
    { mode: 1, b: 0.6 },
    { mode: 1, b: -0.9, mu: 0.1 },
    { v1: 1, v2: 2 },
    { mu: 0.2, v1: 1, v2: 0.8 },
    { mu: 0.1, v1: 0.5, v2: 0.2 },
  ])('keeps every velocity arrow and its name on the stage: %o', (change) => {
    const p = { ...collisions.defaults, ...change };
    const cam = new Camera();
    cam.resize(808, 385);
    cam.fit(collisions.view(p), 48, 0, 0, 21, 4);
    const q = collisionInput(p);
    const { xMin, xMax } = cam.visible();
    const { u1, u2 } = approach(q);
    const fastest = Math.max(...[q.v1, q.v2, u1, u2].map(Math.abs), 0.1);
    const perSpeed = vectorScale(fastest, xMax - xMin, 0.12);
    const engine = new CollisionEngine();
    engine.reset(collisions.engineParams?.(p) ?? p);
    const s = new Float64Array(16);
    for (;;) {
      engine.readState(s);
      for (const i of [0, 4]) {
        const [x, y, vx, vy] = [s[i], s[i + 1], s[i + 2], s[i + 3]].map((v) => v ?? 0) as [
          number,
          number,
          number,
          number,
        ];
        const tip = cam.toScreen(x + vx * perSpeed, y + vy * perSpeed);
        expect(Math.min(tip.sx, 808 - tip.sx, tip.sy, 385 - tip.sy)).toBeGreaterThan(24);
      }
      if (engine.finished()) break;
      engine.step();
    }
  });
});

it('the view stays a picture of a few metres at every speed and friction', () => {
  for (const mode of [0, 1])
    for (const mu of [0, 0.01, 0.1, 0.2, 0.5])
      for (let v1 = -5; v1 <= 5; v1 += 0.5)
        for (let v2 = -5; v2 <= 5; v2 += 0.5) {
          const p = { ...collisions.defaults, mode, b: mode * 0.4, mu, v1, v2 };
          const { xMin, xMax, yMin, yMax } = collisions.view(p);
          const size = Math.max(xMax - xMin, yMax - yMin);
          expect(size, JSON.stringify({ mode, mu, v1, v2 })).toBeLessThan(400);
          expect(size).toBeGreaterThan(0);
        }
});

describe('the worked solution shows no rounding noise', () => {
  it('an elastic collision loses exactly 0 J, not 2,665·10⁻¹⁵ J', () => {
    const p = { ...collisions.defaults, mode: 0, m1: 2.5, v1: 2, m2: 1.6, v2: -0.6, e: 1 };
    const tex = collisions
      .solve(p, 'vi')
      .steps.map((s) => s.tex)
      .join(' ');
    expect(tex).toContain('\\Delta W_{\\text{đ}} = 0');
    expect(tex).not.toMatch(/10\^\{-1\d\}/);
  });

  it('two opposite momenta add up to exactly 0, as on the stage', () => {
    const p = { ...collisions.defaults, mode: 0, m1: 0.3, v1: 1, m2: 0.1, v2: -3 };
    const { steps, answers } = collisions.solve(p, 'vi');
    expect(steps.map((s) => s.tex).join(' ')).not.toMatch(/10\^\{-1\d\}/);
    const total = answers.find((a) => a.id === 'momentum');
    expect([total?.value, total?.check]).toEqual([0, 0]);
  });

  it.each([
    ['they stop dead', { e: 0, m1: 0.3, v1: 1, m2: 0.1, v2: -3 }],
    ['equal masses, the target at rest', { e: 1, m1: 0.1, v1: 0.2, m2: 0.1, v2: 0 }],
  ])('a body left at rest has exactly v = 0, on a smooth and a rough table: %s', (_n, change) => {
    for (const mu of [0, 0.1]) {
      const p = { ...collisions.defaults, mode: 0, mu, ...change };
      const { steps, answers } = collisions.solve(p, 'vi');
      expect(steps.map((s) => s.tex).join(' ')).not.toMatch(/10\^\{-[1-9]\d\}/);
      const at0 = ['v1x_after', ...(mu > 0 ? ['s1_stop', 't1_stop'] : [])];
      if (change.e === 0)
        at0.push('v2x_after', 'ke_after', ...(mu > 0 ? ['s2_stop', 't2_stop'] : []));
      for (const id of at0) {
        const a = answers.find((x) => x.id === id);
        expect([id, a?.value, a?.check ?? 0]).toEqual([id, 0, 0]);
      }
      // The stage reads the engine's velocities.
      const e = new CollisionEngine();
      e.reset({ ...p, tEnd: timeline(collisionInput(p)).tEnd });
      while (!e.finished()) e.step();
      const s = new Float64Array(e.stateSize);
      e.readState(s);
      expect(s[CS.count]).toBe(1);
      expect(s[CS.vx1]).toBe(0);
    }
  });

  it('a real energy loss is still shown', () => {
    const p = { ...collisions.defaults, mode: 0, m1: 2.5, v1: 2, m2: 1.6, v2: -0.6, e: 0.5 };
    const tex = collisions
      .solve(p, 'vi')
      .steps.map((s) => s.tex)
      .join(' ');
    expect(tex).not.toContain('\\Delta W_{\\text{đ}} = 0');
  });
});

/** Both disks' states at t from the closed form: slide to the contact, collide, slide on. */
function closedForm(q: CollisionInput, t: number) {
  const { p1, p2 } = initialPositions(q);
  const { tc, u1, u2 } = approach(q);
  const a = slideDecel(q);
  const before = (tau: number) => [
    slideAt(p1.x, p1.y, u1, 0, a, tau),
    slideAt(p2.x, p2.y, u2, 0, a, tau),
  ];
  if (tc === null || t <= tc) return before(t);
  const [c1, c2] = before(tc);
  const o = outcome(q);
  return [
    slideAt(c1?.x ?? 0, c1?.y ?? 0, o.after.v1.x, o.after.v1.y, a, t - tc),
    slideAt(c2?.x ?? 0, c2?.y ?? 0, o.after.v2.x, o.after.v2.y, a, t - tc),
  ];
}

const rough = { ...collisions.defaults, mu: 0.2 };
const ROUGH: [string, Params][] = [
  ['head-on, elastic', rough],
  ['head-on, the disks stick', { ...rough, e: 0 }],
  ['head-on, ball 2 at rest, e 0,6', { ...rough, v2: 0, e: 0.6, mu: 0.3 }],
  ['head-on, ball 1 catches ball 2', { ...rough, v1: 4, v2: 1.5, mu: 0.1 }],
  ['oblique, e 0,8', { ...rough, mode: 1, e: 0.8, b: -0.5 }],
  ['oblique, equal masses', { ...rough, mode: 1, m2: 2, v2: 0, b: 0.6 }],
];

describe('collisions on a rough table: the disks slow down and stop', () => {
  it('slideAt is the uniformly decelerated motion of DOPRI5, stopping once', () => {
    const [vx, vy, a] = [1.2, -0.5, 0.8];
    const T = Math.hypot(vx, vy) / a;
    const ode = (_t: number, y: Float64Array | number[], dy: Float64Array | number[]) => {
      const v = Math.hypot(y[2] ?? 0, y[3] ?? 0);
      dy[0] = y[2] ?? 0;
      dy[1] = y[3] ?? 0;
      dy[2] = (-a * (y[2] ?? 0)) / v;
      dy[3] = (-a * (y[3] ?? 0)) / v;
    };
    for (const f of [0.2, 0.6, 0.95]) {
      const r = dopri5(ode, [0.3, 0.1, vx, vy], 0, f * T, { rtol: 1e-12, atol: 1e-14 });
      const s = slideAt(0.3, 0.1, vx, vy, a, f * T);
      expect(s.x).toBeCloseTo(r.y[0] ?? 0, 10);
      expect(s.y).toBeCloseTo(r.y[1] ?? 0, 10);
      expect(s.vx).toBeCloseTo(r.y[2] ?? 0, 10);
    }
    const end = slideAt(0.3, 0.1, vx, vy, a, 3 * T);
    expect([end.vx, end.vy]).toEqual([0, 0]);
    expect(Math.hypot(end.x - 0.3, end.y - 0.1)).toBeCloseTo((vx * vx + vy * vy) / (2 * a), 12);
  });

  it.each(ROUGH)('%s: the disks touch at tc with exactly v₁ and v₂, not before', (_n, p) => {
    const q = collisionInput(p);
    const { tc } = approach(q);
    expect(tc).not.toBeNull();
    const R = q.r1 + q.r2;
    const [c1, c2] = closedForm(q, tc ?? 0);
    expect(c1?.vx).toBeCloseTo(q.v1, 12);
    expect(c2?.vx).toBeCloseTo(q.v2, 12);
    expect(Math.hypot((c2?.x ?? 0) - (c1?.x ?? 0), (c2?.y ?? 0) - (c1?.y ?? 0))).toBeCloseTo(R, 12);
    for (const f of [0, 0.5, 0.99]) {
      const [b1, b2] = closedForm(q, f * (tc ?? 0));
      expect(Math.hypot((b2?.x ?? 0) - (b1?.x ?? 0), (b2?.y ?? 0) - (b1?.y ?? 0))).toBeGreaterThan(
        R,
      );
    }
  });

  it.each(ROUGH)('%s: the engine follows the closed form; both disks end at rest', (_n, p) => {
    const q = collisionInput(p);
    const e = new CollisionEngine();
    e.reset({ ...p, tEnd: timeline(q).tEnd });
    const s = new Float64Array(e.stateSize);
    let steps = 0;
    while (!e.finished()) {
      e.step();
      if (++steps % 24 !== 0) continue;
      e.readState(s);
      const [b1, b2] = closedForm(q, e.time());
      expect(s[CS.x1]).toBeCloseTo(b1?.x ?? 0, 9);
      expect(s[CS.y2]).toBeCloseTo(b2?.y ?? 0, 9);
      expect(s[CS.vx2]).toBeCloseTo(b2?.vx ?? 0, 9);
    }
    e.readState(s);
    expect(s[CS.count]).toBe(1);
    expect([s[CS.vx1], s[CS.vy1], s[CS.vx2], s[CS.vy2]]).toEqual([0, 0, 0, 0]);
    // Each disk rests the worked stopping distance away from where it touched.
    const answers = collisions.solve(p, 'vi').answers;
    const { tc } = approach(q);
    const [c1, c2] = closedForm(q, tc ?? 0);
    const dist = (i: 0 | 4, c: { x: number; y: number } | undefined) =>
      Math.hypot((s[i] ?? 0) - (c?.x ?? 0), (s[i + 1] ?? 0) - (c?.y ?? 0));
    expect(dist(0, c1)).toBeCloseTo(answers.find((a) => a.id === 's1_stop')?.value ?? -1, 9);
    expect(dist(4, c2)).toBeCloseTo(answers.find((a) => a.id === 's2_stop')?.value ?? -1, 9);
  });

  it('the run ends 0,6 s after the later stop, and at most MAX_SLIDE after the collision', () => {
    const q = collisionInput(rough);
    const { tc, tEnd } = timeline(q);
    const o = outcome(q);
    const T = Math.max(
      Math.hypot(o.after.v1.x, o.after.v1.y),
      Math.hypot(o.after.v2.x, o.after.v2.y),
    );
    expect(tEnd - (tc ?? 0)).toBeCloseTo(T / slideDecel(q) + 0.6, 12);
    const slow = collisionInput({ ...collisions.defaults, mu: 0.01 });
    expect(timeline(slow).tEnd - (timeline(slow).tc ?? 0)).toBe(MAX_SLIDE);
  });

  it('a second touch while sliding is simulated, and the solution leaves out the stopping distances', () => {
    // e tiny and ball 2 twenty times heavier: ball 1 bounces off weakly and slides back into it.
    const p = { ...collisions.defaults, mode: 1, e: 0.01, b: 0.2, m2: 20, v2: 0, mu: 0.5 };
    expect(touchesAgain(collisionInput(p))).toBe(true);
    const e = new CollisionEngine();
    e.reset({ ...p, tEnd: 30 });
    while (!e.finished()) e.step();
    const s = new Float64Array(e.stateSize);
    e.readState(s);
    expect(s[CS.count]).toBeGreaterThan(1);
    const sol = collisions.solve(p, 'vi');
    expect(sol.answers.some((a) => a.id.endsWith('_stop'))).toBe(false);
    expect(sol.notes?.some((n) => n.vi.includes('chạm nhau lần nữa'))).toBe(true);
    // The worked cases above never touch twice.
    for (const [, q] of ROUGH) expect(touchesAgain(collisionInput(q))).toBe(false);
  });

  it('μ = 0: the smooth table of before (uniform motion, 1.5 s after the collision)', () => {
    const p = { ...collisions.defaults, mu: 0 };
    const q = collisionInput(p);
    const { tc, u1, u2 } = approach(q);
    expect([u1, u2]).toEqual([q.v1, q.v2]);
    expect(tc).toBeCloseTo(0.3, 12);
    expect(timeline(q).tEnd).toBeCloseTo((tc ?? 0) + 1.5, 12);
    expect(collisions.solve(p, 'vi').answers.some((a) => a.id.endsWith('_stop'))).toBe(false);
    expect(collisions.scienceCard(p).sources).toHaveLength(3);
  });

  it('every cross-check agrees, at the slider ends and over a sweep', () => {
    const sets = [...sliderEnds(collisions), ...sliderSweep(collisions, 200, 77)];
    const misses = sets.map((p) => checkMisses(collisions, p)).filter((m) => m.length > 0);
    expect(misses).toEqual([]);
  });

  it('Science Card: the friction law and the textbook friction lesson only on a rough table', () => {
    const card = collisions.scienceCard(rough);
    expect(card.equations).toHaveLength(4);
    expect(card.sources).toHaveLength(4);
    expect(card.confidence).toBe('exact');
    expect(collisions.scienceCard(collisions.defaults).equations).toHaveLength(2);
  });
});

describe('values past the sliders', () => {
  const refused = (p: Params) => collisions.validate?.({ ...collisions.defaults, ...p }) ?? [];

  it('a restitution above 1 or disks that pass each other are refused, never cut silently', () => {
    for (const p of [{ e: 1.5 }, { e: 80 }, { mode: 1, b: 1 }, { mode: 1, b: -1.2 }])
      expect(refused(p), JSON.stringify(p)).toHaveLength(1);
  });

  it('what is accepted runs as it is', () => {
    for (const b of [-0.99, 0.97, 0.99]) {
      expect(refused({ mode: 1, b })).toEqual([]);
      expect(collisionInput({ ...collisions.defaults, mode: 1, b }).b).toBe(b);
    }
    // Head-on, the offset is not used.
    expect(refused({ mode: 0, b: 1.2 })).toEqual([]);
  });
});

describe('two hands hold the two disks', () => {
  const run = (params: Params, to: [number, number]) => {
    const engine = new CollisionEngine();
    engine.reset(params);
    const s = new Float64Array(10);
    engine.input({ kind: 'dragStart', body: 0, x: to[0], y: 0 });
    engine.input({ kind: 'dragStart', body: 1, x: to[1], y: 0 });
    for (let i = 0; i < 480; i++) {
      engine.step();
      engine.readState(s);
      expect(s.every(Number.isFinite)).toBe(true);
    }
    return { engine, s };
  };

  it('each disk comes to its own hand; letting one go leaves the other held', () => {
    // Friction can hold a disk a few millimetres from the hand: μg/ω².
    const { engine, s } = run({ ...rough, v1: 0, v2: 0 }, [-2, 2]);
    expect(s[CS.x1]).toBeCloseTo(-2, 2);
    expect(s[CS.x2]).toBeCloseTo(2, 2);
    engine.input({ kind: 'dragEnd', body: 0 });
    expect(engine.input({ kind: 'dragMove', body: 0, x: 0, y: 0 })).toBe(false);
    expect(engine.input({ kind: 'dragMove', body: 1, x: 3, y: 0 })).toBe(true);
    for (let i = 0; i < 480; i++) engine.step();
    engine.readState(s);
    expect(s[CS.x1]).toBeCloseTo(-2, 2);
    expect(s[CS.x2]).toBeCloseTo(3, 2);
    expect(engine.finished()).toBe(false);
    engine.input({ kind: 'dragEnd', body: 1 });
  });

  it.each([1, 0.5, 0])('pressed together (e = %s) they stay bounded and do not overlap', (e) => {
    const params = { ...rough, v1: 0, v2: 0, e };
    const { s } = run(params, [1, -1]);
    const q = collisionInput(params);
    expect(Math.abs(s[CS.x1] ?? 0)).toBeLessThan(5);
    expect((s[CS.x2] ?? 0) - (s[CS.x1] ?? 0)).toBeGreaterThan(0.98 * (q.r1 + q.r2));
  });

  it('two stuck disks pulled apart equally do not drift', () => {
    const engine = new CollisionEngine();
    engine.reset({ ...collisions.defaults, m1: 1, m2: 1, v1: 1, v2: -1, e: 0, mu: 0 });
    const s = new Float64Array(10);
    for (let i = 0; i < 2000 && (s[CS.stuck] ?? 0) < 0.5; i++) {
      engine.step();
      engine.readState(s);
    }
    expect(s[CS.stuck]).toBe(1);
    const [x1, x2] = [s[CS.x1] ?? 0, s[CS.x2] ?? 0];
    engine.input({ kind: 'dragStart', body: 0, x: x1 - 0.3, y: 0 });
    engine.input({ kind: 'dragStart', body: 1, x: x2 + 0.3, y: 0 });
    for (let i = 0; i < 240; i++) engine.step();
    engine.readState(s);
    expect(s[CS.x1]).toBeCloseTo(x1, 9);
    expect(s[CS.vx1]).toBeCloseTo(0, 9);
  });
});
