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
import * as THREE from 'three';
import { drawStats } from '@/ui/three/drawStats';
import { TensionEngine } from './engine';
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

const still = () => null;

describe('the hanging lamp in 3D', () => {
  it('a whole run: labels apart, pulls along their cables, nothing built, the start again at the end', () => {
    for (const p of SETTINGS) {
      const { kit, track, start } = testKit();
      const engine = new TensionEngine();
      engine.reset(p);
      const state = new Float64Array(engine.stateSize);
      const h = hanging(p);
      const scene = buildTensionScene(kit, { h, place: null, locale: 'vi', read: () => state });
      const calls = drawStats(kit.scene).calls;
      const first = scene.state();
      const text = () =>
        ['tension-value-T_1', 'tension-value-T_2', 'tension_1-angle', 'tension_2-angle'].map(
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
        const { knot, hooks, tips } = scene.state();
        expect(knot).toEqual(first.knot);
        for (const [i, tip] of tips.entries()) {
          const [x, y] = [tip[0] - knot[0], tip[1] - knot[1]];
          const [X, Y] = [(hooks[i]?.[0] ?? 0) - knot[0], (hooks[i]?.[1] ?? 0) - knot[1]];
          expect(Math.abs(x * Y - y * X), at).toBeLessThan(1e-12);
          expect(tip[1], at).toBeLessThan(BEAM_HEIGHT);
        }
        // Each cable runs from the knot to its hook.
        if (t === 5 && h.two) {
          expect(hooks[0]?.[0]).toBeCloseTo((knot[1] - BEAM_HEIGHT) * Math.tan(h.a1 / 4), 9);
          expect(hooks[1]?.[0]).toBeCloseTo((BEAM_HEIGHT - knot[1]) * Math.tan(h.a2 / 4), 9);
          expect(text()).not.toEqual(words);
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
        const scene = buildTensionScene(kit, { h: hanging(p), place, locale, read: still });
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

  it('hangs the hooks below the title of the stage (42 px), beside or under its 3D / 2D switch', () => {
    const viewport = { width: 808, height: 427, fov: 50 };
    for (const right of [0, 158])
      for (const a2 of [60, 85]) {
        const { kit } = testKit();
        const h = hanging({ m: 2, g: 9.81, a1: a2 === 60 ? 30 * D : 0, a2: a2 * D });
        const scene = buildTensionScene(kit, { h, place: null, locale: 'vi', read: still });
        const { camera } = placeFrameMetrics(
          scene.bounds,
          front,
          { top: 0, right, bottom: 60, left: 0 },
          viewport,
        );
        for (const [x] of scene.state().hooks) {
          const { y } = new THREE.Vector3(x, BEAM_HEIGHT + 0.05, 0.07).project(camera);
          expect(((1 - y) / 2) * viewport.height).toBeGreaterThan(44);
        }
        // α₂, right of its hook, stands below the buttons at the right end (they end at 105 px).
        if (a2 === 60) {
          const { y } = (kit.scene.getObjectByName('tension_2-angle') as CSS2DObject).position
            .clone()
            .project(camera);
          expect(((1 - y) / 2) * viewport.height - 12).toBeGreaterThan(105);
        }
        kit.dispose();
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
        read: still,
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
        read: still,
      }).bounds;
    expect(bounds(30, 60)).toEqual(bounds(85, 85));
    expect(bounds(0, 85).radius).toBeGreaterThan(HANG.beam);
    kit.dispose();
    // Two vertical cables: no tension is known, so none is drawn or named.
    const refused = testKit().kit;
    const h = hanging({ m: 2, g: 9.81, a1: 0, a2: 0 });
    const { tips } = buildTensionScene(refused, {
      h,
      place: null,
      locale: 'vi',
      read: still,
    }).state();
    expect(tips).toEqual([]);
    expect(refused.scene.getObjectByName('tension-value-T_1')).toBeUndefined();
    refused.dispose();
  });
});
