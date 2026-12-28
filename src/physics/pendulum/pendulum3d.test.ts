import * as THREE from 'three';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import type { Params } from '../types';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  insideFixedPart,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { PE, pendulumInput } from './engine';
import { BENCH, bobAt, pendulum3d } from './pendulum3d';
import { buildPendulumScene } from './scene3d';
import { maxAngle, stringStaysTaut } from './scenes';

const texts = { v: 'v', P: 'P', T: 'T' };
const q = pendulumInput({ L: 1.5, theta0: Math.PI / 3, m: 0.5, g: 9.8 });

function buffer(th: number, om: number, thS: number) {
  const b = new Float64Array(6);
  b[PE.th] = th;
  b[PE.om] = om;
  b[PE.thS] = thS;
  b[PE.T] = q.m * (q.g * Math.cos(th) + q.L * om * om);
  return b;
}

describe('pendulum 3D', () => {
  it('the bob is ℓ from the pivot; the arc spans the model’s turning points', () => {
    for (const th of [-1, 0, 0.4, 1.2]) expect(Math.hypot(...bobAt(q, th))).toBeCloseTo(q.L, 12);
    const tm = maxAngle(q) ?? NaN;
    const { arc } = pendulum3d(q);
    expect(arc[0]).toEqual(bobAt(q, -tm));
    expect(arc.at(-1)).toEqual(bobAt(q, tm));
  });

  it('the bob at the engine’s angle, the small-angle ghost, and the frees', () => {
    const { kit, track, start } = testKit();
    let s = buffer(0.5, -1.2, 0.45);
    const sc = buildPendulumScene(kit, { q, place: null, showSmall: true, texts, read: () => s });
    expect(sc.state().bob).toEqual(bobAt(q, 0.5));
    expect(sc.state().small).toEqual(bobAt(q, 0.45));
    s = buffer(-0.3, 2, -0.2);
    sc.tick?.(1 / 60);
    expect(sc.state().th).toBe(-0.3);
    expect(kit.scene.getObjectByName('pendulum-bob')?.position.toArray()).toEqual(bobAt(q, -0.3));
    // T points from the bob to the pivot; P points down.
    const T = kit.scene.getObjectByName('pendulum-T');
    const up = T?.up.clone().applyQuaternion(T.quaternion);
    const [bx, by] = bobAt(q, -0.3);
    expect((up?.x ?? 0) * -bx + (up?.y ?? 0) * -by).toBeCloseTo(q.L, 9);
    const P = kit.scene.getObjectByName('pendulum-P');
    expect(P?.up.clone().applyQuaternion(P.quaternion).y).toBeCloseTo(-1, 9);
    expectAllFreed(kit, track, start);
  });

  it('each arrow starts at the surface of the bob and keeps its length', () => {
    const { kit } = testKit();
    for (const [th, om] of [
      [0.4, 2],
      [-1, -0.7],
    ] as const) {
      const s = buffer(th, om, th);
      buildPendulumScene(kit, { q, place: null, showSmall: false, texts, read: () => s });
      const { r, kv, kf } = pendulum3d(q);
      const [bx, by] = bobAt(q, th);
      for (const [name, length] of [
        ['pendulum-v', q.L * Math.abs(om) * kv],
        ['pendulum-P', q.m * q.g * kf],
        ['pendulum-T', (s[PE.T] ?? NaN) * kf],
      ] as const) {
        const arrow = kit.scene.getObjectsByProperty('name', name).at(-1);
        const [shaft, cone] = arrow?.children ?? [];
        const at = arrow?.position ?? new THREE.Vector3(NaN);
        const way = new THREE.Vector3(0, 1, 0).applyQuaternion(
          arrow?.quaternion ?? new THREE.Quaternion(),
        );
        expect(at.x, name).toBeCloseTo(bx + r * way.x, 9);
        expect(at.y, name).toBeCloseTo(by + r * way.y, 9);
        expect((shaft?.scale.y ?? NaN) + (cone?.scale.y ?? NaN), name).toBeCloseTo(length, 9);
      }
    }
    kit.dispose();
  });

  it('the names of the arrows stand outside the bob, the guide lines are dashed', () => {
    const { kit, track, start } = testKit();
    // Almost at the turning point: v is shorter than the bob's radius.
    const s = buffer(Math.PI / 3, 0.01, Math.PI / 3);
    buildPendulumScene(kit, { q, place: null, showSmall: true, texts, read: () => s });
    const pivot = kit.scene.getObjectByName('pendulum-rig')?.position.y ?? NaN;
    const [bx, by] = bobAt(q, Math.PI / 3);
    const tags = kit.scene.children.filter((o) => 'element' in o);
    expect(tags).toHaveLength(3);
    for (const tag of tags)
      expect(Math.hypot(tag.position.x - bx, tag.position.y - pivot - by)).toBeGreaterThan(
        1.2 * pendulum3d(q).r,
      );
    for (const name of ['pendulum-vertical', 'pendulum-arc'])
      expect((kit.scene.getObjectByName(name) as Line2).material.dashed).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('the thread is read on the protractor at the bob’s own angle as the view opens', () => {
    for (const L of [0.1, 0.5, 1, 1.5, 2.5, 10])
      for (const top of [Math.PI / 3, 2]) {
        const p = pendulumInput({ L, theta0: top, m: 0.5, g: 9.8 });
        const { kit } = testKit();
        const sc = buildPendulumScene(kit, {
          q: p,
          place: testPlace(L > 2.5 ? 'field' : 'workshop'),
          showSmall: false,
          texts,
          read: () => null,
        });
        kit.scene.updateMatrixWorld(true);
        const eye = placeFrameMetrics(
          sc.bounds,
          [0.18, 0, 1],
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        ).camera.position;
        const dial = kit.scene.getObjectByName('protractor') as THREE.Mesh;
        const centre = dial.getWorldPosition(new THREE.Vector3());
        const marks = 0.9 * (dial.geometry as THREE.CircleGeometry).parameters.radius;
        for (const deg of [0, 30, -30, 60, -60]) {
          // Where the eye sees the thread cross the ring of the marks.
          const thread = new THREE.Vector3(...bobAt(p, (deg * Math.PI) / 180));
          let read = NaN;
          for (let i = 1; i <= 2000 && Number.isNaN(read); i++) {
            const at = thread.clone().multiplyScalar(i / 2000);
            at.y += pendulum3d(p).pivot;
            const seen = eye
              .clone()
              .lerp(at, (centre.z - eye.z) / (at.z - eye.z))
              .sub(centre);
            if (Math.hypot(seen.x, seen.y) >= marks)
              read = (Math.atan2(seen.x, -seen.y) * 180) / Math.PI;
          }
          expect(
            Math.abs(read - deg),
            `L = ${String(L)}, ${String(deg)}° reads ${String(read)}°`,
          ).toBeLessThan(1);
        }
        kit.dispose();
      }
  });

  it('no ghost when the lesson hides the small-angle model', () => {
    const { kit, track, start } = testKit();
    const sc = buildPendulumScene(kit, {
      q,
      place: null,
      showSmall: false,
      texts,
      read: () => buffer(0.2, 0, 0.2),
    });
    expect(sc.state().small).toBeNull();
    expect(kit.scene.getObjectByName('pendulum-small')).toBeUndefined();
    expectAllFreed(kit, track, start);
  });

  it('hangs from what its length needs, always by the thread of the model', () => {
    const at = (p: Params) => pendulum3d(pendulumInput({ m: 0.5, g: 9.8, ...p }));
    expect([0.1, 1, 1.5, 2.5, 3, 10].map((L) => at({ L, theta0: 1 }).support)).toEqual([
      'bench',
      'bench',
      'gantry',
      'gantry',
      'tower',
      'tower',
    ]);
    // The protractor is a whole circle once the bob goes higher than the pivot.
    expect(at({ L: 1, theta0: Math.PI / 2 }).full).toBe(false);
    expect(at({ L: 1, theta0: 2 }).full).toBe(true);
    expect(at({ L: 1, theta0: 0, omega0: 10 }).full).toBe(true);
    // Round and round, and a start the model refuses (it goes slack): a string, never a rod that
    // could push. The refused one leaves room at the top for the notice.
    for (const [p, refused] of [
      [{ L: 1, theta0: 0, omega0: 10 }, false],
      [{ L: 1, theta0: 2.5 }, true],
    ] as const) {
      const { kit, track, start } = testKit();
      const input = pendulumInput({ m: 0.5, g: 9.8, ...p });
      expect(stringStaysTaut(input)).toBe(!refused);
      const sc = buildPendulumScene(kit, {
        q: input,
        place: null,
        showSmall: false,
        texts,
        read: () => null,
      });
      expect(kit.scene.getObjectByName('pendulum-thread')).toBeDefined();
      expect(sc.bounds.labelInsets?.top ?? 0).toBe(refused ? 104 : 0);
      expectAllFreed(kit, track, start);
    }
  });

  it('every length and angle: clear of the bench, the floor and the support, in view, in budget', () => {
    // 4 km: from a typed problem, far past the slider.
    for (const L of [0.1, 1, 1.01, 2.5, 2.6, 10, 4e3])
      for (const [theta0, omega0, g] of [
        [Math.PI / 3, 0, 9.8],
        [Math.PI / 2, 0, 25],
        [(179 * Math.PI) / 180, 0, 9.8],
        [0, 10, 1],
        [-0.02, 0, 1],
      ] as const) {
        const id = JSON.stringify({ L, theta0, omega0, g });
        const p = pendulumInput({ L, theta0, omega0, m: 10, g });
        const { kit, track, start } = testKit();
        let th = 0;
        const sc = buildPendulumScene(kit, {
          q: p,
          place: testPlace(L > 2.5 ? 'field' : 'workshop'),
          showSmall: true,
          texts,
          read: () => buffer(th, 1, th),
        });
        const { r, pivot, support } = pendulum3d(p);
        const floor = support === 'bench' ? BENCH : 0;
        const tm = maxAngle(p) ?? Math.PI;
        for (let i = -12; i <= 12; i++) {
          th = (tm * i) / 12;
          sc.tick?.(1 / 60);
          const [x, y] = bobAt(p, th);
          expect(pivot + y - r, id).toBeGreaterThan(floor);
          for (const z of [-r, 0, r])
            expect(insideFixedPart(kit.scene, x, pivot + y, z), `${id} ${String(th)}`).toBe(false);
        }
        // The arrow of the weight ends over the bench or the ground, too.
        expect(r + p.m * p.g * pendulum3d(p).kf, id).toBeLessThan(pivot - L - floor);
        const seen = placeFrameMetrics(
          sc.bounds,
          [0.18, 0, 1],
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
