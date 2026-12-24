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
  plus: '+',
  minus: '−',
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
          ] as const) {
            const p: Params = { ...base, d, dx, U, q, kind, hM, hN, path: PATH.broken };
            const at = JSON.stringify(p);
            const { kit, track, start } = testKit();
            const model = potential3d(p);
            const place = dx === 0 ? testPlace('workshop') : null;
            const scene = buildPotentialScene(kit, { model, texts, place, read: () => null });
            const { gap, width, ball, k } = drawnPlates(model);
            expect(gap, at).toBeCloseTo(k * d, 12);
            expect(Math.max(gap / 0.22, width / 0.62), at).toBeCloseTo(1, 9);
            // The drawn ball always fits between the plates with its arrow.
            expect(ball, at).toBeLessThan(0.2 * d);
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
            expectAllFreed(kit, track, start);
          }
  });
});
