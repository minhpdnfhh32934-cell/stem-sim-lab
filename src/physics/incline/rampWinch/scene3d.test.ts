import * as THREE from 'three';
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
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { fmtQty } from '@/physics/common/tex';
import { drawStats } from '@/ui/three/drawStats';
import type { Params } from '../../types';
import { IS } from '../engine';
import { WORK_BAR, rampInput } from './model';
import { buildRampWinchScene } from './scene3d';
import { rampWinch } from './scenes';

const VIEW: [number, number, number] = [0, 0, 1];
const start = rampWinch.defaults;
const CASES: Params[] = [
  start,
  { ...start, L: 1.5 },
  { ...start, L: 6 },
  { ...start, L: 1.5, mu: 0.6 },
  { ...start, L: 6, mu: 0.6 },
  { ...start, L: 6, mu: 0 },
  { ...start, L: 1.9, mu: 0.1 },
];

describe('the ramp and its winch in 3D', () => {
  it.each(CASES)('L = $L m, μ = $mu: in the workshop and on a plain stage', (params) => {
    const q = rampInput(params);
    for (const place of [testPlace('workshop'), null]) {
      const { kit, track, start: before } = testKit();
      let state = rampWinch.exactState?.(rampWinch.engineParams?.(params) ?? {}, 0) ?? null;
      const scene = buildRampWinchScene(kit, { place, params, locale: 'vi', read: () => state });
      const named = (name: string) => kit.scene.getObjectByName(name) as THREE.Object3D;
      expect(
        placeFrameMetrics(scene.bounds, VIEW, NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT).fits,
      ).toBe(true);
      const centre = new THREE.Vector3();
      const ramp = new THREE.Vector3(q.cos, q.sin, 0);
      let lowest = NaN;
      for (let i = 0; i <= 16; i++) {
        const t = (q.time * i) / 16;
        state = rampWinch.exactState?.(rampWinch.engineParams?.(params) ?? {}, t) ?? null;
        scene.setTime?.(t);
        kit.scene.updateMatrixWorld(true);
        named('ramp-crate').localToWorld(centre.set(0, 0.3, 0));
        if (i === 0) lowest = centre.y;
        expect(centre.y - lowest).toBeCloseTo(i / 16, 9);
        // The rope runs parallel to the ramp and never through the winch's base.
        const rope = named('cargo-tow-rope');
        const along = new THREE.Vector3(1, 0, 0).applyQuaternion(rope.quaternion);
        expect(along.dot(ramp)).toBeCloseTo(1, 9);
        expect(rope.scale.x).toBeGreaterThan(0.2);
        expect(
          placeLabelOverlaps(scene, VIEW, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
          `t = ${String(t)}`,
        ).toEqual([]);
      }
      expect(state?.[IS.s]).toBe(q.L);
      // The first and the last place of the crate: the same corner of both, h apart.
      const lowest3d = (name: string) => new THREE.Box3().setFromObject(named(name)).min.y;
      expect(lowest3d('ramp-crate-last') - lowest3d('ramp-crate-first')).toBeCloseTo(1, 1);
      for (const name of ['ramp-weight', 'ramp-normal']) expect(named(name).visible).toBe(true);
      // Same useful work on every ramp; the part of friction stands on it, the sum is named.
      const { usefulBar, frictionBar } = scene.state?.() as Record<string, number>;
      expect(usefulBar).toBeCloseTo(WORK_BAR, 9);
      const written = (name: string) => (named(name) as CSS2DObject).element.textContent;
      expect(written('ramp-work-useful-label')).toBe('có ích 392,4 J');
      expect(written('ramp-work-pull-label')).toBe(`AF = ${fmtQty('vi', q.F * q.L, 'J', 4)}`);
      if (q.mu > 0) {
        expect(frictionBar).toBeCloseTo((WORK_BAR * q.mu * q.cos) / q.sin, 9);
        const bar = new THREE.Box3().setFromObject(named('ramp-work-friction'));
        expect(bar.min.y).toBeCloseTo(WORK_BAR, 9);
        expect(bar.max.y).toBeLessThan(2.1);
      } else {
        expect(named('ramp-work-friction').visible).toBe(false);
        expect(named('ramp-friction').visible).toBe(false);
        expect(named('ramp-friction-label').visible).toBe(false);
      }
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, before);
    }
  });

  it('keeps the steep rope clear of the base plate and the deck', () => {
    const { kit } = testKit();
    buildRampWinchScene(kit, {
      place: null,
      params: { ...start, L: 1.5 },
      locale: 'vi',
      read: () => null,
    });
    kit.scene.updateMatrixWorld(true);
    const rope = kit.scene.getObjectByName('cargo-tow-rope') as THREE.Mesh;
    const winch = kit.scene.getObjectByName('cargo-winch') as THREE.Object3D;
    const ray = new THREE.Raycaster();
    const from = new THREE.Vector3(-0.5, 0, 0).applyMatrix4(rope.matrixWorld);
    const to = new THREE.Vector3(0.5, 0, 0).applyMatrix4(rope.matrixWorld);
    ray.set(from, to.clone().sub(from).normalize());
    ray.far = from.distanceTo(to) - 0.05;
    const others: THREE.Object3D[] = [];
    kit.scene.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o !== rope && !o.name.startsWith('place')) others.push(o);
    });
    const hits = ray.intersectObjects(others, false).map((h) => h.object.parent?.name ?? '');
    expect(winch).toBeDefined();
    expect(hits.filter((name) => name !== 'ramp-crate' && name !== 'ramp-pull')).toEqual([]);
  });
});
