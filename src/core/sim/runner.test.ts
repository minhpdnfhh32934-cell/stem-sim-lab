import { describe, expect, it } from 'vitest';
import { FixedStepClock } from './clock';
import { OscillatorEngine } from './demoEngine';
import type { SimulationEngine } from './engine';
import { EngineRunner, isRunnerError } from './runner';

describe('FixedStepClock', () => {
  it('produces whole steps and an interpolation factor', () => {
    const c = new FixedStepClock(0.01);
    const a = c.advance(0.025);
    expect(a.steps).toBe(2);
    expect(a.alpha).toBeCloseTo(0.5, 9);
    expect(c.advance(0.005).steps).toBe(1);
  });

  it('applies playback speed', () => {
    const c = new FixedStepClock(0.01);
    expect(c.advance(0.1, 0.1).steps).toBe(1);
    expect(c.advance(0.1, 4).steps).toBe(40);
  });
});

describe('EngineRunner', () => {
  const params = { mass: 2, k: 8, x0: 0.1, v0: 0 };

  it('runs the oscillator and matches x(t) = x0 cos(ωt)', () => {
    const runner = new EngineRunner(new OscillatorEngine(params), 1000);
    let frame;
    for (let i = 0; i < 120; i++) frame = runner.frame(1 / 60, 1);
    if (!frame || isRunnerError(frame)) throw new Error('unexpected');
    const omega = Math.sqrt(params.k / params.mass);
    expect(frame.t).toBeCloseTo(2, 9);
    expect(frame.curr[0]).toBeCloseTo(0.1 * Math.cos(omega * frame.t), 5);
    expect(frame.stats.maxRelDrift).toBeLessThan(1e-4);
    expect(frame.stats.intervened).toBe(false);
  });

  it('a late frame hands over the states it passed, as frequent as at 60 Hz', () => {
    for (const speed of [0.25, 1, 4]) {
      const engine = new OscillatorEngine(params);
      const runner = new EngineRunner(engine, 1000);
      const smooth = runner.frame(1 / 60, speed);
      if (isRunnerError(smooth)) throw new Error('unexpected');
      expect(smooth.between).toBeUndefined();
      const late = runner.frame(0.2, speed);
      if (isRunnerError(late)) throw new Error('unexpected');
      const times = [smooth.t, ...(late.between ?? []).map((s) => s.t), late.t];
      for (let i = 1; i < times.length; i++) {
        const gap = (times[i] ?? 0) - (times[i - 1] ?? 0);
        expect(gap).toBeGreaterThanOrEqual(speed / 60 - 1e-9);
        expect(gap).toBeLessThan((2 * speed) / 60 + engine.dt);
      }
      // Each one is the engine's own state, not a point on a straight line.
      const omega = Math.sqrt(params.k / params.mass);
      for (const s of late.between ?? [])
        expect(s.state[0]).toBeCloseTo(0.1 * Math.cos(omega * s.t), 5);
    }
  });

  it('reports the time represented by its interpolated state', () => {
    const engine = new OscillatorEngine(params);
    const runner = new EngineRunner(engine, 1000);
    const frame = runner.frame(1 / 96, 1);
    if (isRunnerError(frame)) throw new Error('unexpected');
    expect(frame.alpha).toBeCloseTo(0.5, 9);
    expect(frame.renderTime).toBeCloseTo(frame.t - (1 - frame.alpha) * engine.dt, 12);
  });

  it('never draws a time before the start or before a seek (prev is curr there)', () => {
    const engine = new OscillatorEngine(params);
    const runner = new EngineRunner(engine, 1000);
    // Less than one step: no step taken, prev and curr are both the t = 0 state.
    const start = runner.frame(engine.dt / 2, 1);
    if (isRunnerError(start)) throw new Error('unexpected');
    expect(start.stats.steps).toBe(0);
    expect(start.renderTime).toBe(0);
    const state = Float64Array.from(start.curr);
    runner.seek(state, 0.5);
    const after = runner.frame(engine.dt / 2, 1);
    if (isRunnerError(after)) throw new Error('unexpected');
    expect(after.stats.steps).toBe(0);
    expect(after.renderTime).toBeCloseTo(0.5, 12);
  });

  it('playing on from a pause never draws a state older than the paused one', () => {
    const engine = new OscillatorEngine(params);
    const runner = new EngineRunner(engine, 1000);
    runner.frame(engine.dt * 3.5, 1);
    const paused = runner.frame(0, 1, true);
    if (isRunnerError(paused)) throw new Error('unexpected');
    expect(paused.renderTime).toBe(paused.t);
    for (const seconds of [0, engine.dt / 4]) {
      const next = runner.frame(seconds, 1);
      if (isRunnerError(next)) throw new Error('unexpected');
      expect(next.stats.steps).toBe(0);
      expect(next.renderTime).toBe(paused.t);
      expect(next.prev).toEqual(paused.curr);
    }
  });

  it('recovers from NaN by restoring the last valid state', () => {
    const engine = new OscillatorEngine(params);
    const runner = new EngineRunner(engine, 1000);
    runner.frame(0.1, 1);
    const good = (runner.frame(0, 1) as { curr: Float64Array }).curr[0];
    // Sabotage: next step produces NaN.
    const original = engine.step.bind(engine);
    engine.step = () => {
      original();
      engine.writeState(Float64Array.from([Number.NaN, 0]), engine.time());
    };
    const out = runner.frame(0.1, 1);
    expect(isRunnerError(out) && out.code).toBe('nonFinite');
    const s = new Float64Array(2);
    engine.readState(s);
    expect(s[0]).toBe(good);
  });

  it('pauses without advancing time', () => {
    const runner = new EngineRunner(new OscillatorEngine(params));
    const f = runner.frame(0.5, 1, true);
    expect(!isRunnerError(f) && f.t).toBe(0);
  });

  it('slows down honestly when the frame budget is exceeded', () => {
    const slow: SimulationEngine = Object.assign(new OscillatorEngine(params), {
      step(this: OscillatorEngine) {
        const end = performance.now() + 2;
        while (performance.now() < end) {
          /* busy */
        }
        OscillatorEngine.prototype.step.call(this);
      },
    });
    const runner = new EngineRunner(slow, 5);
    const f = runner.frame(0.1, 1);
    if (isRunnerError(f)) throw new Error('unexpected');
    expect(f.stats.throttled).toBe(true);
    expect(f.stats.effectiveSpeed).toBeLessThan(1);
  });

  it('reports real-time speed on high-refresh screens (no false slow motion)', () => {
    // Wide budget: this checks the clock, not wall-clock time (a slow CI frame went over 8 ms).
    const runner = new EngineRunner(new OscillatorEngine(params), 1000);
    let steps = 0;
    for (let i = 0; i < 144; i++) {
      const f = runner.frame(1 / 144, 1);
      if (isRunnerError(f)) throw new Error('unexpected');
      expect(f.stats.throttled).toBe(false);
      expect(f.stats.effectiveSpeed).toBe(1);
      steps += f.stats.steps;
    }
    // One second of frames still simulates one second (240 steps of 1/240 s), give or take one.
    expect(Math.abs(steps - 240)).toBeLessThanOrEqual(1);
  });

  it('reaches ×1000 on every screen while the budget allows (#481)', () => {
    for (const hz of [60, 165]) {
      const runner = new EngineRunner(new OscillatorEngine(params), 10_000);
      let last;
      for (let i = 0; i < hz / 5; i++) last = runner.frame(1 / hz, 1000);
      if (!last || isRunnerError(last)) throw new Error('unexpected');
      expect(last.stats.throttled).toBe(false);
      expect(last.t).toBeCloseTo(200, 1);
    }
  });

  it('marks user intervention and drops the energy reference', () => {
    const engine: SimulationEngine = new OscillatorEngine(params);
    engine.input = () => true;
    const runner = new EngineRunner(engine);
    runner.input({ kind: 'dragEnd', body: 0 });
    const f = runner.frame(0.05, 1);
    expect(!isRunnerError(f) && f.stats.intervened).toBe(true);
  });
});
