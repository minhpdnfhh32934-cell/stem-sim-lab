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
import type { ParamDef } from '@/physics/types';
import { changedParams, recordedTracks } from './compare';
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
  it.each([
    [simplePendulum, new PendulumEngine(), {}],
    [uniformCircularMotion, new CircularEngine(), {}],
    [energyConservation, new TrackEngine(), {}],
    [keplerOrbit, new KeplerEngine(), {}],
    // The slowest orbit on the slider: one whole lap must still show.
    [keplerOrbit, new KeplerEngine(), { T: 60, e: 0.9 }],
  ])('a run without end keeps its latest minute on its path: $id %#', (scene, engine, extra) => {
    const p = { ...scene.defaults, ...extra };
    const cam = new Camera();
    cam.resize(900, 560);
    cam.fit(scene.view(p));
    const { trail } = scene;
    if (!trail) throw new Error('no trail');
    for (const speed of [0.5, 1, 2, 10]) {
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
      expect(history.duration - (history.times[kept[0] ?? 0] ?? 0)).toBeGreaterThan(59.9);
      expect(kept.length).toBeLessThan(2300);
    }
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
