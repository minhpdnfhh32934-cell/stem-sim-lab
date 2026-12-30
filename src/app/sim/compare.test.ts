import { describe, expect, it } from 'vitest';
import { CircularEngine, circularState } from '@/physics/circular/engine';
import { MODE } from '@/physics/circular/model';
import { uniformCircularMotion } from '@/physics/circular/scenes';
import { KeplerEngine } from '@/physics/kepler/engine';
import { A } from '@/physics/kepler/model';
import { keplerOrbit } from '@/physics/kepler/scenes';
import { PendulumEngine } from '@/physics/pendulum/engine';
import { simplePendulum } from '@/physics/pendulum/scenes';
import { Camera } from '@/physics/render/camera';
import { TrackEngine, trackFor } from '@/physics/track/engine';
import { energyConservation } from '@/physics/track/scenes';
import type { ParamDef, Params } from '@/physics/types';
import { changedParams, earlierPlaces, endlessTracks, recordedTracks } from './compare';
import { History } from './history';

const def = (key: string): ParamDef => ({
  key,
  label: { vi: key, en: key },
  symbol: key,
  kind: 'number',
});

describe('before / after compare', () => {
  it('copies the recorded trail, ending on the last state', () => {
    const history = new History();
    for (let i = 0; i <= 1300; i++) history.push(i, Float64Array.of(i, 2 * i));
    const tracks = recordedTracks(
      history,
      {
        trail: (s) => [{ x: s[0] ?? 0, y: s[1] ?? 0 }],
      },
      {},
    );
    expect(tracks).toHaveLength(1);
    const track = tracks[0] ?? [];
    expect(track.length).toBeLessThanOrEqual(601);
    expect(track[0]).toEqual({ x: 0, y: 0 });
    expect(track.at(-1)).toEqual({ x: 1300, y: 2600 });
  });

  it('has nothing to copy for a scene without a trail', () => {
    const history = new History();
    history.push(0, Float64Array.of(1));
    expect(recordedTracks(history, {}, {})).toEqual([]);
  });

  /** How far a place lies off the path the body can take (m). */
  const offPath: Record<string, (x: number, y: number, p: Params) => number> = {
    simplePendulum: (x, y, p) => Math.hypot(x, y) - (p.L ?? 1),
    uniformCircularMotion: (x, y, p) => Math.hypot(x, y) - (p.r ?? 1),
    energyConservation: (x, y, p) => {
      const tr = trackFor(p);
      return (y - tr.f(x)) / Math.hypot(1, tr.df(x));
    },
    // The ellipse about the Sun, which stands at one focus.
    keplerOrbit: (x, y, { e = 0 }) => {
      const r = Math.hypot(x, y);
      return r - (A * (1 - e * e)) / (1 + (e * x) / r);
    },
  };

  /**
   * Measured on a 900 × 560 stage. Spread over the whole run, the pendulum's lines were 31 px off its
   * arc after 199 s; of a turn of 0.1 s only two places were joined: a diameter.
   */
  const usual = [0.25, 0.5, 1, 2, 10, 100, 1000];
  it.each([
    [simplePendulum, new PendulumEngine(), {}, usual, 0],
    [simplePendulum, new PendulumEngine(), { L: 0.1 }, usual, 0],
    [uniformCircularMotion, new CircularEngine(), {}, usual, Math.PI],
    // The fastest laps: 10 turns a second.
    [uniformCircularMotion, new CircularEngine(), { mode: 3, f: 10 }, usual, 0.1],
    [uniformCircularMotion, new CircularEngine(), { mode: 3, f: 7.3, dir: -1 }, usual, 1 / 7.3],
    [energyConservation, new TrackEngine(), {}, usual, 0],
    [energyConservation, new TrackEngine(), { shape: 1, v0: 6 }, [1, 10], 0],
    [keplerOrbit, new KeplerEngine(), {}, usual, 12],
    [keplerOrbit, new KeplerEngine(), { T: 4, e: 0.9 }, usual, 4],
    // The slowest orbit on the slider: one whole lap must still show.
    [keplerOrbit, new KeplerEngine(), { T: 60, e: 0.9 }, usual, 60],
    // Laps longer than a minute: both sliders at their slow end, a clock's minute and hour hands,
    // a satellite's 90 minutes.
    [uniformCircularMotion, new CircularEngine(), { r: 10, v: 0.1 }, [10, 100], 200 * Math.PI],
    [uniformCircularMotion, new CircularEngine(), { mode: 2, T: 3600 }, [100, 1000], 3600],
    [uniformCircularMotion, new CircularEngine(), { mode: 2, T: 43200 }, [1000], 43200],
    [keplerOrbit, new KeplerEngine(), { T: 5400 }, [1000], 5400],
  ])(
    'endless: the trail stays on its path: $id %#',
    (scene, engine, extra, speeds, lap) => {
      const p = { ...scene.defaults, ...extra };
      const cam = new Camera();
      cam.resize(900, 560);
      cam.fit(scene.view(p));
      const px = (pt: { x: number; y: number }) => cam.toScreen(pt.x, pt.y);
      const metre = px({ x: 1, y: 0 }).sx - px({ x: 0, y: 0 }).sx;
      const { trail, exactState } = scene;
      const off = offPath[scene.id];
      if (!trail || !off) throw new Error('no trail');
      for (const speed of speeds) {
        const history = new History();
        history.setWindowed(true);
        history.setTimeScale(speed);
        engine.reset(p);
        const out = new Float64Array(engine.stateSize);
        const seconds = Math.min(199, 60000 / speed);
        for (let k = 0; k <= seconds * 60; k++) {
          while (engine.time() < (k * speed) / 60 - 1e-9) engine.step();
          engine.readState(out);
          history.push(engine.time(), out);
        }
        const index = new Map(history.states.map((s, i) => [s, i]));
        /** The recorded samples the trail joins, and how many places it had to work out. */
        const joined = new Set<number>();
        let worked = 0;
        const watched = {
          ...scene,
          trail: (s: Float64Array, q: Params) => {
            worked++;
            const i = index.get(s);
            if (i !== undefined) joined.add(i);
            return trail(s, q);
          },
        };
        const tracks = recordedTracks(history, watched, p);
        let strayed = 0;
        for (const track of tracks)
          track.slice(1).forEach((b, i) => {
            const a = track[i] ?? b;
            for (const pt of [b, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }])
              strayed = Math.max(strayed, Math.abs(off(pt.x, pt.y, p)) * metre);
          });
        expect(strayed, `×${String(speed)}`).toBeLessThan(1);
        const last = trail(history.states.at(-1) ?? out, p)[0];
        expect(tracks.at(-1)?.at(-1)).toEqual(last);
        // The whole latest lap shows, wherever its samples fell.
        const lines = tracks.map((track) => track.map(px));
        for (let i = 0; exactState && i < 100; i++) {
          const t = history.duration - (lap * i) / 100;
          const [pt] = trail(exactState(p, t), p);
          if (pt && t >= 0)
            expect(Math.min(...lines.map((line) => distance(px(pt), line)))).toBeLessThan(1);
        }
        const points = tracks.flat().length;
        if (exactState) {
          // One lap in 720 parts, its two ends and the body.
          expect(points, `×${String(speed)}`).toBeLessThan(724);
          continue;
        }
        // From the samples: the latest minute is there, with no hole where a swing could hide.
        const { times, duration } = history;
        const minute = [...joined]
          .sort((a, b) => a - b)
          .filter((i) => (times[i] ?? 0) > duration - 60);
        expect(minute.at(-1)).toBe(history.length - 1);
        const holes = minute.slice(1).map((i, k) => {
          const before = minute[k] ?? 0;
          return i === before + 1 ? 0 : (times[i] ?? 0) - (times[before] ?? 0);
        });
        expect(Math.max(0, ...holes), `×${String(speed)}`).toBeLessThan(0.06);
        // Its first sample is the minute's own, or no more than a hole behind it.
        const start = history.indexAt(Math.max(0, duration - 60)) + 1;
        expect((times[minute[0] ?? 0] ?? 0) - (times[start] ?? 0)).toBeLessThan(0.06);
        // Halving stops once a line is on the path, and is not done again at the next frame.
        expect(points, `×${String(speed)}`).toBeLessThan('L' in extra ? 5000 : 2700);
        worked = 0;
        recordedTracks(history, watched, p);
        expect(worked, `×${String(speed)}, again`).toBeLessThan(130);
      }
    },
    60_000,
  ); // hours of a pendulum, step by step: more than 15 s on GitHub's machines

  it.each([
    // With the two ends of its path along x.
    [uniformCircularMotion, { mode: MODE.period, r: 1 }, -1, 1],
    [keplerOrbit, { e: 0.9 }, -1.9, 0.1],
  ])('any period above 0 gives one lap to draw: $id', (scene, extra, farthest, nearest) => {
    const { exactState, trail } = scene;
    const off = offPath[scene.id];
    if (!exactState || !trail || !off) throw new Error('no closed form');
    for (const T of [5e-324, 1e-300, 1e-16, 1e-14, 1e-9, 1e-3, 1, 1e6, 1e300])
      for (const t of [0, 1, 1234.5]) {
        const p = { ...scene.defaults, ...extra, T };
        let calls = 0;
        const counted = {
          ...scene,
          exactState: (q: Params, at: number) => {
            if (++calls > 1000) throw new Error(`T = ${String(T)}, t = ${String(t)}: no end`);
            return exactState(q, at);
          },
        };
        const history = new History();
        history.setWindowed(true);
        history.push(0, exactState(p, 0));
        if (t > 0) history.push(t, exactState(p, t));
        const [track = []] = recordedTracks(history, counted, p);
        expect(track.at(-1)).toEqual(trail(exactState(p, t), p)[0]);
        // Below that the engine's own numbers have no place left for the body.
        if (T >= 1e-300)
          for (const pt of track) expect(Math.abs(off(pt.x, pt.y, p))).toBeLessThan(1e-9);
        // The whole lap is there.
        if (T >= 1e-300 && t >= T) {
          const xs = track.map((pt) => pt.x);
          expect(Math.min(...xs)).toBeCloseTo(farthest, 3);
          expect(Math.max(...xs)).toBeCloseTo(nearest, 3);
        }
      }
  });

  it('a run that starts over has no trail until its first sample', () => {
    const p = uniformCircularMotion.defaults;
    const was = circularState({ ...p, r: 5 }, 3);
    expect(endlessTracks(new History(), uniformCircularMotion, p, 0, was, 3)).toEqual([]);
  });

  /**
   * A pendulum played for `seconds` at 60 beats a second, then on for `then`; `pull`: where a hand
   * takes it, and when.
   */
  function swung(
    extra: Params,
    seconds: number,
    speed = 1,
    pull?: { at: number; angle: number },
    then: { seconds: number; speed: number } = { seconds: 0, speed },
  ) {
    const p = { ...simplePendulum.defaults, ...extra };
    const engine = new PendulumEngine();
    const history = new History();
    history.setWindowed(true);
    history.setTimeScale(speed);
    engine.reset(p);
    const out = new Float64Array(engine.stateSize);
    for (let k = 0; k <= (seconds + then.seconds) * 60; k++) {
      const on = k - seconds * 60;
      if (on > 0) history.setTimeScale(then.speed);
      const at = on > 0 ? seconds * speed + (on * then.speed) / 60 : (k * speed) / 60;
      // Held there for half a second, then let go.
      if (pull && k === pull.at * 60) {
        const [x, y] = [Math.sin(pull.angle), -Math.cos(pull.angle)];
        engine.input({ kind: 'dragStart', body: 0, x, y });
      }
      if (pull && k === pull.at * 60 + 30) engine.input({ kind: 'dragEnd', body: 0 });
      while (engine.time() < at - 1e-9) engine.step();
      engine.readState(out);
      history.push(engine.time(), out);
    }
    const tracks = recordedTracks(history, simplePendulum, p);
    const cam = new Camera();
    cam.resize(900, 560);
    cam.fit(simplePendulum.view(p));
    const px = (pt: { x: number; y: number }) => cam.toScreen(pt.x, pt.y);
    const lines = tracks.map((track) => track.map(px));
    /** Farthest a recorded place lies from every line drawn (px). */
    let missed = 0;
    for (const s of history.states) {
      const [pt] = simplePendulum.trail?.(s, p) ?? [];
      if (pt) missed = Math.max(missed, Math.min(...lines.map((line) => distance(px(pt), line))));
    }
    const widest = Math.max(...tracks.flat().map((pt) => Math.abs(pt.x)));
    return { tracks, missed, widest, points: tracks.flat().length };
  }

  /** From a point to a line through many (px). */
  function distance(c: { sx: number; sy: number }, line: { sx: number; sy: number }[]): number {
    let best = Infinity;
    line.slice(1).forEach((b, i) => {
      const a = line[i] ?? b;
      const [dx, dy] = [b.sx - a.sx, b.sy - a.sy];
      const along = ((c.sx - a.sx) * dx + (c.sy - a.sy) * dy) / (dx * dx + dy * dy || 1);
      const t = Math.min(1, Math.max(0, along));
      best = Math.min(best, Math.hypot(c.sx - a.sx - t * dx, c.sy - a.sy - t * dy));
    });
    return best;
  }

  it('a damped swing keeps its first, widest arcs after its latest minute has none left', () => {
    const { widest, missed } = swung({ c: 1 }, 90);
    // θ₀ = 60° at L = 1 m.
    expect(widest).toBeCloseTo(Math.sin(Math.PI / 3), 6);
    expect(missed).toBeLessThan(1);
  });

  it('a pull of the learner stays in the trail long after it', () => {
    const { widest } = swung({ theta0: 0.2, c: 0.5 }, 120, 1, { at: 20, angle: 1.2 });
    expect(widest).toBeCloseTo(Math.sin(1.2), 2);
  });

  it.each([
    [{}, 1],
    [{ c: 0.01 }, 1],
    [{ c: 0.01 }, 10],
    [{ theta0: 3 }, 1],
  ])('every place of a long run shows, with few points to draw: %o ×%i', (extra, speed) => {
    const { missed, points } = swung(extra, 199, speed);
    expect(missed).toBeLessThan(5);
    // The latest minute alone is 1200 at ×1.
    expect(points).toBeLessThan(3000);
  });

  it.each([
    [0.25, 60, 10, 3],
    [0.1, 100, 4, 5],
    [1, 60, 10, 20],
  ])(
    'played slowly, then fast: the fast part shows where it swung: ×%s %s s, then ×%s %s s',
    (speed, seconds, faster, more) => {
      const { missed, tracks } = swung({ c: 0.05 }, seconds, speed, undefined, {
        seconds: more,
        speed: faster,
      });
      expect(missed).toBeLessThan(1);
      const track = tracks.at(-1) ?? [];
      const mid = track.slice(1).map((b, i) => {
        const a = track[i] ?? b;
        return Math.hypot((a.x + b.x) / 2, (a.y + b.y) / 2);
      });
      // Every line lies on the arc of the 1 m string: 1 px is about 4 mm.
      expect(Math.min(...mid)).toBeGreaterThan(0.996);
    },
  );

  it('a run played on, or another one, never shows the places of the last question', () => {
    const scene = {
      trail: (s: Float64Array) => [{ x: s[0] ?? 0, y: 0 }],
      view: simplePendulum.view,
    };
    const history = new History();
    const add = (from: number, to: number, x: (i: number) => number) => {
      for (let i = from; i <= to; i++) history.push(i / 60, Float64Array.of(x(i)));
    };
    const seen = () =>
      new Set(
        earlierPlaces(history, scene, {}, { from: 400, stride: 1 })
          .flat()
          .map((pt) => pt.x),
      );
    add(0, 500, (i) => i / 100);
    expect(seen()).toEqual(new Set(Array.from({ length: 401 }, (_, i) => i / 100)));
    // Sent back to the start and played again on the other side.
    add(0, 500, (i) => -i / 100);
    expect(Math.max(...seen())).toBe(0);
    expect(Math.min(...seen())).toBeLessThan(-3.98);
  });

  it('lists only the parameters that changed', () => {
    const defs = [def('v0'), def('angle'), def('g')];
    const changed = changedParams(
      defs,
      { v0: 20, angle: 0.785, g: 9.81 },
      {
        v0: 25,
        angle: 0.785,
        g: 9.81,
      },
    );
    expect(changed.map((d) => d.key)).toEqual(['v0']);
  });
});
