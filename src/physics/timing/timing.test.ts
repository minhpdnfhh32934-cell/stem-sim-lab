import { describe, expect, it } from 'vitest';
import { translate } from '@/app/i18n';
import { pickTex } from '@/core/data/dataset';
import { EngineRunner, isRunnerError } from '@/core/sim/runner';
import { PS, ProjectileEngine } from '../projectile/engine';
import { numericCheck } from '../projectile/scenes';
import { sliderEnds, sliderSweep } from '../testing';
import type { PhysicsScene } from '../types';
import { fmtReading } from './draw';
import {
  RULER,
  STAND,
  beamBroken,
  elapsed,
  fallTime,
  gateHeight,
  markSteps,
  measure,
  rulerFallen,
  timerReading,
  toDivision,
} from './model';
import { gravityTiming, reactionRuler } from './scenes';

/** Runs the scene's engine to its end; `see` gets the state and the engine's time at every step. */
function run(
  scene: PhysicsScene,
  p: Record<string, number>,
  see?: (state: Float64Array, t: number) => void,
): { t: number; state: Float64Array; drift: number } {
  const engine = new ProjectileEngine();
  engine.reset(scene.engineParams?.(p) ?? p);
  const runner = new EngineRunner(engine, 1000);
  const state = new Float64Array(engine.stateSize);
  let drift = 0;
  for (let i = 0; i < 2000 && !engine.finished(); i++) {
    const f = runner.frame(engine.dt, 1);
    if (isRunnerError(f)) throw new Error('engine error');
    drift = f.stats.maxRelDrift;
    engine.readState(state);
    see?.(state, engine.time());
  }
  expect(engine.finished()).toBe(true);
  return { t: engine.time(), state, drift };
}

const answer = (scene: PhysicsScene, p: Record<string, number>, id: string) =>
  scene.solve(p, 'vi').answers.find((a) => a.id === id)?.value ?? NaN;

describe('g by light gate and timer', () => {
  it('s = 0.8 m, g = 9.81: t = 0.40386 s; the 0.001 s timer gives 9.80, the 0.01 s timer 10.0', () => {
    const fine = measure(0.8, 9.81, 0.001);
    expect(fine.t).toBeCloseTo(0.40386, 5);
    expect(fine.reading).toBe(0.404);
    expect(fine.gRead).toBeCloseTo(9.803, 3);
    const coarse = measure(0.8, 9.81, 0.01);
    expect(coarse.reading).toBe(0.4);
    expect(coarse.gRead).toBeCloseTo(10, 12);
    expect(coarse.deviation).toBeCloseTo(0.01937, 5);
    // A display shows every digit of its division.
    expect(fmtReading('vi', 0.4, 0.01)).toBe('0,40 s');
    // Half a division is rounded up, whatever round-off made of it (12.499999999999998).
    expect(toDivision(0.0125, 0.001)).toBe(0.013);
    expect(fmtReading('en', 0.4, 0.001)).toBe('0.400 s');
  });

  it('a reading that is exactly right leaves no round-off in the deviation', () => {
    expect(measure(0.8, 10, 0.01).deviation).toBe(0);
  });

  it('the timer counts with the fall and stops at the gate', () => {
    const at = (t: number) => timerReading(t, 0.8, 9.81, 0.001);
    expect([0, 0.1004, 0.1006, 0.4, 0.5, 9].map(at)).toEqual([0, 0.1, 0.101, 0.4, 0.404, 0.404]);
  });

  it('closed form = Dormand–Prince; |g′/g − 1| never passes the bound of the division', () => {
    for (const p of [...sliderSweep(gravityTiming, 400, 7), ...sliderEnds(gravityTiming)]) {
      const { s = 0, g = 0, tau = 0 } = p;
      expect(gravityTiming.validate?.(p)).toEqual([]);
      const n = numericCheck({ v0: 0, angle: 0, h0: s, g });
      const m = measure(s, g, tau);
      expect(Math.abs(n.flightTime / m.t - 1)).toBeLessThan(1e-9);
      expect(Math.abs(n.impactSpeed / m.v - 1)).toBeLessThan(1e-9);
      expect(Math.abs(m.reading - m.t)).toBeLessThanOrEqual(tau / 2 + 1e-12);
      expect(Math.abs(m.deviation)).toBeLessThanOrEqual(m.maxDeviation + 1e-12);
    }
  });

  it('the engine follows the model: height, time and the beam at every step', () => {
    for (const s of [0.05, 0.37, 0.8, 0.9]) {
      const p = { ...gravityTiming.defaults, s };
      const tGate = fallTime(s, 9.81);
      let broken = 0;
      const end = run(gravityTiming, p, (state, t) => {
        const y = state[PS.y] ?? 0;
        expect(y).toBeCloseTo(STAND.release - (9.81 * t * t) / 2, 12);
        expect(elapsed(state, 9.81)).toBeCloseTo(t, 12);
        // Past the gate by the clock is past the gate in the picture.
        if (Math.abs(t - tGate) > 1e-9) expect(y <= gateHeight(s)).toBe(t > tGate);
        if (beamBroken(y, s)) broken++;
      });
      expect(broken).toBeGreaterThan(0);
      expect(end.drift).toBeLessThan(1e-12);
      // It lands in the box, after the gate.
      expect(end.state[PS.y]).toBe(0);
      expect(end.t).toBeCloseTo(fallTime(STAND.release, 9.81), 12);
      expect(end.t).toBeGreaterThan(tGate);
    }
  });

  it('the gate is dragged along the ruler, to a centimetre mark inside its range', () => {
    const gate = gravityTiming.bodies.find((b) => b.id === 'gate');
    const to = (y: number) => gate?.dragTo?.(0.3, y, gravityTiming.defaults, {}).s;
    expect(to(0.4)).toBe(0.6);
    expect(to(0.2532)).toBe(0.75);
    expect(to(5)).toBe(STAND.sMin);
    expect(to(-5)).toBe(STAND.sMax);
    expect(gate?.position(new Float64Array(7), { s: 0.6 }).y).toBeCloseTo(0.4, 12);
    expect(gravityTiming.validate?.({ ...gravityTiming.defaults, s: 2 })).toHaveLength(1);
  });

  it('a division the timer does not have (a damaged file) is refused, and never throws', () => {
    for (const tau of [0, -0.01, 0.005, NaN]) {
      const errors = gravityTiming.validate?.({ ...gravityTiming.defaults, tau }) ?? [];
      expect(errors.map((e) => e.vi)).toEqual([
        'Đồng hồ chỉ có độ chia 0,001 s hoặc 0,01 s. Hãy chọn một trong hai.',
      ]);
      expect(() => fmtReading('vi', timerReading(0.1, 0.8, 9.81, tau), tau)).not.toThrow();
    }
    for (const tau of [0.001, 0.01])
      expect(gravityTiming.validate?.({ ...gravityTiming.defaults, tau })).toEqual([]);
  });

  it('s against t² is a straight line of slope g/2; the reading draws slope g′/2', () => {
    const graph = gravityTiming.graphs.find((x) => x.id === 'square');
    const p = { ...gravityTiming.defaults, tau: 0.01 };
    run(gravityTiming, p, (state) => {
      const x = graph?.x?.value(state, p) ?? NaN;
      expect(graph?.series[0]?.value(state, p)).toBeCloseTo((9.81 / 2) * x, 12);
    });
    const [x, y] = graph?.guides?.(p)[0]?.points[1] ?? [NaN, NaN];
    expect((2 * y) / x).toBeCloseTo(answer(gravityTiming, p, 'g_measured'), 12);
  });

  it('the steps show the reading with all its digits', () => {
    const tex = (locale: 'vi' | 'en', tau: number) =>
      gravityTiming
        .solve({ s: 0.8, g: 9.81, tau }, locale)
        .steps.map((x) => x.tex)
        .join(' ');
    expect(tex('vi', 0.01)).toContain("t' = 0{,}40\\,");
    expect(tex('en', 0.001)).toContain("t' = 0.404\\,");
  });
});

describe('falling ruler', () => {
  it('20 cm is 0.2019 s; the run ends as the mark d reaches the fingers', () => {
    expect(answer(reactionRuler, { d: 0.2, g: 9.81 }, 'reaction_time')).toBeCloseTo(0.20193, 5);
    for (const d of [0.01, 0.2, 0.5]) {
      const p = { d, g: 9.81 };
      const end = run(reactionRuler, p, (state, t) => {
        expect(rulerFallen(state, d)).toBeCloseTo((9.81 * t * t) / 2, 12);
      });
      expect(rulerFallen(end.state, d)).toBe(d);
      expect(end.t).toBeCloseTo(answer(reactionRuler, p, 'reaction_time'), 12);
      expect(elapsed(end.state, 9.81)).toBeCloseTo(end.t, 12);
    }
  });

  it('the mark is dragged to the nearest half centimetre, on the ruler', () => {
    const mark = reactionRuler.bodies.find((b) => b.id === 'mark');
    const to = (y: number) => mark?.dragTo?.(0, y, reactionRuler.defaults, {}).d;
    expect(to(0.1512)).toBe(0.15);
    expect(to(0.1534)).toBe(0.155);
    expect(to(-1)).toBe(RULER.dMin);
    expect(to(1)).toBe(RULER.dMax);
    expect(reactionRuler.validate?.({ d: 0.7, g: 9.81 })).toHaveLength(1);
  });
});

describe('both', () => {
  it('at rest at the end of the run, the Inspector names the speed as the one just before', () => {
    for (const [scene, atEnd] of [
      [gravityTiming, 'Tốc độ ngay trước khi chạm đáy hộp'],
      [reactionRuler, 'Tốc độ ngay trước khi bị giữ lại'],
    ] as const) {
      const p = scene.defaults;
      const speed = (state: Float64Array) =>
        scene.bodies[0]?.properties?.(state, p).find((x) => x.symbol === 'v');
      const { state } = run(scene, p, (s) => {
        expect(speed(s)?.label.vi).toBe((s[PS.landed] ?? 0) > 0.5 ? atEnd : 'Tốc độ');
      });
      expect(speed(state)).toMatchObject({
        label: { vi: atEnd },
        value: Math.abs(state[PS.vy] ?? 0),
      });
    }
  });

  it('a search finds the light gate by both of its Vietnamese names', () => {
    const words = translate('vi', 'lessonSims.words.gravityTiming').split(', ');
    expect(words).toEqual(expect.arrayContaining(['cổng quang', 'cổng quang điện']));
  });

  it('cards wait for a teacher, and say that Bài 11 is known from the table of contents only', () => {
    for (const scene of [gravityTiming, reactionRuler])
      expect(scene.scienceCard(scene.defaults).reviewStatus).toBe('pending');
    const cited = gravityTiming.scienceCard(gravityTiming.defaults).sources;
    const lesson = (n: number) => cited.find((s) => s.id === `sgk-vl10-kntt-b${n}`)?.citation;
    expect(lesson(11)).toContain('tr. 47–48 (mới lấy tên bài và số trang từ mục lục');
    expect(lesson(10)).not.toContain('mục lục');
  });

  it('cards are exact with their own sources, and steps never write NaN', () => {
    for (const scene of [gravityTiming, reactionRuler]) {
      const card = scene.scienceCard(scene.defaults);
      expect(card.confidence).toBe('exact');
      expect(card.sources.length).toBeGreaterThan(2);
      for (const locale of ['vi', 'en'] as const) {
        const tex = [
          ...scene.solve(scene.defaults, locale).steps.map((s) => s.tex ?? ''),
          ...card.equations.map((e) => pickTex(e.tex, locale)),
        ];
        expect(tex.join(' ')).not.toMatch(/NaN|Infinity|undefined/);
      }
    }
  });

  it('ruler marks: every number sits on a tick, whatever the zoom', () => {
    for (let scale = 20; scale < 2000; scale *= 1.1) {
      const { tick, label } = markSteps(scale);
      expect(label % tick, String(scale)).toBe(0);
    }
  });
});
