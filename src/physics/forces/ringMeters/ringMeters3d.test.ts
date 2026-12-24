// @vitest-environment jsdom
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
import { meterForces, readings, ringInput } from './model';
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

describe('ringMeters in 3D', () => {
  it('fits the still frame with its labels apart, within the budget, and frees everything', () => {
    for (const p of SETTINGS)
      for (const locale of ['vi', 'en'] as const) {
        const place = locale === 'vi' ? testPlace('workshop') : null;
        const { kit, track, start } = testKit();
        const scene = buildRingMetersScene(kit, { q: ringInput(p), place, locale });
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
      const scene = buildRingMetersScene(kit, { q, place: null, locale: 'vi' });
      const tag = scene.kit.scene.getObjectByName('ring-cord-force');
      expect((tag as CSS2DObject | undefined)?.element.textContent).toBe('Fc = 4 N');
      kit.dispose();
    }
  });

  it('keeps meters and arrows on the board, and the arrows 8 cm per newton read', () => {
    for (const p of SETTINGS) {
      const { kit } = testKit();
      const q = ringInput(p);
      const { feet, tips } = buildRingMetersScene(kit, { q, place: null, locale: 'vi' }).state();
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
      buildRingMetersScene(kit, { q: ringInput(p), place: null, locale: 'vi' });
    const wide = build({ a1: rad(75), a2: rad(75), Fc: 5 });
    const near = build({ a1: rad(15), a2: rad(15), Fc: 2 });
    expect(wide.bounds).toEqual(near.bounds);
    // A file with angles that cannot be solved: the stage says why, the picture must not fail.
    expect(build({ a1: 0, a2: 0 }).bounds).toEqual(near.bounds);
    const { F1 } = meterForces(ringInput({ a1: rad(15), a2: rad(15), Fc: 2 }));
    // Half the gap between the tubes at their inner ends, against the radius of a tube.
    const inner = RING_SIZE.ring + RING_SIZE.string + 2 * RING_SIZE.hook + RING_SIZE.neck + F1 / 50;
    expect(inner * Math.sin(rad(15))).toBeGreaterThan(0.026);
    kit.dispose();
  });
});
