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

  it('stands out from the photo: near, on a mat of its own, in the colour of its curve', () => {
    const builds = [
      ['catch-up-carrier-a', '--chart-2', catchUp, buildCatchUpScene],
      ['catch-up-carrier-b', '--chart-5', catchUp, buildCatchUpScene],
      ['go-return-carrier', '--chart-2', goAndReturn, buildGoAndReturnScene],
    ] as const;
    for (const [name, token, lesson, build] of builds) {
      const { kit } = testKit();
      const scene = build(kit, {
        params: lesson.defaults,
        place: null,
        read: () => null,
        formatDistance: String,
      });
      const cover = kit.scene.getObjectByName(`${name}-cover`) as THREE.Mesh;
      const material = cover.material as THREE.MeshStandardMaterial;
      expect(material.color.getHex()).toBe(new THREE.Color(kit.color(token)).getHex());
      // The feet of the photo's saws lie 13.7° under the horizon: the mat reaches nearer.
      const frame = placeFrameMetrics(
        scene.bounds,
        [0, 0, 1],
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      const mat = kit.scene.getObjectByName('carrier-mat') as THREE.Mesh;
      const near = mat.position.z + mat.scale.z / 2;
      const down = (Math.atan(1.6 / (frame.cameraDistance - near)) * 180) / Math.PI;
      expect(down).toBeGreaterThan(13.7);
    }
  });

  it('writes the end mark beside its cone, in a second row only next to another cone', () => {
    const rowOf = (params: Params) => {
      const { kit } = testKit();
      buildGoAndReturnScene(kit, { params, place: null, read: () => null, formatDistance: String });
      return kit.scene.getObjectByName('go-return-end-label')?.position.z;
    };
    expect(rowOf(goAndReturn.defaults)).toBe(0.78);
    expect(rowOf({ ...goAndReturn.defaults, L1: 6, L2: 5.8 })).toBe(1.2);
    expect(rowOf({ ...goAndReturn.defaults, L1: 6, L2: 0.3 })).toBe(1.2);
  });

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
