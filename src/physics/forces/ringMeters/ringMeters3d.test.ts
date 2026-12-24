// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import type { Params } from '@/physics/types';
import { drawStats } from '@/ui/three/drawStats';
import { RingMetersEngine, ringNow } from './engine';
import {
  meterDirection,
  meterForces,
  meterLine,
  metersOnBoard,
  readings,
  ringInput,
} from './model';
import { O_HEIGHT, buildRingMetersScene } from './scene3d';
import { RING_SIZE } from './variants';

const rad = (deg: number) => (deg * Math.PI) / 180;
const front: [number, number, number] = [0, 0, 1];
const SETTINGS = [1, 2].flatMap((pull) =>
  [15, 30, 45, 60, 75].flatMap((a1) =>
    [15, 45, 75].flatMap((a2) =>
      [2, 5].flatMap((Fc) =>
        [0.05, 0.2].map((div) => ({ pull, a1: rad(a1), a2: rad(a2), Fc, div })),
      ),
    ),
  ),
);

const still = () => null;

describe('ringMeters in 3D', () => {
  it('a whole run: labels apart, tubes and arrows with the forces, nothing built, back at the start', () => {
    for (const p of SETTINGS) {
      const { kit, track, start } = testKit();
      const engine = new RingMetersEngine();
      engine.reset(p);
      const state = new Float64Array(engine.stateSize);
      const q = ringInput(p);
      const scene = buildRingMetersScene(kit, {
        q,
        place: null,
        locale: 'vi',
        read: () => state,
      });
      const calls = drawStats(kit.scene).calls;
      const first = scene.state();
      const text = () =>
        ['ring-reading-1', 'ring-reading-2', 'ring-angle_1', 'ring-angle_2'].map(
          (name) =>
            (kit.scene.getObjectByName(name) as CSS2DObject | undefined)?.element.textContent,
        );
      const words = text();
      const next = () => {
        const probe = new THREE.BufferGeometry();
        probe.dispose();
        return probe.id;
      };
      const made = next();
      const held = new THREE.Vector3();
      for (let t = 0; t <= 10; t += 0.5) {
        engine.writeState(state, t);
        engine.readState(state);
        scene.setTime?.(t);
        const at = `${JSON.stringify(p)} ${String(t)} s`;
        expect(
          placeLabelOverlaps(scene, front, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
          at,
        ).toEqual([]);
        expect(drawStats(kit.scene).calls, at).toBe(calls);
        const now = ringNow(state, q);
        const { feet, tips } = scene.state();
        const read = readings(now);
        (q.two ? [read.r1, read.r2, read.R] : [read.r]).forEach((force, i) => {
          const [x = 0, y = 0] = tips[i] ?? [];
          expect(Math.hypot(x, y - O_HEIGHT) / RING_SIZE.arrowPerNewton, at).toBeCloseTo(force, 9);
        });
        // The held hook really is where the model puts the end of the tube, short of the magnet.
        kit.scene.updateMatrixWorld(true);
        for (const [i, meter] of metersOnBoard(now).entries()) {
          kit.scene.getObjectByName(`ring-meter-${String(i + 1)}-held`)?.getWorldPosition(held);
          const { outer, foot } = meterLine(meter.F);
          const [ux, uy] = meterDirection(meter.side, meter.a);
          expect(held.x, at).toBeCloseTo(outer * ux, 9);
          expect(held.y - O_HEIGHT, at).toBeCloseTo(outer * uy, 9);
          expect(feet[i]?.[0], at).toBeCloseTo(foot * ux, 9);
        }
      }
      expect(next() - made).toBe(1);
      expect(scene.state()).toEqual(first);
      expect(text()).toEqual(words);
      expectAllFreed(kit, track, start);
    }
  });

  it('fits the still frame with its labels apart, within the budget, and frees everything', () => {
    for (const p of SETTINGS)
      for (const locale of ['vi', 'en'] as const) {
        const place = locale === 'vi' ? testPlace('workshop') : null;
        const { kit, track, start } = testKit();
        const scene = buildRingMetersScene(kit, { q: ringInput(p), place, locale, read: still });
        const at = JSON.stringify(p);
        expect(
          placeFrameMetrics(scene.bounds, front, NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT).fits,
          at,
        ).toBe(true);
        expect(
          placeLabelOverlaps(scene, front, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
          at,
        ).toEqual([]);
        const stats = drawStats(kit.scene);
        expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
  });

  it('writes the pull of the cord beside it, whichever way the ring is held', () => {
    for (const pull of [1, 2]) {
      const { kit } = testKit();
      const q = ringInput({ pull });
      const scene = buildRingMetersScene(kit, { q, place: null, locale: 'vi', read: still });
      const tag = scene.kit.scene.getObjectByName('ring-cord-force');
      expect((tag as CSS2DObject | undefined)?.element.textContent).toBe('Fc = 4 N');
      kit.dispose();
    }
  });

  it('keeps meters and arrows on the board, and the arrows 8 cm per newton read', () => {
    for (const p of SETTINGS) {
      const { kit } = testKit();
      const q = ringInput(p);
      const { feet, tips } = buildRingMetersScene(kit, {
        q,
        place: null,
        locale: 'vi',
        read: still,
      }).state();
      const { board } = RING_SIZE;
      for (const [x, y] of [...feet, ...tips]) {
        expect(Math.abs(x)).toBeLessThan(board.width / 2);
        expect(y).toBeGreaterThan(O_HEIGHT - board.belowO);
        expect(y).toBeLessThan(O_HEIGHT - board.belowO + board.height);
      }
      const { r1, r2, r, R } = readings(q);
      const lengths = tips.map(([x, y]) => Math.hypot(x, y - O_HEIGHT) / RING_SIZE.arrowPerNewton);
      (q.two ? [r1, r2, R] : [r]).forEach((force, i) => {
        expect(lengths[i]).toBeCloseTo(force, 9);
      });
      kit.dispose();
    }
  });

  it('never moves its camera with a value, and two meters 30° apart do not touch', () => {
    const { kit } = testKit();
    const build = (p: Params) =>
      buildRingMetersScene(kit, { q: ringInput(p), place: null, locale: 'vi', read: still });
    const wide = build({ a1: rad(75), a2: rad(75), Fc: 5 });
    const near = build({ a1: rad(15), a2: rad(15), Fc: 2 });
    expect(wide.bounds).toEqual(near.bounds);
    // A file with angles that cannot be solved: the stage says why, the picture must not fail.
    const broken = build({ a1: 0, a2: 0 });
    expect(broken.bounds).toEqual(near.bounds);
    kit.scene.traverse((o) => {
      const placed = [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()];
      expect(placed.every(Number.isFinite), o.name).toBe(true);
    });
    const { F1 } = meterForces(ringInput({ a1: rad(15), a2: rad(15), Fc: 2 }));
    // Half the gap between the tubes at their inner ends, against the radius of a tube.
    const inner = RING_SIZE.ring + RING_SIZE.string + 2 * RING_SIZE.hook + RING_SIZE.neck + F1 / 50;
    expect(inner * Math.sin(rad(15))).toBeGreaterThan(0.026);
    kit.dispose();
  });
});
