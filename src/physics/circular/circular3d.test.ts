import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  insideFixedPart,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { LARGEST, circle3d, machine3d, machineFor, toWorld } from './circular3d';
import { CE } from './engine';
import { circular, stateAt } from './model';
import { buildCircularScene } from './scene3d';

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
const len = (a: number[]) => Math.hypot(...a);

function buffer(c: ReturnType<typeof circular>, t: number) {
  const s = stateAt(c, t);
  const b = new Float64Array(7);
  b[CE.phi] = s.phi;
  b[CE.x] = s.x;
  b[CE.y] = s.y;
  b[CE.vx] = s.vx;
  b[CE.vy] = s.vy;
  b[CE.ax] = s.ax;
  b[CE.ay] = s.ay;
  return b;
}

describe('circular 3D', () => {
  it('the turning plane is horizontal: the model y goes to world −z', () => {
    expect(toWorld(1, 2)).toEqual([1, 0, -2]);
  });

  it('the body on the circle, v tangent and a_ht towards the centre, at the 2D scales', () => {
    for (const p of [
      { r: 1, v: 2 },
      { r: 2.5, v: 3, dir: -1 },
      { r: 0.4, mode: 2, T: 0.5 },
    ]) {
      const c = circular(p);
      const { kv, ka } = circle3d(c);
      const { kit, track, start } = testKit();
      let t = 0.37;
      const sc = buildCircularScene(kit, {
        c,
        place: null,
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      for (t of [0.37, 1.1, 2.9]) {
        sc.tick?.(1 / 60);
        const { at, v, a } = sc.state();
        const m = stateAt(c, t);
        expect(at[0]).toBeCloseTo(m.x, 12);
        expect(at[2]).toBeCloseTo(-m.y, 12);
        expect(len(at)).toBeCloseTo(c.r, 12);
        expect(dot(v, at)).toBeCloseTo(0, 9);
        expect(len(v) * kv).toBeCloseTo(0.45 * c.r, 9);
        expect(dot(a, at) / (len(a) * len(at))).toBeCloseTo(-1, 9);
        expect(len(a) * ka).toBeCloseTo(0.4 * c.r, 9);
        // The name of a_ht stands beside the tip of its arrow, away from v, not on the radius.
        const tag = kit.scene.children.filter((o) => 'element' in o)[1]?.position;
        const off = [0, 1, 2].map(
          (i) =>
            (tag?.toArray()[i] ?? 0) -
            ((at[i] ?? 0) + (i === 1 ? machine3d(c.r).plane : 0) + (a[i] ?? 0) * ka),
        );
        expect(dot(off, a)).toBeCloseTo(0, 9);
        expect(dot(off, v) / len(v)).toBeCloseTo(-0.315 * c.r, 9);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('the machine turns with the engine’s angle and holds the body on the circle', () => {
    for (const p of [
      { r: 0.3, v: 1, phi0: 0.7 },
      { r: 1, v: 2 },
      { r: 6, v: 3, dir: -1 },
    ]) {
      const c = circular(p);
      const { kit, track, start } = testKit();
      let t = 0;
      const sc = buildCircularScene(kit, {
        c,
        place: null,
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      const machine = kit.scene.getObjectByName('circle-machine');
      const body = kit.scene.getObjectByName('circle-body');
      for (t of [0, 0.4, 5]) {
        sc.tick?.(1 / 60);
        const m = stateAt(c, t);
        expect(machine?.rotation.y).toBeCloseTo(m.phi, 12);
        expect(body?.position.toArray()).toEqual(sc.state().at);
        if (machineFor(c.r) !== 'ride') continue;
        // The kart's nose points along its velocity.
        const nose = body
          ?.localToWorld(body.position.clone().set(1, 0, 0))
          .sub(body.getWorldPosition(body.position.clone()));
        const { v } = sc.state();
        expect(dot(nose?.toArray() ?? [], v) / len(v)).toBeCloseTo(1, 9);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('every radius: above the bench or the ground, in view, in budget', () => {
    for (const r of [0.1, LARGEST.turntable, 0.51, LARGEST.roundabout, 2.6, 10]) {
      const id = `r = ${String(r)}`;
      const c = circular({ r, v: 2 });
      const m = machine3d(r);
      const { kit, track, start } = testKit();
      let t = 0;
      const sc = buildCircularScene(kit, {
        c,
        place: testPlace(m.machine === 'turntable' ? 'workshop' : 'field'),
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      expect(m.plane - m.body, id).toBeGreaterThanOrEqual(m.deck - 1e-12);
      for (let i = 0; i < 12; i++) {
        t = (c.T * i) / 12;
        sc.tick?.(1 / 60);
        const [x, , z] = sc.state().at;
        expect(insideFixedPart(kit.scene, x, m.plane, z), id).toBe(false);
      }
      const seen = placeFrameMetrics(
        sc.bounds,
        [0.12, 0, 1],
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      expect(seen.fits, id).toBe(true);
      const drawn = drawStats(kit.scene);
      expect(drawn.calls, id).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(drawn.triangles, id).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });
});
