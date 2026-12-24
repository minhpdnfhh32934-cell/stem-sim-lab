import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  insideFixedPart,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { drawStats } from '@/ui/three/drawStats';
import type { Params } from '../../types';
import { GLIDER, airInput, airRun, gliders } from './model';
import { buildAirTrackScene } from './scene3d';
import { airTrack } from './scenes';

const VIEW: [number, number, number] = [0, 0, 1];
const start = airTrack.defaults;
const CASES: Params[] = [
  start,
  { ...start, e: 1 },
  { ...start, tau: 0.01, v1: 0.6, m1: 0.5, m2: 0.5 },
  { ...start, m1: 0.5, m2: 0.5, e: 1 },
  { ...start, m1: 0.2, m2: 0.5, e: 1, v1: 0.6 },
  { ...start, m1: 0.5, m2: 0.4, e: 1, v1: 0.3 },
];

interface Shown {
  x1: number;
  x2: number;
  cut: [boolean, boolean];
  timers: string[];
  before: boolean;
  after: boolean;
}

function build(params: Params, place: ReturnType<typeof testPlace> | null) {
  const { kit, track, start: before } = testKit();
  const engineParams = airTrack.engineParams?.(params) ?? {};
  let state: Float64Array | null = null;
  const scene = buildAirTrackScene(kit, { place, params, locale: 'vi', read: () => state });
  const at = (t: number) => {
    state = airTrack.exactState?.(engineParams, t) ?? null;
    scene.setTime?.(t);
    kit.scene.updateMatrixWorld(true);
    return scene.state?.() as Shown;
  };
  return { kit, track, before, scene, at, state: () => state };
}

describe('the air track in 3D', () => {
  it.each(CASES)('m₁ $m1, m₂ $m2, v₁ $v1, e $e: in the workshop and on a plain stage', (params) => {
    const run = airRun(airInput(params));
    for (const place of [testPlace('workshop'), null]) {
      const { kit, track, before, scene, at, state } = build(params, place);
      expect(
        placeFrameMetrics(scene.bounds, VIEW, NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT).fits,
      ).toBe(true);
      for (let i = 0; i <= 16; i++) {
        const shown = at((run.tEnd * i) / 16);
        const now = gliders(state() ?? new Float64Array(10));
        expect(shown.x1).toBe(now.x1);
        expect(shown.x2).toBe(now.x2);
        expect(
          placeLabelOverlaps(scene, VIEW, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
          `t = ${String((run.tEnd * i) / 16)}`,
        ).toEqual([]);
        // Neither the flags nor the bodies ever stand in a gate, the launcher or the stop.
        for (const x of [now.x1, now.x2])
          for (const [dx, y] of [
            [-0.025, 0.914],
            [0.025, 0.914],
            [-GLIDER / 2 + 0.001, 0.855],
            [GLIDER / 2 - 0.001, 0.855],
          ] as const)
            expect(insideFixedPart(kit.scene, x + dx, y, 0), `x = ${String(x)}`).toBe(false);
      }
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, before);
    }
  });

  it('a lamp is lit while a flag cuts its beam, and each timer waits for its flag', () => {
    const run = airRun(airInput(start));
    const { at, kit } = build(start, null);
    expect(at(0)).toMatchObject({ cut: [false, false], timers: ['–', '–', '–'], before: false });
    const middle = run.before.out - run.before.dt / 2;
    expect(at(middle)).toMatchObject({ cut: [true, false], timers: ['–', '–', '–'] });
    const [beam1, beam2] = kit.scene.children.filter((o) => o.name === 'gate-beam');
    expect([beam1?.visible, beam2?.visible]).toEqual([false, true]);
    const next = at(run.before.out + 0.01);
    expect(next).toMatchObject({ cut: [false, false], timers: ['0,111 s', '–', '–'] });
    expect([next.before, next.after]).toEqual([true, false]);
    const between = at(run.after2.out + 0.01);
    expect(between.timers).toEqual(['0,111 s', '–', '0,167 s']);
    expect(between.after).toBe(false);
    const end = at(run.tEnd);
    expect(end.timers).toEqual(['0,111 s', '0,167 s', '0,167 s']);
    expect(end.after).toBe(true);
  });

  it('shows v₁ and v₂ as arrows of one scale, with no arrow for a glider at rest', () => {
    const { kit, at } = build(start, null);
    const seen = (k: number) => {
      const arrow = kit.scene.getObjectByName(`glider-v${String(k)}`) as THREE.Object3D;
      const box = new THREE.Box3().setFromObject(arrow);
      return { visible: arrow.visible, length: box.max.x - box.min.x };
    };
    const run = airRun(airInput(start));
    at(run.tc / 2);
    const { length } = seen(1);
    expect(seen(2).visible).toBe(false);
    at(run.tc + 0.1);
    expect(seen(1).length / length).toBeCloseTo(run.v1After / 0.45, 6);
    expect(seen(2).length).toBeCloseTo(seen(1).length, 9);
  });

  it('the beams cross the path of the flags, above the discs', () => {
    const { kit, at } = build({ ...start, m1: 0.5 }, null);
    at(0);
    const glider = new THREE.Box3().setFromObject(
      kit.scene.getObjectByName('glider-1') as THREE.Object3D,
    );
    const beam = new THREE.Box3().setFromObject(
      kit.scene.getObjectByName('gate-beam') as THREE.Object3D,
    );
    expect(beam.max.y).toBeLessThan(glider.max.y);
    expect(beam.min.z).toBeLessThan(-0.02);
    expect(beam.max.z).toBeGreaterThan(0.02);
    expect(glider.max.x - glider.min.x).toBeCloseTo(GLIDER, 3);
  });
});
