// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { drawStats } from '@/ui/three/drawStats';
import { HANG, hanging, tensions } from './model';
import { BEAM_HEIGHT, buildTensionScene } from './scene3d';

const D = Math.PI / 180;
const front: [number, number, number] = [0, 0, 1];
const angles = [0, 1, 10, 30, 45, 60, 75, 80, 85];
const SETTINGS = [
  ...[0.1, 50].map((m) => ({ strings: 1, m, g: 9.81 })),
  ...angles.flatMap((a1) =>
    angles.flatMap((a2) =>
      a1 + a2 === 0
        ? []
        : [0.1, 50].map((m) => ({ strings: 2, m, a1: a1 * D, a2: a2 * D, g: 9.81 })),
    ),
  ),
];

describe('the hanging lamp in 3D', () => {
  it('fits the still frame with its labels apart, within the budget, and frees everything', () => {
    for (const p of SETTINGS)
      for (const locale of ['vi', 'en'] as const) {
        const place = locale === 'vi' ? testPlace('workshop') : null;
        const { kit, track, start } = testKit();
        const scene = buildTensionScene(kit, { h: hanging(p), place, locale });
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

  it('hangs the lamp over the floor, and points every tension along its cable below the beam', () => {
    for (const p of SETTINGS) {
      const { kit } = testKit();
      const h = hanging(p);
      const { knot, hooks, tips, lampBottom } = buildTensionScene(kit, {
        h,
        place: null,
        locale: 'vi',
      }).state();
      const { T1, T2 } = tensions(h);
      expect(lampBottom).toBeGreaterThan(1);
      const lengths = tips.map((tip, i) => {
        const [x, y] = [tip[0] - knot[0], tip[1] - knot[1]];
        const [X, Y] = [(hooks[i]?.[0] ?? 0) - knot[0], (hooks[i]?.[1] ?? 0) - knot[1]];
        expect(Math.abs(x * Y - y * X)).toBeLessThan(1e-12);
        expect(tip[1]).toBeLessThan(BEAM_HEIGHT);
        return Math.hypot(x, y);
      });
      // One scale: the arrows are to each other as the tensions.
      if (h.two) expect((lengths[0] ?? 0) * T2).toBeCloseTo((lengths[1] ?? 0) * T1, 9);
      kit.dispose();
    }
  });

  it('moves back only for a cable that needs the whole beam, and draws a refused setting too', () => {
    const { kit } = testKit();
    const bounds = (a1: number, a2: number) =>
      buildTensionScene(kit, {
        h: hanging({ m: 2, g: 9.81, a1: a1 * D, a2: a2 * D }),
        place: null,
        locale: 'vi',
      }).bounds;
    expect(bounds(30, 60)).toEqual(bounds(85, 85));
    expect(bounds(0, 85).radius).toBeGreaterThan(HANG.beam);
    kit.dispose();
    // Two vertical cables: no tension is known, so none is drawn or named.
    const refused = testKit().kit;
    const h = hanging({ m: 2, g: 9.81, a1: 0, a2: 0 });
    const { tips } = buildTensionScene(refused, { h, place: null, locale: 'vi' }).state();
    expect(tips).toEqual([]);
    expect(refused.scene.getObjectByName('tension-value-T_1')).toBeUndefined();
    refused.dispose();
  });
});
