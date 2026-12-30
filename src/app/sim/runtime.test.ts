import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngine } from '@/core/sim/engine';
import { EngineRunner, isRunnerError, type Frame } from '@/core/sim/runner';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { endlessTracks } from './compare';
import { useRunLog } from './runLog';
import { InProcessHost, type SimulationHost } from '@/workers/host';
import type { FromWorker, ToWorker } from '@/workers/protocol';
import { IS } from '@/physics/incline/engine';
import { ProjectileEngine, PS } from '@/physics/projectile/engine';
import { solveFallMarker } from '@/physics/projectile/fallMarker/model';
import { FALL_MARKER_HEIGHT } from '@/physics/projectile/fallMarker/variants';
import { solveTwinDrop } from '@/physics/projectile/twinDrop/model';
import { TwinDropEngine } from '@/physics/projectile/twinDrop/engine';
import { TL } from '@/physics/thirdlaw/engine';
import type { Params } from '@/physics/types';
import { sim } from './runtime';
import { useSimStore } from './simStore';

/** Plays the open simulation for about `seconds` of simulated time (speed 1). */
function play(seconds: number): void {
  useWorkspaceStore.setState({ speed: 1 });
  if (!useWorkspaceStore.getState().playing) sim.togglePlay();
  for (let i = 0; i < Math.ceil(seconds * 60); i++) sim.tick(1 / 60);
}

function playAtFour(): void {
  useWorkspaceStore.setState({ speed: 4 as never });
  if (!useWorkspaceStore.getState().playing) sim.togglePlay();
  for (let i = 0; i < 60 && useWorkspaceStore.getState().playing; i++) sim.tick(1 / 60);
}

function expectEngineState(
  actual: Float64Array | null,
  expected: Float64Array,
  flagIndices: number[],
): void {
  if (!actual) throw new Error('The replay did not produce a state');
  expect(actual).toHaveLength(expected.length);
  for (let i = 0; i < expected.length; i++) {
    if (flagIndices.includes(i)) expect(actual[i]).toBe(expected[i]);
    else expect(actual[i]).toBeCloseTo(expected[i] ?? Number.NaN, 12);
  }
}

afterEach(() => {
  sim.shutdown();
});

describe('values past a slider (a file, a problem)', () => {
  const given = (key: string, value: number, source: 'problem' | 'user', setUp: Params = {}) => ({
    params: { ...setUp, [key]: value },
    sources: { [key]: source },
  });

  it.each([
    ['newtonLaws', 'beta', -Math.PI / 6, {}], // a push 30° downwards
    ['hookeSpring', 'g', 0, {}],
    ['electricPotential', 'U', -50, {}],
    ['horizontalProjectile', 'v0', -15, {}], // thrown to the left
    ['pulley', 'theta', 0, { config: 2 }],
  ])('%s takes %s = %d as given', async (id, key, value, setUp) => {
    for (const source of ['problem', 'user'] as const) {
      await sim.open(id, given(key, value, source, setUp));
      const { error, params, sources, validation } = useSimStore.getState();
      expect([params[key], sources[key], error]).toEqual([value, source, null]);
      expect(validation).toEqual([]);
    }
  });

  it.each([
    ['freeFall', 'g', 0],
    ['obliqueProjectile', 'h0', -1],
    ['dcCircuit', 'R1', 0],
  ])('%s keeps %s = %d and says once why it cannot run', async (id, key, value) => {
    await sim.open(id, given(key, value, 'user'));
    const { error, params, sources, validation } = useSimStore.getState();
    expect([params[key], sources[key], error]).toEqual([value, 'user', null]);
    expect(validation).toHaveLength(1);
    sim.togglePlay();
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('a value past the slider, as real problems have, is kept', async () => {
    await sim.open('uniformMotion', { params: { xB: 120e3 }, sources: { xB: 'problem' } });
    expect(useSimStore.getState().params.xB).toBe(120e3);
    expect(useSimStore.getState().sources.xB).toBe('problem');
  });
});

describe('a fast orbit', () => {
  it.each([
    // 32 turns a second: the line between two steps passes 9 % inside the circle.
    ['uniformCircularMotion', { r: 0.1, v: 20 }, (x: number, y: number) => Math.hypot(x, y) - 0.1],
    // The ellipse about the Sun at one focus: r = a(1 − e²)/(1 + e·cos θ).
    [
      'keplerOrbit',
      { T: 0.05, e: 0.6 },
      (x: number, y: number) => {
        const r = Math.hypot(x, y);
        return r - 0.64 / (1 + (0.6 * x) / r);
      },
    ],
  ])('%s: the body and the end of its trail stay on the path', async (id, params, off) => {
    await sim.open(id, { params });
    useWorkspaceStore.setState({ speed: 1 });
    sim.togglePlay();
    let between = 0;
    for (let i = 0; i < 200; i++) {
      sim.tick(0.01875);
      const { scene, params: p } = useSimStore.getState();
      const [state, latest] = [sim.renderState, sim.latest];
      if (!scene?.trail || !state || !latest) throw new Error('nothing drawn');
      if (sim.renderTime < latest.t) between++;
      const { history, renderTime } = sim;
      const [track = []] = endlessTracks(history, scene, p, history.length, state, renderTime);
      expect(track.at(-1)).toEqual(scene.trail(state, p)[0]);
      for (const pt of track.slice(-3)) expect(Math.abs(off(pt.x, pt.y))).toBeLessThan(1e-12);
      // What the graphs and tables read stays the engine's own state.
      expect(history.states.at(-1)).toEqual(latest.curr);
    }
    expect(between).toBeGreaterThan(50);
    sim.togglePlay();
    sim.tick(0.01875);
    // Paused, picture and numbers are one state of the engine.
    expect(sim.renderTime).toBe(sim.latest?.t);
    expect(sim.renderState).toEqual(sim.latest?.curr);
  });
});

describe('changing g during a run', () => {
  it('names the g of Settings as a default, also in a scene whose own defaults leave it out', async () => {
    await sim.open('kiteBalance');
    expect(useSimStore.getState().params.g).toBe(useSettingsStore.getState().defaultGravity);
    expect(useSimStore.getState().sources.g).toBe('default');
  });

  it('restarts engines that cannot apply g live (pendulum), so the run never keeps the old g', async () => {
    await sim.open('simplePendulum', { params: { theta0: 0.1 } });
    play(1.2);
    expect(sim.latest?.t ?? 0).toBeGreaterThan(1);
    sim.setParam('g', 25);
    expect(useSimStore.getState().params.g).toBe(25);
    // A reset: back to t = 0 and paused, instead of silently running on with g = 9.81.
    expect(sim.latest?.t).toBe(0);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it.each(['springPendulum', 'inclinedPlane', 'pulley', 'energyConservation'])(
    '%s has no live g',
    async (topic) => {
      await sim.open(topic);
      expect(useSimStore.getState().scene?.params.find((d) => d.key === 'g')?.live).toBeFalsy();
    },
  );

  it('applies g live to a projectile and marks the run as intervened', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    const t = sim.latest?.t ?? 0;
    expect(t).toBeGreaterThan(0.4);
    sim.setParam('g', 20);
    play(0.2);
    expect(sim.latest?.t ?? 0).toBeGreaterThan(t);
    expect(useSimStore.getState().intervened).toBe(true);
  });
});

describe('history spacing follows the speed a frame really ran at (UI-22)', () => {
  /** Steps a paused run `n` times (one 1/240 s engine step each), whatever speed is chosen. */
  async function stepRows(speed: number, n: number): Promise<number> {
    await sim.open('springPendulum');
    useWorkspaceStore.setState({ speed: speed as never, playing: false });
    for (let i = 0; i < n; i++) {
      sim.step();
      sim.tick(1 / 60);
    }
    return sim.history.length;
  }

  it('Step records the same rows at ×4 and ×100 as at ×1', async () => {
    const one = await stepRows(1, 25);
    sim.shutdown();
    const four = await stepRows(4, 25);
    sim.shutdown();
    const hundred = await stepRows(100, 25);
    expect(one).toBeGreaterThanOrEqual(12);
    expect(four).toBe(one);
    expect(hundred).toBe(one);
  });

  it('a throttled frame records at the speed reached, not the one chosen', async () => {
    // ×10⁷ (40 million steps a second) is out of reach of the 8 ms a frame has.
    await sim.open('springPendulum');
    useWorkspaceStore.setState({ speed: 1e7 as never });
    if (!useWorkspaceStore.getState().playing) sim.togglePlay();
    let reached = 0;
    for (let i = 0; i < 12; i++) {
      sim.tick(1 / 60);
      reached = Math.max(reached, sim.latest?.stats.effectiveSpeed ?? 0);
    }
    const t = sim.latest?.t ?? 0;
    expect(reached).toBeGreaterThan(0);
    expect(reached).toBeLessThan(1e7);
    // Each throttled frame advances more than the 1/120 s × reached spacing: every frame is a row
    // (13 = start + 12). Spaced for the chosen speed (23 h) there would be hardly any.
    expect(sim.history.length).toBeGreaterThanOrEqual(12);
    expect(sim.history.length).toBeGreaterThan(t / (1e7 / 120) + 1);
  });
});

describe('parameters set by dragging (BodyDef.dragTo)', () => {
  it('sets several values at once, restarts the run and keeps the view', async () => {
    await sim.open('interference');
    play(0.5);
    const fit = useSimStore.getState().fitRequest;
    sim.setParams({ d1: 0.1, d2: 0.13 }, 'user', false);
    const s = useSimStore.getState();
    expect([s.params.d1, s.params.d2]).toEqual([0.1, 0.13]);
    expect([s.sources.d1, s.sources.d2]).toEqual(['user', 'user']);
    expect(s.fitRequest).toBe(fit);
    expect(s.intervened).toBe(false);
    expect(sim.latest?.t).toBe(0);
    // A slider change still frames the new view.
    sim.setParam('d', 0.2);
    expect(useSimStore.getState().fitRequest).toBe(fit + 1);
  });
});

describe('pausing', () => {
  it('shows the time the engine stopped at at once, not the last throttled UI update', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    sim.togglePlay();
    const t = sim.latest?.t ?? 0;
    expect(t).toBeGreaterThan(0.4);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    expect(useWorkspaceStore.getState().simTime).toBe(t);
  });

  it('a frame the worker ran past the pause is not shown: the time stays where it was paused', async () => {
    // Interference runs without end (#205 C1); the worker answers a request sent just before the
    // pause after it: here that request is made by hand, right after the pause.
    await sim.open('interference');
    play(0.5);
    sim.togglePlay();
    const t = sim.latest?.t ?? 0;
    expect(t).toBeGreaterThan(0.4);
    const host = Reflect.get(sim, 'host') as SimulationHost;
    host.requestFrame(1 / 60, 1, false);
    expect(sim.latest?.t).toBe(t);
    expect(useWorkspaceStore.getState().simTime).toBe(t);
    // The paused frames that follow come from the engine sent back to the paused time.
    for (let i = 0; i < 10; i++) sim.tick(1 / 60);
    expect(sim.latest?.t).toBe(t);
    expect(useWorkspaceStore.getState().simTime).toBe(t);
    // Playing again goes on from there, not from the frame that was not shown.
    sim.togglePlay();
    sim.tick(1 / 60);
    const next = sim.latest?.t ?? 0;
    expect(next).toBeGreaterThan(t);
    expect(next).toBeLessThanOrEqual(t + 1 / 60 + 1e-9);
  });

  it('a late frame leaves no hole in the recorded run (a graph drew a straight line across it)', async () => {
    await sim.open('interference');
    play(0.1);
    sim.tick(0.2);
    sim.tick(1 / 60);
    const { times } = sim.history;
    const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
    expect(sim.latest?.t).toBeGreaterThan(0.3);
    expect(Math.max(...gaps)).toBeLessThan(2 / 60 + 1 / 240);
  });

  it('a Step after a pause still advances (it is not taken for a late frame)', async () => {
    await sim.open('interference');
    play(0.2);
    sim.togglePlay();
    const t = sim.latest?.t ?? 0;
    sim.step();
    sim.tick(1 / 60);
    expect(sim.latest?.t ?? 0).toBeGreaterThan(t);
  });
});

describe('closed-form replay across free-fall landings at ×4 history spacing', () => {
  it.each(['the landing instant', 'just before landing'])(
    'keeps fallMarker exact at %s',
    async (seek) => {
      const params = { s: 2, g: 9.81 };
      const landingTime = solveFallMarker({ H: FALL_MARKER_HEIGHT, ...params }).landingTime;
      const time = seek === 'the landing instant' ? landingTime : landingTime - 1e-4;
      await sim.open('fallMarker', { params });
      playAtFour();
      expect(useSimStore.getState().finished).toBe(true);
      sim.scrub(time);
      const engine = new ProjectileEngine();
      engine.dt = time;
      engine.reset({ v0: 0, angle: 0, h0: FALL_MARKER_HEIGHT, g: params.g });
      engine.step();
      const engineState = new Float64Array(engine.stateSize);
      engine.readState(engineState);
      expectEngineState(sim.renderState, engineState, [PS.landed]);
      if (seek === 'the landing instant') {
        expect(sim.renderState?.[PS.y]).toBe(0);
        expect(sim.renderState?.[PS.vy]).toBeCloseTo(
          -Math.sqrt(2 * params.g * FALL_MARKER_HEIGHT),
          12,
        );
        expect(sim.renderState?.[PS.ay]).toBe(-params.g);
        expect(sim.renderState?.[PS.landed]).toBe(1);
      } else {
        expect(sim.renderState?.[PS.y]).toBeGreaterThan(0);
        expect(sim.renderState?.[PS.landed]).toBe(0);
      }
    },
  );

  it.each(['the first landing instant', 'just before the first landing'])(
    'keeps twinDrop exact at %s',
    async (seek) => {
      const params = { h1: 0.1, h2: 0.4, m1: 0.01, m2: 0.01, g: 9.81 };
      const events = solveTwinDrop(params);
      const time = seek === 'the first landing instant' ? events.t1 : events.t1 - 1e-4;
      await sim.open('twinDrop', { params });
      playAtFour();
      expect(useSimStore.getState().finished).toBe(true);
      sim.scrub(time);
      const engine = new TwinDropEngine();
      engine.dt = time;
      engine.reset(params);
      engine.step();
      const engineState = new Float64Array(engine.stateSize);
      engine.readState(engineState);
      expectEngineState(sim.renderState, engineState, [4, 5]);
      if (seek === 'the first landing instant') {
        expect(sim.renderState?.[0]).toBe(0);
        expect(sim.renderState?.[1]).toBe(0);
        expect(sim.renderState?.[4]).toBe(1);
        expect(sim.renderState?.[2]).toBeGreaterThan(0);
        expect(sim.renderState?.[5]).toBe(0);
      } else {
        expect(sim.renderState?.[0]).toBeGreaterThan(0);
        expect(sim.renderState?.[4]).toBe(0);
      }
    },
  );

  it('recognizes recorded fallMarker finishes and keeps the Science Card exact across g', async () => {
    await sim.open('fallMarker');
    const gravity = useSimStore.getState().scene?.params.find((param) => param.key === 'g');
    if (gravity?.min === undefined || gravity.max === undefined)
      throw new Error('fallMarker gravity slider bounds are missing');
    const gMin = gravity.min;
    const gMax = gravity.max;
    const sweep = Array.from({ length: 13 }, (_, i) => gMin + ((gMax - gMin) * i) / 12);
    const gravities = [...new Set([...sweep, 9.81])];

    for (const g of gravities) {
      const params = { s: 2, g };
      const landingTime = solveFallMarker({ H: FALL_MARKER_HEIGHT, ...params }).landingTime;
      await sim.open('fallMarker', { params });
      useWorkspaceStore.setState({ speed: 4 as never });
      sim.togglePlay();
      for (let i = 0; i < Math.ceil(landingTime * 15) + 4 && !useSimStore.getState().finished; i++)
        sim.tick(1 / 60);
      expect(useSimStore.getState().finished, `run did not finish for g=${g}`).toBe(true);
      const recordedFinish = sim.history.duration;
      sim.scrub(recordedFinish);
      expect(sim.renderState?.[PS.landed], `recorded finish g=${g}`).toBe(1);
      expect(sim.renderState?.[PS.vy]).toBeCloseTo(-Math.sqrt(2 * g * FALL_MARKER_HEIGHT), 12);
      const card = sim.currentCard();
      expect(card?.confidence, `card confidence at g=${g}`).toBe('exact');
      expect(card?.energyDrift, `drift note at g=${g}`).toBeUndefined();
      expect(useSimStore.getState().energyDrift, `runtime drift at g=${g}`).toBe(0);
    }
  });
});

describe('a paused run asks the engine for nothing until something changes (#402)', () => {
  /** Counts the frames `tick` asks the engine for from now on. */
  function countRequests() {
    const host = Reflect.get(sim, 'host') as SimulationHost;
    return vi.spyOn(host, 'requestFrame');
  }

  it('a hundred paused ticks send no frame and leave the panels alone', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    sim.togglePlay();
    sim.tick(1 / 60); // the paused frame owed to the screen
    const t = sim.latest?.t ?? 0;
    const requests = countRequests();
    const data = useSimStore.getState().dataVersion;
    for (let i = 0; i < 100; i++) sim.tick(1 / 60);
    expect(requests).not.toHaveBeenCalled();
    expect(useSimStore.getState().dataVersion).toBe(data);
    expect(sim.awake).toBe(false);
    // The screen shows where the run stopped.
    expect(sim.latest?.t).toBe(t);
    expect(useWorkspaceStore.getState().simTime).toBe(t);
    vi.restoreAllMocks();
  });

  it('the last paused frame is shown in full, even within the 10 Hz panel throttle', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    sim.togglePlay();
    const tick = useSimStore.getState().tick;
    sim.tick(1 / 60);
    expect(useSimStore.getState().tick).toBe(tick + 1);
    expect(useSimStore.getState().duration).toBe(sim.history.duration);
  });

  it('input() while paused sends exactly one frame, which shows the intervention', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    sim.togglePlay();
    sim.tick(1 / 60);
    const requests = countRequests();
    const t = sim.latest?.t ?? 0;
    sim.input({ kind: 'setParam', name: 'g', value: 20 });
    expect(sim.awake).toBe(true);
    for (let i = 0; i < 100; i++) sim.tick(1 / 60);
    expect(requests).toHaveBeenCalledTimes(1);
    expect(useSimStore.getState().intervened).toBe(true);
    expect(useWorkspaceStore.getState().scienceCard?.confidence).toBe('approx');
    expect(sim.latest?.t).toBe(t);
    vi.restoreAllMocks();
  });

  it('reset() while paused sends exactly one frame, which shows t = 0', async () => {
    await sim.open('obliqueProjectile');
    play(0.5);
    sim.togglePlay();
    sim.tick(1 / 60);
    const requests = countRequests();
    sim.reset();
    for (let i = 0; i < 100; i++) sim.tick(1 / 60);
    expect(requests).toHaveBeenCalledTimes(1);
    expect(sim.latest?.t).toBe(0);
    expect(useWorkspaceStore.getState().simTime).toBe(0);
    expect(useSimStore.getState().duration).toBe(0);
  });

  it('a frame the worker ran past the pause is sent back, then the paused frame settles (#230)', async () => {
    await sim.open('interference');
    play(0.5);
    sim.togglePlay();
    const t = sim.latest?.t ?? 0;
    const host = Reflect.get(sim, 'host') as SimulationHost;
    host.requestFrame(1 / 60, 1, false);
    expect(sim.awake).toBe(true);
    const requests = countRequests();
    for (let i = 0; i < 100; i++) sim.tick(1 / 60);
    expect(requests).toHaveBeenCalledTimes(1);
    expect(sim.latest?.t).toBe(t);
    expect(useWorkspaceStore.getState().simTime).toBe(t);
    vi.restoreAllMocks();
  });

  it('wakes on a parameter change, Step, Play and a replay; runs as before while playing', async () => {
    await sim.open('obliqueProjectile');
    sim.tick(1 / 60);
    expect(sim.awake).toBe(false);
    const woken = vi.fn();
    const off = sim.onWake(woken);
    sim.setParam('v0', 15);
    expect(woken).toHaveBeenCalled();
    sim.step();
    expect(sim.awake).toBe(true);
    sim.tick(1 / 60);
    sim.tick(1 / 60);
    expect(sim.awake).toBe(false);
    const requests = countRequests();
    play(0.5);
    // Playing: one frame per tick, as before.
    expect(requests).toHaveBeenCalledTimes(30);
    sim.togglePlay();
    sim.tick(1 / 60);
    sim.scrub(0.2);
    expect(sim.renderState).toEqual(sim.history.stateAt(0.2));
    sim.tick(1 / 60);
    expect(sim.awake).toBe(false);
    off();
    vi.restoreAllMocks();
  });

  it('replays a push shorter than a sample exactly, and resumes a run just before its end', async () => {
    await sim.open('springLauncher', { params: { m1: 0.1, m2: 0.1, k: 2000, d: 0.1 } });
    play(0.2);
    sim.scrub(0.007);
    // F = kd·cos ωt, ω = √(2000/0,05) = 200 rad/s; the line between two samples said 116 N.
    expect(sim.renderState?.[TL.F12]).toBeCloseTo(200 * Math.cos(200 * 0.007), 9);
    sim.scrub(0.01);
    expect(sim.renderState?.[TL.F12]).toBe(0);
    expect(sim.renderState?.[TL.v1]).toBeCloseTo(-10, 9);

    await sim.open('coastingCart');
    play(4);
    expect(useSimStore.getState().finished).toBe(true);
    sim.scrub(sim.history.duration - 0.005);
    sim.togglePlay();
    for (let i = 0; i < 10; i++) sim.tick(1 / 60);
    expect(useSimStore.getState().finished).toBe(true);
    // At the line (6 m), not where the replay was taken up.
    expect(sim.renderState?.[IS.s]).toBeCloseTo(6, 9);

    // A time between two samples of a cart that reaches the line between two engine steps.
    await sim.open('coastingCart', { params: { v0: 3.5, length: 6 } });
    play(2.5);
    sim.scrub(1.711);
    sim.togglePlay();
    for (let i = 0; i < 10; i++) sim.tick(1 / 60);
    expect(useSimStore.getState().finished).toBe(true);
    expect(sim.renderState?.[IS.s]).toBeCloseTo(6, 9);
    expect(sim.renderState?.[IS.off]).toBe(1);
  });

  it('a Step after a replayed moment goes on from a state the engine had', async () => {
    await sim.open('springLauncher', { params: { m1: 0.1, m2: 0.1, k: 2000, d: 0.1 } });
    play(0.2);
    sim.scrub(0.0025);
    sim.step();
    sim.tick(1 / 60);
    const t = sim.latest?.t ?? NaN;
    expect(t).toBeGreaterThan(0.0025);
    expect(t).toBeLessThan(0.0025 + 2 / 240);
    expect(sim.latest?.curr[TL.F12]).toBeCloseTo(200 * Math.cos(200 * t), 9);
  });

  /**
   * Makes the open run's host answer like the worker (#405 review): a frame is computed when it is
   * sent and delivered only on `deliver()`; asks made meanwhile are merged and sent after it. The
   * clock is frozen, so a frame outside the 10 Hz panel throttle is never shown in full by chance.
   */
  function lateHost() {
    vi.spyOn(performance, 'now').mockReturnValue(1e9);
    const host = Reflect.get(sim, 'host') as SimulationHost;
    const runner = Reflect.get(host, 'runner') as EngineRunner;
    const frames = Reflect.get(host, 'frames') as { emit(f: Frame): void };
    let inFlight: Frame | null = null;
    let queued: [number, number, boolean, number] | null = null;
    const send = (seconds: number, speed: number, paused: boolean, steps = 0) => {
      const out = runner.frame(seconds, speed, paused, steps);
      if ('code' in out) throw new Error(out.code);
      inFlight = out;
    };
    vi.spyOn(host, 'requestFrame').mockImplementation((seconds, speed, paused, steps = 0) => {
      if (inFlight)
        queued = [(queued?.[0] ?? 0) + seconds, speed, paused, (queued?.[3] ?? 0) + steps];
      else send(seconds, speed, paused, steps);
    });
    return {
      deliver() {
        const f = inFlight;
        if (!f) return;
        inFlight = null;
        frames.emit(f);
        const q = queued;
        queued = null;
        if (q) send(...q);
      },
    };
  }

  /** Ticks and delivers until the run sleeps (the loops stop calling `tick` then). */
  function settle(late: { deliver(): void }) {
    for (let i = 0; i < 20; i++) {
      sim.tick(1 / 60);
      late.deliver();
    }
  }

  it('a Step pressed while a paused frame is on its way is shown in full before the run sleeps', async () => {
    await sim.open('springPendulum');
    sim.tick(1 / 60);
    const late = lateHost();
    sim.step();
    sim.tick(1 / 60);
    late.deliver();
    sim.tick(1 / 60); // a paused frame is sent ...
    sim.step(); // ... and a second Step comes before it is back
    late.deliver();
    settle(late);
    expect(sim.latest?.t).toBeCloseTo(2 / 240, 12);
    expect(useWorkspaceStore.getState().simTime).toBe(sim.latest?.t);
    expect(useSimStore.getState().duration).toBe(sim.history.duration);
    expect(sim.awake).toBe(false);
    vi.restoreAllMocks();
  });

  it('a Step that waits behind a paused frame is still followed by a paused frame', async () => {
    await sim.open('springPendulum');
    sim.tick(1 / 60);
    const late = lateHost();
    sim.step();
    sim.tick(1 / 60);
    late.deliver();
    sim.tick(1 / 60); // a paused frame is sent ...
    sim.step();
    sim.tick(1 / 60); // ... and the second Step is merged behind it, as the worker host does
    late.deliver();
    settle(late);
    expect(sim.latest?.t).toBeCloseTo(2 / 240, 12);
    expect(useWorkspaceStore.getState().simTime).toBe(sim.latest?.t);
    expect(sim.awake).toBe(false);
    vi.restoreAllMocks();
  });

  it('a live parameter changed while a paused frame is on its way still marks the run intervened', async () => {
    await sim.open('obliqueProjectile');
    play(0.2);
    sim.togglePlay();
    sim.tick(1 / 60);
    const late = lateHost();
    sim.step();
    sim.tick(1 / 60);
    late.deliver();
    sim.tick(1 / 60); // a paused frame is sent ...
    sim.setParam('g', 20); // ... and g changes before it is back
    late.deliver();
    settle(late);
    expect(useSimStore.getState().intervened).toBe(true);
    expect(useWorkspaceStore.getState().scienceCard?.confidence).toBe('approx');
    expect(sim.awake).toBe(false);
    vi.restoreAllMocks();
  });

  it('a frame that arrives during a replay keeps the replayed moment', async () => {
    await sim.open('coastingCart', { params: { v0: 3.5, length: 6 } });
    play(0.5);
    sim.togglePlay();
    const late = lateHost();
    sim.togglePlay();
    sim.tick(1 / 60); // a frame is on its way ...
    useWorkspaceStore.setState({ playing: false });
    sim.scrub(0.25); // ... when the learner goes back
    late.deliver();
    expect(sim.renderState?.[IS.s]).toBeCloseTo(3.5 * 0.25, 9);
    expect(useWorkspaceStore.getState().simTime).toBe(0.25);
    vi.restoreAllMocks();
  });
});

describe('a run that ended at rest, replayed while it still moved', () => {
  it('moves on from the replayed moment instead of ending at once', async () => {
    await sim.open('newtonLaws', { params: { F: 0, v0: 2, mu: 0.2 } });
    play(3);
    expect(useSimStore.getState().finished).toBe(true);
    sim.scrub(0.209);
    sim.togglePlay();
    sim.tick(1 / 60);
    expect(useSimStore.getState().finished).toBe(false);
    expect(useWorkspaceStore.getState().playing).toBe(true);
  });
});

describe('energy drift reaches the Science Card (#205 C2)', () => {
  it('a drift above 10⁻⁹ makes the card approximate and says so; a reset clears it', async () => {
    // The runner's own measurement, raised as a very long RK4 run would (a real one measured
    // 2–5·10⁻¹² over 10⁴ s, too small to reach here).
    let fake = 0;
    const frame = Object.getOwnPropertyDescriptor(EngineRunner.prototype, 'frame')
      ?.value as EngineRunner['frame'];
    vi.spyOn(EngineRunner.prototype, 'frame').mockImplementation(function (
      this: EngineRunner,
      ...args: Parameters<EngineRunner['frame']>
    ) {
      const f = frame.apply(this, args);
      if ('stats' in f) f.stats.maxRelDrift = Math.max(f.stats.maxRelDrift, fake);
      return f;
    });
    await sim.open('simplePendulum');
    play(0.5);
    expect(useWorkspaceStore.getState().scienceCard?.confidence).toBe('exact');
    expect(useSimStore.getState().energyDrift).toBe(0);
    fake = 3.4e-9;
    play(0.5);
    expect(useSimStore.getState().energyDrift).toBe(3e-9);
    const card = useWorkspaceStore.getState().scienceCard;
    expect(card?.energyDrift).toBe(3e-9);
    expect(card?.confidence).toBe('approx');
    // Below the threshold again (a new run): the card is exact again.
    fake = 0;
    sim.reset();
    play(0.5);
    expect(useSimStore.getState().energyDrift).toBe(0);
    expect(useWorkspaceStore.getState().scienceCard?.energyDrift).toBeUndefined();
    expect(useWorkspaceStore.getState().scienceCard?.confidence).toBe('exact');
    vi.restoreAllMocks();
  });
});

describe('buttons pressed before the worker has answered', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /**
   * Opens a topic on the app's own `WorkerHost`, over a worker that computes a frame when asked
   * but whose answer arrives only on `deliver()`.
   */
  async function openOnWorker(
    topic: string,
    params: Record<string, number> = {},
    whileLoading?: () => void,
  ) {
    const answers: FromWorker[] = [];
    let onmessage: ((ev: { data: FromWorker }) => void) | null = null;
    class LateWorker {
      private runner: EngineRunner | undefined;
      set onmessage(cb: typeof onmessage) {
        onmessage = cb;
      }
      postMessage(msg: ToWorker) {
        const { runner } = this;
        if (msg.type === 'load') {
          void createEngine(msg.engineId).then((engine) => {
            engine.reset(msg.params);
            this.runner = new EngineRunner(engine, 1000);
            const { stateSize, dt } = engine;
            onmessage?.({ data: { type: 'loaded', requestId: msg.requestId, stateSize, dt } });
          });
          whileLoading?.();
        } else if (msg.type === 'reset') runner?.reset(msg.params);
        else if (msg.type === 'seek') runner?.seek(msg.state, msg.t);
        else if (msg.type === 'input') runner?.input(msg.msg);
        else if (msg.type === 'frame' && runner) {
          const frame = runner.frame(msg.frameSeconds, msg.speed, msg.paused, msg.steps);
          if (isRunnerError(frame)) throw new Error(frame.code);
          answers.push({ type: 'frame', seq: msg.seq, frame });
        }
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', LateWorker);
    vi.stubEnv('MODE', 'production');
    await sim.open(topic, { params });
    useWorkspaceStore.setState({ speed: 1 });
    const deliver = () => {
      const data = answers.shift();
      if (data) onmessage?.({ data });
    };
    /** Ticks as the animation loops do (only while the run is awake) until nothing is on its way. */
    const settle = () => {
      for (let i = 0; i < 1000 && (sim.awake || answers.length > 0); i++) {
        if (sim.awake) sim.tick(1 / 60);
        deliver();
      }
      expect(sim.awake).toBe(false);
    };
    settle();
    return { deliver, settle };
  }

  it('Pause right after resuming a replay stays there, not at the old end of the run', async () => {
    const { settle } = await openOnWorker('coastingCart');
    sim.togglePlay();
    settle();
    expect(useSimStore.getState().finished).toBe(true);
    const end = sim.history.duration;
    sim.scrub(0.25);
    sim.togglePlay();
    sim.tick(1 / 60); // the first advancing frame is on its way ...
    sim.togglePlay(); // ... when the learner pauses
    const at = useWorkspaceStore.getState().simTime;
    expect(at).toBeGreaterThan(0.25 - 1 / 60);
    expect(at).toBeLessThanOrEqual(0.25);
    settle();
    expect(sim.latest?.t).toBe(at);
    expect(useWorkspaceStore.getState().simTime).toBe(at);
    expect(sim.history.duration).toBe(at);
    expect(useSimStore.getState().finished).toBe(false);
    expect(sim.renderState?.[IS.s]).toBe(sim.history.states.at(-1)?.[IS.s]);
    // Playing on runs to the same end.
    sim.togglePlay();
    settle();
    expect(sim.history.duration).toBeCloseTo(end, 9);
  });

  it('logs a drag as touched when the worker answer is still pending at Pause', async () => {
    useRunLog.getState().clear('coastingCart');
    await openOnWorker('coastingCart');
    sim.togglePlay();
    sim.tick(1 / 60);
    sim.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
    sim.togglePlay();

    const entry = useRunLog.getState().rows.coastingCart?.at(-1);
    expect(entry?.intervened).toBe(true);
    expect(entry?.answers).toBeNull();
  });

  it('does not call a new run touched because the one before it was', async () => {
    const { deliver } = await openOnWorker('pulley');
    sim.togglePlay();
    sim.tick(1 / 60);
    deliver();
    sim.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
    sim.tick(1 / 60);
    deliver();
    expect(sim.latest?.stats.intervened).toBe(true);
    sim.togglePlay();
    useRunLog.getState().clear('pulley');
    sim.setParam('m2', 2);
    // Played and paused before the first frame of the new run is back.
    sim.togglePlay();
    sim.togglePlay();
    const entry = useRunLog.getState().rows.pulley?.at(-1);
    expect(entry?.intervened).toBe(false);
    expect(entry?.answers).not.toBeNull();
  });

  it('logs that drag too when the learner resets or leaves before the answer', async () => {
    for (const leave of ['reset', 'shutdown', 'open'] as const) {
      useRunLog.getState().clear('coastingCart');
      const { deliver } = await openOnWorker('coastingCart');
      sim.togglePlay();
      sim.tick(1 / 60);
      deliver();
      sim.tick(1 / 60);
      sim.input({ kind: 'dragStart', body: 0, x: 0, y: 0 });
      if (leave === 'open') await sim.open('freeFall');
      else sim[leave]();
      const entry = useRunLog.getState().rows.coastingCart?.at(-1);
      expect(entry?.intervened).toBe(true);
      expect(entry?.answers).toBeNull();
      expect(sim.wasTouched).toBe(false);
    }
  });

  it('logs a live g change as touched before the worker returns the changed frame', async () => {
    useRunLog.getState().clear('obliqueProjectile');
    const { deliver } = await openOnWorker('obliqueProjectile');
    sim.togglePlay();
    sim.tick(1 / 60);
    deliver();
    expect(sim.latest?.t).toBeGreaterThan(0);

    sim.tick(1 / 60);
    sim.setParam('g', 20);
    sim.togglePlay();

    const entry = useRunLog.getState().rows.obliqueProjectile?.at(-1);
    expect(entry?.intervened).toBe(true);
    expect(entry?.answers).toBeNull();
  });

  it('Pause right after playing a finished run again stays at its start', async () => {
    const { deliver, settle } = await openOnWorker('coastingCart');
    sim.togglePlay();
    settle();
    sim.togglePlay(); // a new run: its first frame is on its way ...
    sim.tick(1 / 60);
    sim.togglePlay(); // ... when the learner pauses
    expect(useWorkspaceStore.getState().simTime).toBe(0);
    deliver();
    settle();
    expect(sim.latest?.t).toBe(0);
    expect(useWorkspaceStore.getState().simTime).toBe(0);
    expect(sim.history.duration).toBe(0);
    expect(sim.renderState?.[IS.s]).toBe(0);
    expect(useSimStore.getState().finished).toBe(false);
  });

  it.each([0, 1])(
    'a Step pressed while a paused frame is on its way advances one step (%i more waiting)',
    async (waiting) => {
      const { settle } = await openOnWorker('springPendulum');
      sim.wake();
      for (let i = 0; i <= waiting; i++) sim.tick(1 / 60);
      sim.step();
      sim.tick(1 / 60);
      sim.tick(1 / 60);
      settle();
      expect(sim.latest?.t).toBeCloseTo(1 / 240, 12);
      expect(useWorkspaceStore.getState().simTime).toBe(sim.latest?.t);
    },
  );

  it.each([
    [0, 'waiting'],
    [1 / 60, 'being computed'],
  ])(
    'a Step after a Pause leaves out the play still on its way (first frame %d s: %s)',
    async (first) => {
      const { deliver, settle } = await openOnWorker('springPendulum');
      sim.togglePlay();
      sim.tick(first);
      sim.tick(1 / 60);
      sim.togglePlay();
      sim.tick(1 / 60);
      if (first === 0) deliver();
      sim.step();
      settle();
      expect(sim.latest?.t).toBeCloseTo(1 / 240, 12);
      expect(useWorkspaceStore.getState().simTime).toBe(sim.latest?.t);
    },
  );

  it('a Step pressed while playing goes one step on from the shown moment, whatever was on its way', async () => {
    const { deliver, settle } = await openOnWorker('twinDrop');
    useWorkspaceStore.setState({ speed: 0.25 });
    sim.togglePlay();
    for (let i = 0; i < 20; i++) {
      sim.tick(1 / 60);
      deliver();
    }
    sim.tick(1 / 60); // one frame is being computed ...
    sim.tick(1 / 60); // ... and another waits behind it
    const shown = sim.latest?.t ?? Number.NaN;
    expect(shown).toBeGreaterThan(0);
    sim.step();
    settle();
    expect(sim.latest?.t).toBeCloseTo(shown + 1 / 240, 12);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('a value changed while the engine is still loading is the one it runs with', async () => {
    const { settle } = await openOnWorker('twinDrop', { h1: 4 }, () => {
      sim.setParam('h1', 8);
    });
    settle();
    expect(useSimStore.getState().params.h1).toBe(8);
    expect(sim.renderState?.[0]).toBe(8);
    expect(sim.latest?.curr[0]).toBe(8);
  });

  it('a reset keeps the drawn time with the drawn state until the new run answers', async () => {
    const { settle } = await openOnWorker('droneDrop');
    sim.step();
    settle();
    const drawn = Float64Array.from(sim.renderState ?? []);
    sim.reset();
    expect(sim.renderState).toEqual(drawn);
    expect(sim.renderTime).toBeCloseTo(1 / 240, 12);
    settle();
    expect(sim.renderTime).toBe(0);
  });

  it('a reset after a replay keeps the replayed time with the replayed state', async () => {
    const { deliver, settle } = await openOnWorker('twinDrop');
    sim.togglePlay();
    for (let i = 0; i < 300 && useWorkspaceStore.getState().playing; i++) {
      sim.tick(1 / 60);
      deliver();
    }
    expect(useSimStore.getState().finished).toBe(true);
    sim.scrub(0.1);
    const drawn = Float64Array.from(sim.renderState ?? []);
    sim.reset();
    expect(sim.renderState).toEqual(drawn);
    expect(sim.renderTime).toBe(0.1);
    settle();
    expect(sim.renderTime).toBe(0);
  });

  it.each([
    ['travellingWave', { f: 6 }],
    ['uniformMotion', { tEnd: 240 }],
    ['twinDrop', {}],
  ])('Step is one step of the engine itself: %s', async (topic, params) => {
    const { settle } = await openOnWorker(topic);
    for (const [key, value] of Object.entries(params)) sim.setParam(key, value);
    settle();
    const { scene } = sim;
    const engine = await createEngine(scene?.engineId ?? '');
    const now = useSimStore.getState().params;
    engine.reset(scene?.engineParams?.(now) ?? now);
    if (topic !== 'twinDrop') expect(engine.dt).not.toBeCloseTo(1 / 240, 6);
    for (let i = 1; i <= 3; i++) {
      engine.step();
      sim.step();
      settle();
      expect(sim.latest?.t).toBeCloseTo(engine.time(), 12);
    }
  });

  it('every Step pressed while the engine is still loading waits for it', async () => {
    const { settle } = await openOnWorker('twinDrop', {}, () => {
      sim.step();
      sim.tick(1 / 60);
      sim.step();
    });
    settle();
    expect(sim.latest?.t).toBeCloseTo(2 / 240, 12);
  });

  it.each([
    [
      'a scrub',
      () => {
        sim.scrub(0.05);
      },
    ],
    [
      'Play and Pause',
      () => {
        sim.togglePlay();
        sim.togglePlay();
      },
    ],
  ])('a Step not asked for yet is dropped by %s', async (_, leave) => {
    const { settle } = await openOnWorker('freeFall');
    for (let i = 0; i < 24; i++) {
      sim.step();
      settle();
    }
    sim.step();
    leave();
    const from = useSimStore.getState().scrubTime ?? sim.latest?.t ?? NaN;
    sim.step();
    settle();
    expect(sim.latest?.t).toBeCloseTo(from + 1 / 240, 9);
  });

  it('a topic that opens starts at t = 0 with nothing drawn, not at the last topic’s time', async () => {
    const { settle } = await openOnWorker('springPendulum');
    sim.step();
    settle();
    expect(sim.renderTime).toBeGreaterThan(0);
    await openOnWorker('twinDrop', {}, () => {
      expect(sim.renderState).toBeNull();
      expect(sim.renderTime).toBe(0);
    });
  });

  it('g changed right after a Reset is not an intervention in the new run', async () => {
    const { deliver, settle } = await openOnWorker('freeFall');
    sim.togglePlay();
    for (let i = 0; i < 12; i++) {
      sim.tick(1 / 60);
      deliver();
    }
    sim.reset();
    sim.setParam('g', 10);
    settle();
    expect(sim.latest?.t).toBe(0);
    expect(useSimStore.getState().intervened).toBe(false);
  });

  it.each([
    ['finishes', false],
    ['fails', true],
  ])(
    'an engine that %s loading after another topic was opened changes nothing',
    async (_, fails) => {
      let release = () => {};
      let fail = (_e: Error) => {};
      const held = new Promise<void>((resolve, reject) => {
        release = resolve;
        fail = reject;
      });
      vi.spyOn(InProcessHost.prototype, 'load').mockImplementationOnce(async () => {
        await held;
        return { stateSize: 6, dt: 1 / 240 };
      });
      const first = sim.open('twinDrop');
      await vi.waitFor(() => {
        expect(useSimStore.getState().scene?.id).toBe('twinDrop');
      });
      sim.setParam('h1', 8);
      await sim.open('fallMarker');
      play(0.2);
      const shown = Float64Array.from(sim.renderState ?? []);
      const rows = sim.history.length;
      expect(rows).toBeGreaterThan(1);
      useWorkspaceStore.setState({ scienceCard: null });
      if (fails) fail(new Error('late'));
      else release();
      await first;
      expect(sim.renderState).toEqual(shown);
      expect(sim.history.length).toBe(rows);
      expect(useSimStore.getState().error).toBeNull();
      expect(useWorkspaceStore.getState().scienceCard).toBeNull();
    },
  );

  it('Play after a Step through an event does not show the state before it again', async () => {
    const { deliver, settle } = await openOnWorker('springLauncher', {
      m1: 0.1,
      m2: 0.1,
      k: 2000,
      d: 0.1,
    });
    // The push ends at t = π/400 s ≈ 7.9 ms, inside the second step of 1/240 s.
    sim.step();
    settle();
    expect(sim.renderState?.[TL.F12]).toBeGreaterThan(0);
    sim.step();
    settle();
    expect(sim.renderState?.[TL.F12]).toBe(0);
    const shown = Float64Array.from(sim.renderState ?? []);
    sim.togglePlay();
    sim.tick(0); // the loops' first frame only reads the clock
    deliver();
    expect(sim.renderState).toEqual(shown);
    expect(sim.latest?.renderTime).toBe(sim.latest?.t);
  });
});
