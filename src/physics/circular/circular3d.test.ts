import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  insideFixedPart,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { HUD, STAGE } from '../gas/openingView';
import { LARGEST, SIDE, circle3d, digitsFor, machine3d, machineFor, toWorld } from './circular3d';
import { CE } from './engine';
import { circular, stateAt } from './model';
import { buildCircularScene } from './scene3d';

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);
const len = (a: number[]) => Math.hypot(...a);

function buffer(c: ReturnType<typeof circular>, t: number) {
  const s = stateAt(c, t);
  const b = new Float64Array(7);
  b[CE.phi] = s.phi;
  b[CE.x] = s.x;
  b[CE.y] = s.y;
  b[CE.vx] = s.vx;
  b[CE.vy] = s.vy;
  b[CE.ax] = s.ax;
  b[CE.ay] = s.ay;
  return b;
}

describe('circular 3D', () => {
  it('the turning plane is horizontal: the model y goes to world −z', () => {
    expect(toWorld(1, 2)).toEqual([1, 0, -2]);
  });

  it('the body on the circle, v tangent and a_ht towards the centre, at the 2D scales', () => {
    for (const p of [
      { r: 1, v: 2 },
      { r: 2.5, v: 3, dir: -1 },
      { r: 0.4, mode: 2, T: 0.5 },
    ]) {
      const c = circular(p);
      const { kv, ka } = circle3d(c);
      const { kit, track, start } = testKit();
      let t = 0.37;
      const sc = buildCircularScene(kit, {
        c,
        place: null,
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      for (t of [0.37, 1.1, 2.9]) {
        sc.tick?.(1 / 60);
        const { at, v, a } = sc.state();
        const m = stateAt(c, t);
        expect(at[0]).toBeCloseTo(m.x, 12);
        expect(at[2]).toBeCloseTo(-m.y, 12);
        expect(len(at)).toBeCloseTo(c.r, 12);
        expect(dot(v, at)).toBeCloseTo(0, 9);
        expect(len(v) * kv).toBeCloseTo(0.45 * c.r, 9);
        expect(dot(a, at) / (len(a) * len(at))).toBeCloseTo(-1, 9);
        expect(len(a) * ka).toBeCloseTo(0.4 * c.r, 9);
        // The name of a_ht stands beside the tip of its arrow, away from v, not on the radius.
        const tag = kit.scene.children.filter((o) => 'element' in o)[1]?.position;
        const off = [0, 1, 2].map(
          (i) =>
            (tag?.toArray()[i] ?? 0) -
            ((at[i] ?? 0) + (i === 1 ? machine3d(c.r).plane : 0) + (a[i] ?? 0) * ka),
        );
        expect(dot(off, a)).toBeCloseTo(0, 9);
        expect(dot(off, v) / len(v)).toBeCloseTo(-0.75 * 0.45 * c.r, 9);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('the machine turns with the engine’s angle and holds the body on the circle', () => {
    for (const p of [
      { r: 0.3, v: 1, phi0: 0.7 },
      { r: 1, v: 2 },
      { r: 6, v: 3, dir: -1 },
    ]) {
      const c = circular(p);
      const { kit, track, start } = testKit();
      let t = 0;
      const sc = buildCircularScene(kit, {
        c,
        place: null,
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      const machine = kit.scene.getObjectByName('circle-machine');
      const body = kit.scene.getObjectByName('circle-body');
      for (t of [0, 0.4, 5]) {
        sc.tick?.(1 / 60);
        const m = stateAt(c, t);
        expect(machine?.rotation.y).toBeCloseTo(m.phi, 12);
        expect(body?.position.toArray()).toEqual(sc.state().at);
        if (machineFor(c.r) !== 'ride') continue;
        // The kart's nose points along its velocity.
        const nose = body
          ?.localToWorld(body.position.clone().set(1, 0, 0))
          .sub(body.getWorldPosition(body.position.clone()));
        const { v } = sc.state();
        expect(dot(nose?.toArray() ?? [], v) / len(v)).toBeCloseTo(1, 9);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('nothing comes between the reader and the body in a whole turn', () => {
    for (const r of [0.1, 0.3, LARGEST.turntable, 0.51, 1, LARGEST.roundabout, 2.6, 6, 10])
      for (const photo of [true, false]) {
        const c = circular({ r, v: 2 });
        const m = machine3d(r);
        const { kit, track, start } = testKit();
        let t = 0;
        const sc = buildCircularScene(kit, {
          c,
          place: photo ? testPlace(m.machine === 'turntable' ? 'workshop' : 'field') : null,
          texts: { v: 'v', a: 'a', omega: 'ω' },
          read: () => buffer(c, t),
        });
        const eye = placeFrameMetrics(
          sc.bounds,
          [SIDE[0], 0, SIDE[1]],
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        ).camera.position;
        // Every solid but the body itself; the arrows are drawn over the picture.
        const solids: THREE.Object3D[] = [];
        kit.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh) || o instanceof Line2) return;
          for (let p: THREE.Object3D | null = o; p; p = p.parent)
            if (['circle-body', 'circle-v', 'circle-a'].includes(p.name)) return;
          solids.push(o);
        });
        expect(solids.length).toBeGreaterThan(4);
        const ray = new THREE.Raycaster();
        for (let i = 0; i < 72; i++) {
          t = (c.T * i) / 72;
          sc.tick?.(1 / 60);
          kit.scene.updateMatrixWorld(true);
          const [x, , z] = sc.state().at;
          // The middle of the body and its upper half; the arm goes into the kart from the side.
          for (const up of [0, 0.7]) {
            const to = new THREE.Vector3(x, m.plane + up * m.body, z).sub(eye);
            const far = to.length() - (m.machine === 'ride' ? 0.6 * m.kart : 1.05 * m.body);
            ray.set(eye, to.normalize());
            ray.far = far;
            const hit = ray.intersectObjects(solids, false);
            expect(hit.length, `r = ${String(r)}, ${String(5 * i)}°`).toBe(0);
          }
        }
        expectAllFreed(kit, track, start);
      }
  });

  it('the board with ω stands whole in every picture, the dial still over half as wide', () => {
    const sizes = [
      STAGE,
      { width: 808, height: 560 },
      { width: 1100, height: 620 },
      { width: 1360, height: 740 },
    ];
    for (const r of [0.1, 0.3, 1, 2.5, 2.6, 6, 10]) {
      const c = circular({ r, v: 2 });
      const { kit } = testKit();
      const sc = buildCircularScene(kit, {
        c,
        place: testPlace(r < 1 ? 'workshop' : 'field'),
        texts: { v: 'v', a: 'a_ht, F_ht', omega: 'ω' },
        read: () => buffer(c, 0),
      });
      kit.scene.updateMatrixWorld(true);
      const plate = kit.scene.getObjectByName('mass-plate') as THREE.Mesh;
      const { plane, dial } = machine3d(r);
      const across = new THREE.Vector3(SIDE[1], 0, -SIDE[0]).normalize().multiplyScalar(dial);
      for (const size of sizes) {
        const { camera } = placeFrameMetrics(sc.bounds, [SIDE[0], 0, SIDE[1]], HUD, {
          ...size,
          fov: 50,
        });
        const at = `r = ${String(r)}, ${JSON.stringify(size)}`;
        // The dark edge round the plate too.
        for (const x of [-0.53, 0.53])
          for (const y of [-0.6, 0.6]) {
            const p = plate.localToWorld(new THREE.Vector3(x, y, 0)).project(camera);
            expect(Math.abs(p.x), at).toBeLessThan(0.985);
            expect(Math.abs(p.y), at).toBeLessThan(0.985);
          }
        const [left, right] = [-1, 1].map(
          (s) => across.clone().multiplyScalar(s).setY(plane).project(camera).x,
        );
        expect(((right ?? NaN) - (left ?? NaN)) / 2, at).toBeGreaterThan(0.5);
      }
      kit.dispose();
    }
  });

  it('at the far side the body is clear of the hub, its acceleration an arrow, its name aside', () => {
    for (const r of [0.3, 1, 2.5]) {
      const id = `r = ${String(r)}`;
      const c = circular({ r, v: 2 });
      const { plane, body, dial } = machine3d(r);
      const { ka } = circle3d(c);
      const { kit } = testKit();
      let t = 0;
      const sc = buildCircularScene(kit, {
        c,
        place: testPlace(r < 1 ? 'workshop' : 'field'),
        texts: { v: 'v', a: 'a_ht, F_ht', omega: 'ω' },
        read: () => buffer(c, t),
      });
      const { camera, cameraTarget, fits } = placeFrameMetrics(
        sc.bounds,
        [SIDE[0], 0, SIDE[1]],
        HUD,
        { ...STAGE, fov: 50 },
      );
      expect(fits, id).toBe(true);
      const px = (x: number, y: number, z: number) => {
        const p = new THREE.Vector3(x, y, z).project(camera);
        return [((p.x + 1) / 2) * STAGE.width, ((1 - p.y) / 2) * STAGE.height] as const;
      };
      const down = camera.position
        .clone()
        .sub(new THREE.Vector3(...cameraTarget))
        .normalize().y;
      expect(down, id).toBeGreaterThan(Math.sin((35 * Math.PI) / 180));
      const aTag = kit.scene.children.filter((o) => 'element' in o)[1];
      const half = 40;
      for (let i = 0; i < 72; i++) {
        t = (c.T * i) / 72;
        sc.tick?.(1 / 60);
        const at = `${id}, ${String(5 * i)}°`;
        const { at: p, a } = sc.state();
        const ball = px(p[0], plane, p[2]);
        const tip = px(p[0] + a[0] * ka, plane, p[2] + a[2] * ka);
        // Never a stub, also where it points at the reader or away.
        const size = (0.4 * r * (px(dial, plane, 0)[0] - px(-dial, plane, 0)[0])) / (2 * dial);
        expect(Math.hypot(tip[0] - ball[0], tip[1] - ball[1]), at).toBeGreaterThan(0.35 * size);
        const [x, y] = px(...(aTag?.position.toArray() ?? [NaN, NaN, NaN]));
        const radius = ball[1] - px(p[0], plane + body, p[2])[1];
        const dx = Math.max(0, Math.abs(ball[0] - x) - half);
        const dy = Math.max(0, Math.abs(ball[1] - y) - 12);
        expect(Math.hypot(dx, dy), `name of a_ht on the ball, ${at}`).toBeGreaterThan(radius);
      }
      kit.dispose();
    }
  });

  it('the angles have room in their ring at every radius', () => {
    for (const r of [0.1, 0.5, 1, 2.5, 2.6, 6, 10]) {
      const { machine, disc, dial, lane } = machine3d(r);
      const ring = dial - (machine === 'ride' ? lane : disc);
      // "330°": three digits and the sign, 2,4 heights of the letters.
      expect(2.4 * digitsFor(ring)).toBeLessThan(0.94 * ring);
      // And they are not smaller than 2 % of the picture.
      expect(digitsFor(ring) / dial).toBeGreaterThan(0.04);
    }
  });

  it('every radius: above the bench or the ground, in view, in budget', () => {
    // The last one is a satellite's: a value from a problem is not held to the slider's 10 m.
    for (const r of [0.1, LARGEST.turntable, 0.51, LARGEST.roundabout, 2.6, 10, 4.2e7]) {
      const id = `r = ${String(r)}`;
      const c = circular({ r, v: 2 });
      const m = machine3d(r);
      const { kit, track, start } = testKit();
      let t = 0;
      const sc = buildCircularScene(kit, {
        c,
        place: testPlace(m.machine === 'turntable' ? 'workshop' : 'field'),
        texts: { v: 'v', a: 'a', omega: 'ω' },
        read: () => buffer(c, t),
      });
      expect(m.plane - m.body, id).toBeGreaterThanOrEqual(m.deck - 1e-12 * Math.max(1, r));
      // The body is never lost in the picture.
      expect(m.body / m.dial, id).toBeGreaterThan(0.03);
      // The kart's wheels keep off the strip with the angles.
      if (m.machine === 'ride') expect(m.lane, id).toBeGreaterThan(r + 0.32 * m.kart);
      for (let i = 0; i < 12; i++) {
        t = (c.T * i) / 12;
        sc.tick?.(1 / 60);
        const [x, , z] = sc.state().at;
        expect(insideFixedPart(kit.scene, x, m.plane, z), id).toBe(false);
      }
      const seen = placeFrameMetrics(
        sc.bounds,
        [SIDE[0], 0, SIDE[1]],
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      expect(seen.fits, id).toBe(true);
      const drawn = drawStats(kit.scene);
      expect(drawn.calls, id).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(drawn.triangles, id).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      let copies = 0;
      kit.scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) copies += o.count;
      });
      expect(copies, id).toBeLessThan(100);
      expectAllFreed(kit, track, start);
    }
  });
});
