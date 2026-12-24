// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { dopri5 } from '@/core/ode/dopri5';
import { createEngine } from '@/core/sim/engine';
import '@/workers/engines';
import { compareCheck } from '@/physics/tolerance';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '@/physics/view3d/placeTesting';
import { drawStats } from '@/ui/three/drawStats';
import { kiteBalance } from './scenes';
import { kiteBalanceInput, kiteForces, kiteLayout, kitePointer, kiteTail } from './model';
import { buildKiteBalanceScene } from './scene3d';
import { KITE_BALANCE_LENGTH, KITE_LENGTH, KITE_RUN_LENGTH, KITE_STRING_LENGTH } from './variants';

const rad = (deg: number) => (deg * Math.PI) / 180;
const CORNERS = [0.1, 0.3, 1].flatMap((m) =>
  [1, 10, 20].flatMap((T) => [20, 50, 80].map((deg) => ({ m, T, theta: rad(deg) }))),
);
const dir: [number, number, number] = [-0.4, 0, 1];
const answer = (p: object, id: string) =>
  kiteBalance
    .solve({ ...kiteBalance.defaults, g: 9.81, ...p }, 'vi')
    .answers.find((a) => a.id === id)?.value ?? Number.NaN;

describe('kiteBalance', () => {
  it('agrees with the other route over every slider and from the Moon to Jupiter', () => {
    for (const p of CORNERS)
      for (const g of [1.62, 9.8, 24.8])
        for (const a of kiteBalance.solve({ ...p, g }, 'vi').answers) {
          expect(a.check, a.id).toBeDefined();
          expect(compareCheck(a.value, a.check ?? NaN).agrees, `${a.id} ${JSON.stringify(p)}`).toBe(
            true,
          );
        }
  });

  it('is exact at every corner, wherever it stands', () => {
    for (const p of CORNERS)
      for (const g of [1.62, 9.8, 9.81, 24.8])
        expect(kiteBalance.scienceCard({ ...p, g }).confidence, JSON.stringify({ ...p, g })).toBe(
          'exact',
        );
  });

  it('the kite of the 2D picture is picked where it is drawn', () => {
    const p = { ...kiteBalance.defaults, g: 9.81 };
    const at = kiteBalance.bodies[0]?.position(new Float64Array(4), p);
    const [x, y] = kiteLayout(kiteBalanceInput(p)).centre;
    expect(at).toEqual({ x, y });
    expect(y).toBeGreaterThan(2);
  });

  it('the lift is the weight and the string’s downward pull; the drag does not depend on the mass', () => {
    expect(answer({}, 'lift')).toBeCloseTo(0.3 * 9.81 + 10 * Math.sin(rad(50)), 12);
    expect(answer({}, 'drag')).toBeCloseTo(answer({ m: 0.6 }, 'drag'), 12);
    expect(answer({}, 'lift')).toBeGreaterThan(0.3 * 9.81);
  });

  it('stays still in the engine for the whole run, as the replay says', async () => {
    const engine = await createEngine(kiteBalance.engineId);
    for (const p of CORNERS) {
      const full = { ...p, g: 9.81 };
      engine.reset(kiteBalance.engineParams?.(full) ?? full);
      while (!(engine.finished?.() ?? false)) engine.step();
      expect(engine.time()).toBeCloseTo(KITE_RUN_LENGTH, 6);
      const out = new Float64Array(engine.stateSize);
      engine.readState(out);
      expect([...out]).toEqual([...(kiteBalance.exactState?.(full, engine.time()) ?? [])]);
      // The forces of the picture, put together again: weight, string, lift and drag of the wind.
      const f = kiteForces(kiteBalanceInput(full));
      const ax = (f.drag - p.T * Math.cos(p.theta)) / p.m;
      const ay = (f.lift - p.m * full.g - p.T * Math.sin(p.theta)) / p.m;
      const ref = dopri5(
        (_t, y, dy) => {
          dy.set([y[2] ?? 0, y[3] ?? 0, ax, ay]);
        },
        [0, 0, 0, 0],
        0,
        KITE_RUN_LENGTH,
        { rtol: 1e-12, atol: 1e-14 },
      );
      for (const [i, value] of out.entries()) expect(ref.y[i]).toBeCloseTo(value, 9);
    }
  });
});

describe('kiteBalance in 3D', () => {
  it('is joined from the stake to the tail and keeps clear of the ground at every angle', () => {
    for (const p of CORNERS) {
      const q = kiteBalanceInput({ ...p, g: 9.81 });
      const L = kiteLayout(q);
      const gap = (a: readonly number[], b: readonly number[]) =>
        Math.hypot(...a.map((x, i) => x - (b[i] ?? 0)));
      expect(gap(L.stake, L.balanceEnd)).toBeCloseTo(KITE_BALANCE_LENGTH, 9);
      expect(gap(L.balanceEnd, L.bridle)).toBeCloseTo(KITE_STRING_LENGTH, 9);
      expect(gap(kiteTail(q, 0), L.centre)).toBeCloseTo(KITE_LENGTH / 2, 9);
      expect(kitePointer(q.T)).toBeLessThan(KITE_BALANCE_LENGTH);
      for (let i = 0; i <= 10; i += 1) expect(kiteTail(q, i / 10)[1]).toBeGreaterThan(0.3);
      // The sail stands square to the whole force of the wind.
      const f = kiteForces(q);
      expect(L.tangent[0] * f.drag + L.tangent[1] * f.lift).toBeCloseTo(0, 9);
    }
  });

  it('the balance, its rings and the string lie in one line, the scale in front of the tube', () => {
    const { kit, track, start } = testKit();
    const p = { m: 0.3, T: 10, theta: rad(50), g: 9.81 };
    buildKiteBalanceScene(kit, { p, place: null, locale: 'vi' });
    kit.scene.updateMatrixWorld(true);
    const L = kiteLayout(kiteBalanceInput(p));
    const at = (name: string) => kit.scene.getObjectByName(name)?.position.toArray();
    expect(at('kite-stake-hook')).toEqual([...L.stake]);
    expect(at('kite-balance-ring')).toEqual([...L.balanceEnd]);
    expect(L.balanceEnd[2]).toBe(0);
    // Looked at from the front: what is nearest at a share of the way along the tube.
    const nearest = (share: number) => {
      const [x, y] = [0, 1].map(
        (i) => (L.stake[i] ?? 0) + share * ((L.balanceEnd[i] ?? 0) - (L.stake[i] ?? 0)),
      );
      return new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1))
        .intersectObjects(kit.scene.children, true)
        .find((hit) => hit.object instanceof THREE.InstancedMesh)?.point.z;
    };
    // Between two marks the tube itself, at the reading the pointer in front of it.
    const tube = nearest(0.4) ?? NaN;
    expect(tube).toBeGreaterThan(0.02);
    expect(tube).toBeLessThan(0.028);
    expect(nearest(kitePointer(p.T) / KITE_BALANCE_LENGTH)).toBeGreaterThan(tube + 0.005);
    expectAllFreed(kit, track, start);
  });

  it('is in view with its force names apart, within the budget, and frees everything', () => {
    for (const locale of ['vi', 'en'] as const)
      for (const p of CORNERS) {
        const { kit, track, start } = testKit();
        const scene = buildKiteBalanceScene(kit, {
          p: { ...p, g: 9.81 },
          place: testPlace('field'),
          locale,
        });
        const frame = placeFrameMetrics(
          scene.bounds,
          dir,
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        );
        expect(frame.fits, JSON.stringify(p)).toBe(true);
        expect(
          placeLabelOverlaps(scene, dir, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
          JSON.stringify(p),
        ).toEqual([]);
        // The name of R (25 × 24 px, right of and above its tip) is clear of the title of the stage,
        // which starts at 505 px and ends at 43 px down. Only the caption takes room on this stage.
        const room = { top: 0, right: 0, bottom: 60, left: 0 };
        const { camera } = placeFrameMetrics(scene.bounds, dir, room, NEWTON_STAGE_VIEWPORT);
        const R = kit.scene.getObjectByName('kite-air-resultant-label')?.position.clone();
        const { x = NaN, y = NaN } = R?.project(camera) ?? {};
        const right = ((x + 1) / 2) * NEWTON_STAGE_VIEWPORT.width + 28;
        const top = ((1 - y) / 2) * NEWTON_STAGE_VIEWPORT.height - 28;
        expect(right < 505 || top > 43, `R at ${String([right, top])} ${JSON.stringify(p)}`).toBe(
          true,
        );
        const sail = kit.scene.getObjectByName('kite-diamond') as THREE.Object3D;
        kit.scene.updateMatrixWorld(true);
        const ends = [-0.5, 0.5].map((x) =>
          sail.localToWorld(new THREE.Vector3(x * KITE_LENGTH, 0, 0)).project(frame.camera),
        );
        const px = Math.hypot(
          (((ends[1]?.x ?? 0) - (ends[0]?.x ?? 0)) * NEWTON_STAGE_VIEWPORT.width) / 2,
          (((ends[1]?.y ?? 0) - (ends[0]?.y ?? 0)) * NEWTON_STAGE_VIEWPORT.height) / 2,
        );
        expect(px, JSON.stringify(p)).toBeGreaterThan(25);
        const stats = drawStats(kit.scene);
        expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
  });
});
