import { describe, expect, it } from 'vitest';
import { CircularEngine } from '@/physics/circular/engine';
import { uniformCircularMotion } from '@/physics/circular/scenes';
import { KeplerEngine } from '@/physics/kepler/engine';
import { keplerOrbit } from '@/physics/kepler/scenes';
import { PendulumEngine } from '@/physics/pendulum/engine';
import { simplePendulum } from '@/physics/pendulum/scenes';
import { Camera } from '@/physics/render/camera';
import { TrackEngine } from '@/physics/track/engine';
import { energyConservation } from '@/physics/track/scenes';
import type { ParamDef, Params } from '@/physics/types';
import { changedParams, earlierPlaces, recordedTracks } from './compare';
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

  // Farthest a recorded sample lies from the line drawn, on a 900 × 560 stage. Spread over the
  // whole run, the pendulum's lines were 31 px off its arc after 199 s.
  const usual = [0.5, 1, 2, 10];
  it.each([
    [simplePendulum, new PendulumEngine(), {}, usual, 0],
    [uniformCircularMotion, new CircularEngine(), {}, usual, Math.PI],
    [energyConservation, new TrackEngine(), {}, usual, 0],
    [keplerOrbit, new KeplerEngine(), {}, usual, 12],
    // The slowest orbit on the slider: one whole lap must still show.
    [keplerOrbit, new KeplerEngine(), { T: 60, e: 0.9 }, usual, 60],
    // Laps longer than a minute: both sliders at their slow end, a clock's minute and hour hands,
    // a satellite's 90 minutes.
    [uniformCircularMotion, new CircularEngine(), { r: 10, v: 0.1 }, [10, 100], 200 * Math.PI],
    [uniformCircularMotion, new CircularEngine(), { mode: 2, T: 3600 }, [100, 1000], 3600],
    [uniformCircularMotion, new CircularEngine(), { mode: 2, T: 43200 }, [1000], 43200],
    [keplerOrbit, new KeplerEngine(), { T: 5400 }, [1000], 5400],
  ])('endless: the latest lap stays on its path: $id %#', (scene, engine, extra, speeds, lap) => {
    const p = { ...scene.defaults, ...extra };
    const cam = new Camera();
    cam.resize(900, 560);
    cam.fit(scene.view(p));
    const { trail } = scene;
    if (!trail) throw new Error('no trail');
    for (const speed of speeds) {
      const history = new History();
      history.setWindowed(true);
      history.setTimeScale(speed);
      engine.reset(p);
      const out = new Float64Array(engine.stateSize);
      for (let k = 0; k <= 199 * 60; k++) {
        while (engine.time() < (k * speed) / 60 - 1e-9) engine.step();
        engine.readState(out);
        history.push(engine.time(), out);
      }
      // Which samples the trail joins: a stand-in trail that says the number of its sample.
      const index = new Map(history.states.map((s, i) => [s, i]));
      const numbered = { ...scene, trail: (s: Float64Array) => [{ x: index.get(s) ?? -1, y: 0 }] };
      const kept = (recordedTracks(history, numbered, p)[0] ?? []).map((pt) => pt.x);
      const at = (i: number) => {
        const pt = trail(history.states[i] ?? out, p)[0] ?? { x: 0, y: 0 };
        return cam.toScreen(pt.x, pt.y);
      };
      let off = 0;
      kept.slice(1).forEach((next, j) => {
        const first = kept[j] ?? 0;
        const [a, b] = [at(first), at(next)];
        const len = Math.hypot(b.sx - a.sx, b.sy - a.sy) || 1;
        for (let i = first + 1; i < next; i++) {
          const c = at(i);
          const cross = (c.sx - a.sx) * (b.sy - a.sy) - (c.sy - a.sy) * (b.sx - a.sx);
          off = Math.max(off, Math.abs(cross) / len);
        }
      });
      expect(off, `×${String(speed)}`).toBeLessThan(1);
      expect(kept.at(-1)).toBe(history.length - 1);
      const shown = history.duration - (history.times[kept[0] ?? 0] ?? 0);
      expect(shown, `×${String(speed)}`).toBeGreaterThan(Math.max(59.9, lap - 1e-6));
      expect(kept.length).toBeLessThan(2300);
    }
  });

  /** A pendulum played for `seconds` at 60 beats a second; `pull`: where a hand takes it, and when. */
  function swung(extra: Params, seconds: number, speed = 1, pull?: { at: number; angle: number }) {
    const p = { ...simplePendulum.defaults, ...extra };
    const engine = new PendulumEngine();
    const history = new History();
    history.setWindowed(true);
    history.setTimeScale(speed);
    engine.reset(p);
    const out = new Float64Array(engine.stateSize);
    for (let k = 0; k <= seconds * 60; k++) {
      // Held there for half a second, then let go.
      if (pull && k === pull.at * 60) {
        const [x, y] = [Math.sin(pull.angle), -Math.cos(pull.angle)];
        engine.input({ kind: 'dragStart', body: 0, x, y });
      }
      if (pull && k === pull.at * 60 + 30) engine.input({ kind: 'dragEnd', body: 0 });
      while (engine.time() < (k * speed) / 60 - 1e-9) engine.step();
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
