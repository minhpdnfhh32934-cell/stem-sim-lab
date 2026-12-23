import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import type { Params, PhysicsScene } from '@/physics/types';
import type { CarrierSceneBuilder } from '@/physics/view3d/carrierScene';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { drawStats } from '@/ui/three/drawStats';
import { catchUpInput } from './catchUp/model';
import { catchUp } from './catchUp/scenes';
import { buildCatchUpScene } from './catchUp/scene3d';
import { goAndReturnInput } from './goAndReturn/model';
import { goAndReturn } from './goAndReturn/scenes';
import { buildGoAndReturnScene } from './goAndReturn/scene3d';

const CASES: readonly [string, PhysicsScene, CarrierSceneBuilder, Params, number][] = [
  ['goAndReturn', goAndReturn, buildGoAndReturnScene, goAndReturn.defaults, 16],
  [
    'goAndReturn, past its start',
    goAndReturn,
    buildGoAndReturnScene,
    { L1: 1, v1: 1, t2: 0, L2: 6, v2: 2 },
    4,
  ],
  [
    'goAndReturn, two cones 20 cm apart',
    goAndReturn,
    buildGoAndReturnScene,
    { L1: 6, v1: 1, t2: 0, L2: 5.8, v2: 1 },
    11.8,
  ],
  ['catchUp', catchUp, buildCatchUpScene, catchUp.defaults, 8.5],
  ['catchUp, never', catchUp, buildCatchUpScene, { vB: 1.5, t0: 3, a: 0.2, vmax: 0.5 }, 20 / 3],
];

describe('the warehouse robots in 3D', () => {
  it.each(CASES)(
    '%s: in the workshop and on a plain stage',
    (_name, lesson, build, params, tEnd) => {
      expect(
        (lesson.id === 'catchUp' ? catchUpInput(params) : goAndReturnInput(params)).tEnd,
      ).toBeCloseTo(tEnd, 12);
      const run = lesson.engineParams?.(params) ?? params;
      for (const place of [testPlace('workshop'), null]) {
        const { kit, track, start } = testKit();
        let state = lesson.exactState?.(run, 0) ?? new Float64Array(8);
        const scene = build(kit, {
          params,
          place,
          read: () => state,
          formatDistance: (value) => `${String(Math.round(value * 100) / 100)} m`,
        });
        const at = (name: string) => kit.scene.getObjectByName(name)?.position.x ?? NaN;
        const frame = placeFrameMetrics(
          scene.bounds,
          [0, 0, 1],
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        );
        expect(frame.fits).toBe(true);
        for (let i = 0; i <= 16; i++) {
          const t = (tEnd * i) / 16;
          state = lesson.exactState?.(run, t) ?? state;
          scene.setTime?.(t);
          if (lesson.id === 'catchUp') {
            // The number is read at the front, 0.475 m ahead of the middle.
            expect(at('catch-up-carrier-a') + 0.475).toBeCloseTo(state[0] ?? NaN, 9);
            expect(at('catch-up-carrier-b') + 0.475).toBeCloseTo(state[4] ?? NaN, 9);
          } else expect(at('go-return-carrier')).toBeCloseTo(state[0] ?? NaN, 9);
        }
        const names = placeLabelOverlaps(
          scene,
          [0, 0, 1],
          NEWTON_STAGE_VIEWPORT,
          NEWTON_VIEW_INSETS,
        );
        expect(names).toEqual([]);
        const stats = drawStats(kit.scene);
        expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
    },
  );

  it('drives past its cones, never through them', () => {
    const { kit } = testKit();
    buildGoAndReturnScene(kit, {
      params: goAndReturn.defaults,
      place: null,
      read: () => null,
      formatDistance: String,
    });
    const cones = kit.scene.getObjectByName('go-return-cones') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < cones.count; i++) {
      cones.getMatrixAt(i, matrix);
      // Half the robot's width and the cone's radius.
      expect(Math.abs(new THREE.Vector3().setFromMatrixPosition(matrix).z)).toBeGreaterThan(
        0.35 + 0.1,
      );
    }
  });
});
