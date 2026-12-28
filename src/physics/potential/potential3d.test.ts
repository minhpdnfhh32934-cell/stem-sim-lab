import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import type { Params } from '../types';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { PotentialEngine, PT } from './engine';
import { CHARGE, F_ARROW, PATH, chargePicture, potential, platesInput } from './model';
import { drawnPlates, potential3d } from './potential3d';
import { electricPotential } from './scenes';
import { POTENTIAL_VIEW, buildPotentialScene } from './scene3d';

const base: Params = { ...electricPotential.defaults };
const texts = {
  upper: 'V = U',
  lower: 'V = 0',
  E: 'E',
  d: 'd',
  U: '36 V',
  planes: { M: 'V_M', N: 'V_N' },
  F: 'F',
};

describe('electric potential 3D binding', () => {
  it('the example of p. 81: planes at V = 18 V (M) and 0 (N); the path is the model’s', () => {
    const m = potential3d(base);
    expect(m.planes.map((p) => p.V)).toEqual([18, 0]);
    const q = platesInput(base);
    expect(m.planes[0]?.V).toBe(potential(q, q.M.y));
    expect(m.path).toEqual([
      [q.M.x, q.M.y, 0],
      [q.N.x, q.N.y, 0],
    ]);
    expect(potential3d({ ...base, path: PATH.broken }).path).toHaveLength(3);
  });

  it('with a point outside the plates there is no potential, path or force to draw', () => {
    // The default h_M = 2 cm with d = 1 cm: one slider away.
    for (const [p, E] of [
      [{ ...base, d: 0.01 }, 36 / 0.01],
      [{ ...base, hN: 0.2 }, 36 / 0.04],
    ] as const) {
      const m = potential3d(p);
      expect(m.ok).toBe(false);
      expect(m.planes).toEqual([]);
      expect(m.path).toEqual([]);
      expect(m.force).toBeNull();
      expect(m.E).toBe(E);
    }
  });

  it('the force qE points from + to − for a positive charge, the other way for an electron', () => {
    expect(potential3d(base).force).toEqual([0, -1, 0]);
    expect(potential3d({ ...base, kind: CHARGE.electron }).force).toEqual([0, 1, 0]);
    expect(potential3d({ ...base, U: 0 }).force).toBeNull();
    expect(potential3d({ ...base, q: 0 }).force).toBeNull();
  });
});

describe('the drawn charge and its force', () => {
  const [d, r] = [0.04, 0.002];
  it('rests on a plate instead of sinking into it; the arrow never crosses a plate', () => {
    for (const up of [-1, 1])
      for (let y = 0; y <= d + 1e-12; y += d / 40) {
        const at = chargePicture(d, y, r, up);
        expect(at.y).toBeGreaterThanOrEqual(r);
        expect(at.y).toBeLessThanOrEqual(d - r);
        if (y >= r && y <= d - r) expect(at.y).toBe(y);
        const ends = [at.from, at.from + up * F_ARROW * d];
        for (const e of ends) {
          expect(e).toBeGreaterThanOrEqual(-1e-12);
          expect(e).toBeLessThanOrEqual(d + 1e-12);
        }
        // One end of the arrow stands on the ball's edge.
        expect(Math.min(...ends.map((e) => Math.abs(Math.abs(e - at.y) - r)))).toBeLessThan(1e-12);
      }
    // On the negative plate the force pushes the ball down from above.
    expect(chargePicture(d, 0, r, -1).from).toBeCloseTo(r + r + F_ARROW * d, 12);
  });
});

describe('electric potential 3D scene', () => {
  it('puts the charge where the engine has it, moves it without rebuilding, frees all', () => {
    const { kit, track, start } = testKit();
    const engine = new PotentialEngine();
    engine.reset(base);
    const state = new Float64Array(engine.stateSize);
    engine.readState(state);
    const scene = buildPotentialScene(kit, {
      model: potential3d(base),
      texts,
      place: testPlace('workshop'),
      read: () => state,
    });
    expect(scene.state().charge).toEqual([state[PT.x], state[PT.y], 0]);
    for (let i = 0; i < 120; i++) engine.step();
    engine.readState(state);
    scene.tick?.(1 / 60);
    const ball = kit.scene.getObjectByName('pot-charge');
    expect(ball?.position.x).toBeCloseTo(state[PT.x] ?? NaN, 12);
    expect(ball?.position.y).toBeCloseTo(state[PT.y] ?? NaN, 12);
    expect(scene.state().planes).toBe(2);
    expect(scene.state().display).toBe('36 V');
    expectAllFreed(kit, track, start);
  });

  it('the plate the field leaves is the red one with the + signs, whatever the sign of U', () => {
    const colours: Record<string, string> = {
      '--chart-4': '#ff0000',
      '--chart-1': '#0000ff',
      '--place-paint-white': '#ffffff',
    };
    for (const U of [36, -36]) {
      const { kit } = testKit('medium', 4000, (name) => colours[name] ?? '#808080');
      // Without a charge between the plates, only they are red or blue.
      const model = potential3d({ ...base, U, q: 0 });
      buildPotentialScene(kit, { model, texts, place: null, read: () => null });
      /** Middle height of what is painted in this colour. */
      const height = (colour: string) => {
        const box = new THREE.Box3();
        kit.scene.traverse((o) => {
          if (
            o instanceof THREE.Mesh &&
            o.material instanceof THREE.MeshStandardMaterial &&
            `#${o.material.color.getHexString()}` === colour
          )
            box.expandByObject(o);
        });
        return box.getCenter(new THREE.Vector3()).y;
      };
      const up = Math.sign(U);
      expect(Math.sign(height('#ff0000') - height('#0000ff')), String(U)).toBe(up);
      // The signs stand on the front edges; a + is taller than a −.
      const { gap, depth } = drawnPlates(model);
      const front = -0.55 * depth + depth;
      const middle = 0.85 + gap / 2;
      const tall = { upper: new THREE.Box3(), lower: new THREE.Box3() };
      kit.scene.traverse((o) => {
        if (
          !(o instanceof THREE.Mesh) ||
          !(o.material instanceof THREE.MeshStandardMaterial) ||
          o.material.color.getHexString() !== 'ffffff'
        )
          return;
        const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
        for (let i = 0; i < at.count; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(at, i);
          if (v.z > front) tall[v.y > middle ? 'upper' : 'lower'].expandByPoint(v);
        }
      });
      const size = (b: THREE.Box3) => b.getSize(new THREE.Vector3()).y;
      expect(Math.sign(size(tall.upper) - size(tall.lower)), String(U)).toBe(up);
      kit.dispose();
    }
  });

  it('the red lead joins the + socket of the supply to the plate at the higher potential', () => {
    for (const U of [36, -36]) {
      const { kit } = testKit('medium', 4000, (name) =>
        name === '--place-paint' ? '#ff0000' : '#808080',
      );
      const model = potential3d({ ...base, U });
      buildPotentialScene(kit, { model, texts, place: null, read: () => null });
      const { gap, width, depth } = drawnPlates(model);
      const back = -0.55 * depth;
      const near = { upper: 0, lower: 0 };
      kit.scene.traverse((o) => {
        if (
          !(o instanceof THREE.Mesh) ||
          !(o.material instanceof THREE.MeshStandardMaterial) ||
          o.material.color.getHexString() !== 'ff0000'
        )
          return;
        const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
        const v = new THREE.Vector3();
        // The posts the leads are plugged on, right of the plates.
        for (const [name, y] of [
          ['upper', 0.85 + gap + 0.007],
          ['lower', 0.85 - 0.007],
        ] as const)
          for (let i = 0; i < at.count; i++)
            if (
              v
                .fromBufferAttribute(at, i)
                .distanceTo(new THREE.Vector3(width / 2 + 0.032, y, back + 0.017)) < 0.01
            )
              near[name]++;
      });
      const [plus, minus] = U > 0 ? [near.upper, near.lower] : [near.lower, near.upper];
      expect(plus, String(U)).toBeGreaterThan(0);
      expect(minus, String(U)).toBe(0);
      kit.dispose();
    }
  });

  it('without a voltage no plate is painted as a charged one', () => {
    const asked: string[] = [];
    const { kit } = testKit('medium', 4000, (name) =>
      name === '--chart-4' || name === '--chart-1' ? '#ff0000' : '#808080',
    );
    const model = potential3d({ ...base, U: 0, q: 0 });
    buildPotentialScene(kit, { model, texts, place: null, read: () => null });
    kit.scene.traverse((o) => {
      if (
        o instanceof THREE.Mesh &&
        o.material instanceof THREE.MeshStandardMaterial &&
        o.material.color.getHexString() === 'ff0000'
      )
        asked.push(o.name);
    });
    expect(asked).toEqual([]);
    kit.dispose();
  });

  it('every equipotential lies at its own height, also on a plate or next to one', () => {
    for (const [d, hM, hN] of [
      [0.2, 0.001, 0],
      [0.2, 0.2, 0.199],
      [0.04, 0.02, 0],
    ] as const) {
      const { kit } = testKit();
      const model = potential3d({ ...base, d, hM, hN });
      buildPotentialScene(kit, { model, texts, place: null, read: () => null });
      for (const [name, h] of [
        ['M', hM],
        ['N', hN],
      ] as const) {
        const sheet = kit.scene.getObjectByName(`pot-plane-${name}`) as THREE.Mesh;
        const edge = kit.scene.getObjectByName(`pot-edge-${name}`) as THREE.Mesh;
        expect(sheet.position.y).toBe(h);
        edge.geometry.computeBoundingBox();
        expect(edge.geometry.boundingBox?.min.y).toBeCloseTo(h, 7);
        expect(edge.geometry.boundingBox?.max.y).toBeCloseTo(h, 7);
        // On the metal itself it still wins the depth test.
        for (const { material } of [sheet, edge])
          expect((material as THREE.Material).polygonOffset).toBe(true);
      }
      kit.dispose();
    }
  });

  it('any gap and offset stands on the bench, in view, within the budget', () => {
    for (const d of [0.005, 0.04, 0.2])
      for (const dx of [0, 0.2])
        for (const [U, q, kind] of [
          [500, 1e-8, CHARGE.test],
          [0, 0, CHARGE.test],
          [1, 0, CHARGE.electron],
        ] as const)
          for (const [hM, hN] of [
            [d, 0],
            [0, d],
            [d / 2, d / 2],
            // Outside the plates: the lesson says so, the apparatus stands empty.
            [1.5 * d, 0],
          ] as const) {
            const p: Params = { ...base, d, dx, U, q, kind, hM, hN, path: PATH.broken };
            const at = JSON.stringify(p);
            const { kit, track, start } = testKit();
            const model = potential3d(p);
            const place = dx === 0 ? testPlace('workshop') : null;
            const scene = buildPotentialScene(kit, { model, texts, place, read: () => null });
            const { gap, width, ball, k, ky } = drawnPlates(model);
            // One scale for widths and heights, but where the gap would be a slit.
            expect(gap, at).toBeCloseTo(ky * d, 12);
            expect(gap, at).toBeCloseTo(Math.max(0.09, k * d), 12);
            expect(Math.max((k * d) / 0.22, width / 0.62), at).toBeCloseTo(1, 9);
            // The drawn ball always fits between the plates with its arrow, and can be seen.
            expect(ball, at).toBeLessThan(0.2 * gap);
            expect(ball, at).toBeGreaterThan(0.006);
            kit.scene.updateMatrixWorld(true);
            kit.scene.traverse((o) => {
              expect(
                o.matrixWorld.elements.every((v) => Number.isFinite(v)),
                at,
              ).toBe(true);
            });
            expect(
              placeFrameMetrics(
                scene.bounds,
                POTENTIAL_VIEW,
                NEWTON_VIEW_INSETS,
                NEWTON_STAGE_VIEWPORT,
              ).fits,
              at,
            ).toBe(true);
            const stats = drawStats(kit.scene);
            expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
            expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
            // No voltage: neither field lines nor a force.
            expect(kit.scene.getObjectByName('pot-field') !== undefined, at).toBe(U !== 0);
            expect(kit.scene.getObjectByName('pot-force') !== undefined, at).toBe(
              model.force !== null,
            );
            const ok = hM <= d;
            expect(model.ok, at).toBe(ok);
            expect(kit.scene.getObjectByName('pot-charge')?.visible, at).toBe(ok);
            for (const name of ['pot-path', 'pot-plane-M', 'pot-plane-N'])
              expect(kit.scene.getObjectByName(name) !== undefined, `${name} ${at}`).toBe(ok);
            expect(scene.state().planes, at).toBe(ok ? 2 : 0);
            expectAllFreed(kit, track, start);
          }
  });
});
