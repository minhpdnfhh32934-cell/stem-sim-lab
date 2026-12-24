import * as THREE from 'three';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { describe, expect, it } from 'vitest';
import type { Params } from '../types';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { SP, springInput } from './engine';
import { buildSpringScene } from './scene3d';
import { blockSize } from './scenes';
import { LONGEST, WIRE_SIDES, spring3d, wireRings, writeSpring, type Coil } from './spring3d';

const texts = { v: 'v', F: 'F', P: 'P', O: 'O', eq: 'eq', l0: 'l0', m: '0,25 kg' };
const BENCH = 0.75;

function buffer(x: number, v: number, F: number) {
  const b = new Float64Array(5);
  b[SP.x] = x;
  b[SP.v] = v;
  b[SP.F] = F;
  return b;
}

function open(p: Params, read: () => Float64Array | null, photo = false) {
  const q = springInput(p);
  const t = testKit();
  const place = photo ? testPlace('workshop') : null;
  const sc = buildSpringScene(t.kit, { q, place, locale: 'vi', texts, read });
  t.kit.scene.updateMatrixWorld(true);
  return { q, sc, ...t, L: spring3d(q) };
}

/** The wire's reach along its axis and the distance of its skin from the middle line. */
function wire(c: Coil, length: number) {
  const n = 3 * WIRE_SIDES * wireRings(c);
  const at = new Float32Array(n);
  const normal = new Float32Array(n);
  writeSpring(at, normal, c, length);
  let min = Infinity;
  let max = -Infinity;
  let off = 0;
  for (let i = 0; i < wireRings(c); i++) {
    const mid = [0, 0, 0];
    for (let k = 0; k < WIRE_SIDES; k++)
      for (let a = 0; a < 3; a++)
        mid[a] = (mid[a] ?? 0) + (at[3 * (i * WIRE_SIDES + k) + a] ?? NaN) / WIRE_SIDES;
    min = Math.min(min, mid[0] ?? NaN);
    max = Math.max(max, mid[0] ?? NaN);
    for (let k = 0; k < WIRE_SIDES; k++) {
      const j = 3 * (i * WIRE_SIDES + k);
      const d = Math.hypot(
        (at[j] ?? NaN) - (mid[0] ?? 0),
        (at[j + 1] ?? NaN) - (mid[1] ?? 0),
        (at[j + 2] ?? NaN) - (mid[2] ?? 0),
      );
      off = Math.max(off, Math.abs(d - c.wire));
    }
  }
  return { min, max, off };
}

describe('spring 3D', () => {
  it('the steel wire runs exactly from one end to the other and keeps its thickness', () => {
    const c: Coil = { turns: 20, r: 0.012, wire: 0.0012 };
    for (const length of [0.35, 0.3, 0.2, 0.08]) {
      const w = wire(c, length);
      expect(w.min).toBeCloseTo(0, 6);
      expect(w.max).toBeCloseTo(length, 6);
      expect(w.off).toBeLessThan(1e-6);
    }
    // Hooke's law goes on where no real spring can: the picture stays finite.
    for (const length of [0, -0.2]) expect(wire(c, length).off).toBeLessThan(1e-6);
  });

  it('horizontal: the glider at the engine’s x, the spring on its face, F towards O', () => {
    let s = buffer(0.03, -0.4, -3);
    const { q, sc, kit, track, start, L } = open(
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3, vertical: 0 },
      () => s,
    );
    const bs = blockSize(q);
    expect(sc.state().block).toEqual([0.03, bs / 2, 0]);
    expect(sc.state().coilEnd).toEqual([0.03 - bs / 2, bs / 2, 0]);
    // Drawn at full size: the glider's own place is the model's.
    expect(L.ratio).toBe(1);
    const block = kit.scene.getObjectByName('spring-block');
    expect(block?.position.toArray()).toEqual([0.03, bs / 2, 0]);
    const coil = kit.scene.getObjectByName('spring-coil') as THREE.Mesh;
    const reach = () => {
      coil.geometry.computeBoundingBox();
      return coil.position.x + (coil.geometry.boundingBox?.max.x ?? NaN);
    };
    expect(coil.position.x).toBeCloseTo(-0.3 - bs / 2, 9);
    expect(Math.abs(reach() - (0.03 - bs / 2))).toBeLessThan(1.1 * L.coil.wire);
    // The marks of the printed scale.
    expect(kit.scene.getObjectByName('mark-O')?.position.x).toBe(0);
    expect(kit.scene.getObjectByName('mark-A')?.position.x).toBeCloseTo(0.05, 9);
    expect(kit.scene.getObjectByName('mark-minus-A')?.position.x).toBeCloseTo(-0.05, 9);
    const F = kit.scene.getObjectByName('spring-F');
    expect(F?.up.clone().applyQuaternion(F.quaternion).x).toBeCloseTo(-1, 9);
    s = buffer(-0.02, 0.5, 2);
    sc.tick?.(1 / 60);
    expect(sc.state().x).toBe(-0.02);
    expect(Math.abs(reach() - (-0.02 - bs / 2))).toBeLessThan(1.1 * L.coil.wire);
    expect(F?.up.clone().applyQuaternion(F.quaternion).x).toBeCloseTo(1, 9);
    expectAllFreed(kit, track, start);
  });

  it('vertical: the weight hangs at the engine’s x, the spring from the stand to its hook', () => {
    const { q, sc, kit, track, start } = open(
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3, vertical: 1, g: 9.8 },
      () => buffer(-0.04, 0.3, 2.45 + 4),
    );
    const bs = blockSize(q);
    expect(sc.state().block).toEqual([0, -0.04, 0]);
    expect(sc.state().coilEnd).toEqual([0, -0.04 + bs / 2, 0]);
    expect(kit.scene.getObjectByName('spring-block')?.position.toArray()).toEqual([0, -0.04, 0]);
    const P = kit.scene.getObjectByName('spring-P');
    expect(P?.up.clone().applyQuaternion(P.quaternion).y).toBeCloseTo(-1, 9);
    const v = kit.scene.getObjectByName('spring-v');
    expect(v?.visible).toBe(true);
    expect(v?.up.clone().applyQuaternion(v.quaternion).y).toBeCloseTo(1, 9);
    // Where the middle of the block is with the spring unstretched: mg/k above the equilibrium.
    const natural = kit.scene.getObjectByName('spring-l0') as Line2;
    natural.geometry.computeBoundingBox();
    expect(natural.geometry.boundingBox?.max.y).toBeCloseTo((0.25 * 9.8) / 100, 6);
    expectAllFreed(kit, track, start);
  });

  it('every size fits on the bench, in view and in budget, drawn smaller where it must be', () => {
    const cases: Params[] = [
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3 },
      { m: 0.01, k: 1000, x0: 0.01, l0: 0.05 },
      { m: 5, k: 1, x0: 0.3, v0: 5, l0: 0.3 },
      { m: 5, k: 100, x0: -0.3, l0: 1 },
      { m: 5, k: 1, x0: 0, l0: 0.05, g: 25 },
      { m: 5, k: 1, x0: -0.3, v0: -5, l0: 1, g: 25 },
    ];
    for (const p of cases)
      for (const vertical of [0, 1]) {
        const id = JSON.stringify({ ...p, vertical });
        const { A, ratio, anchor, size, len } = spring3d(springInput({ ...p, vertical }));
        let x = 0;
        const { sc, kit, track, start } = open(
          { ...p, vertical },
          () => buffer(x, 1, -(p.k ?? 1) * x),
          true,
        );
        const span = (Math.max(len, A) + A) / ratio;
        expect(span, id).toBeLessThan(vertical ? LONGEST.stand : LONGEST.track);
        // The spring keeps the model's length on the drawn scale.
        expect((anchor - size / 2) * ratio, id).toBeCloseTo(len, 9);
        const block = kit.scene.getObjectByName('spring-block');
        for (x of [A, 0, -A]) {
          sc.tick?.(1 / 60);
          kit.scene.updateMatrixWorld(true);
          const at = block?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(NaN);
          expect(at.y - (vertical ? size / 2 : 0), id).toBeGreaterThan(BENCH);
          expect(at.toArray().every(Number.isFinite), id).toBe(true);
        }
        const seen = placeFrameMetrics(
          sc.bounds,
          [0.1, 0, 1],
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
