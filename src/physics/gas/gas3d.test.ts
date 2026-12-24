import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { PARTICLES, gas3d } from './gas3d';
import { moles, processPath, stateOnPath } from './model';
import { crosses, openingView, overlap } from './openingView';
import { COLUMN, PUSH, RADIUS, RIM, buildGasScene } from './scene3d';
import { statesOf, useGasStore } from './store';

const { s1, s2 } = statesOf(useGasStore.getState());

describe('ideal gas 3D binding', () => {
  it('the worked example of Bài 11: columns ∝ V, pushes ∝ p, speeds ∝ √T; the same gas', () => {
    if (!s2) throw new Error('no state 2');
    // 100 cm³, 27 °C, 10⁵ Pa → 20 cm³, 39 °C: p₂ = 5,2·10⁵ Pa (tr. 45–46).
    expect(s2.p).toBeCloseTo(5.2e5, 6);
    const [a, b] = gas3d(s1, s2);
    if (!a || !b) throw new Error('two cylinders');
    expect(b.height / a.height).toBeCloseTo(s2.V / s1.V, 12);
    expect(b.push / a.push).toBeCloseTo(s2.p / s1.p, 12);
    expect(b.speed / a.speed).toBeCloseTo(Math.sqrt(s2.T / s1.T), 12);
    expect(moles(s2)).toBeCloseTo(moles(s1), 15);
    expect(gas3d(s1, null)).toHaveLength(1);
  });

  it('on the way to state 2 the scale stays put, and nothing outgrows it (Hình 11.1)', () => {
    if (!s2) throw new Error('no state 2');
    const { mid } = processPath('general', s1, s2);
    for (let k = 0; k <= 40; k++) {
      const now = stateOnPath('general', s1, s2, k / 40);
      const [a, b] = gas3d(s1, s2, now, mid);
      expect(a).toEqual(gas3d(s1, s2, s2, mid)[0]);
      expect((b?.height ?? 0) / (a?.height ?? 1)).toBeCloseTo(now.V / s1.V, 12);
      for (const share of [b?.height, b?.push, b?.speed])
        expect(share ?? 9).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
});

describe('ideal gas 3D scene', () => {
  it('the same particles in both, kept inside the column while they move; frees all', () => {
    if (!s2) throw new Error('no state 2');
    const { kit, track, start } = testKit();
    const cylinders = gas3d(s1, s2);
    const scene = buildGasScene(kit, { cylinders, texts: [['1'], ['2']] });
    for (let i = 0; i < 400; i++) scene.tick?.(1 / 60);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    cylinders.forEach((c, i) => {
      const parts = kit.scene.getObjectByName(`gas-parts-${String(i + 1)}`) as THREE.InstancedMesh;
      expect(parts.count).toBe(PARTICLES);
      const cx = (i - 0.5) * 2.2;
      for (let k = 0; k < PARTICLES; k++) {
        parts.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        expect(Math.hypot(p.x - cx, p.z)).toBeLessThanOrEqual(0.9 * RADIUS + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(0.03 - 1e-6);
        expect(p.y).toBeLessThanOrEqual(COLUMN * c.height - 0.03 + 1e-6);
      }
    });
    // Speeds keep their √T ratio (bounces change directions only).
    const s = scene.state().speeds;
    expect((s[1] ?? 0) / (s[0] ?? 1)).toBeCloseTo(Math.sqrt(s2.T / s1.T), 6);
    expectAllFreed(kit, track, start);
  });

  it('the time bar moves the right piston in place: V, p and √T of the state, the gas inside', () => {
    if (!s2) throw new Error('no state 2');
    const { kit, track, start } = testKit();
    const at = (u: number) => ({
      cylinders: gas3d(s1, s2, stateOnPath('general', s1, s2, u)),
      texts: [`u = ${String(u)}`],
    });
    const scene = buildGasScene(kit, { cylinders: gas3d(s1, s2), texts: [['1'], ['2']], at });
    const piston = kit.scene.getObjectByName('gas-piston-2');
    const parts = kit.scene.getObjectByName('gas-parts-2') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const u of [0, 0.25, 0.5, 0.8, 1, 0.1]) {
      scene.setTime?.(u);
      for (let i = 0; i < 30; i++) scene.tick?.(1 / 60);
      const now = stateOnPath('general', s1, s2, u);
      const { heights, pushes, speeds, arrows } = scene.state();
      expect((heights[1] ?? 0) / (heights[0] ?? 1)).toBeCloseTo(now.V / s1.V, 12);
      expect((pushes[1] ?? 0) / (pushes[0] ?? 1)).toBeCloseTo(now.p / s1.p, 12);
      // The arrows as drawn: twice the pressure, twice the length.
      expect((arrows[1] ?? 0) / (arrows[0] ?? 1)).toBeCloseTo(now.p / s1.p, 9);
      expect(arrows[1]).toBeCloseTo(PUSH * (pushes[1] ?? 0), 9);
      expect((speeds[1] ?? 0) / (speeds[0] ?? 1)).toBeCloseTo(Math.sqrt(now.T / s1.T), 5);
      const h = COLUMN * (heights[1] ?? 0);
      expect(piston?.position.y).toBeCloseTo(h + 0.06, 12);
      for (let k = 0; k < PARTICLES; k++) {
        parts.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        expect(p.y).toBeLessThanOrEqual(h - 0.03 + 1e-6);
      }
    }
    expectAllFreed(kit, track, start);
  });

  it('every name stands clear of the cylinders and the arrows, all the way and in one process', () => {
    if (!s2) throw new Error('no state 2');
    const isobaric = { ...s1, V: 1.5 * s1.V, T: 1.5 * s1.T };
    for (const [process, end] of [
      ['general', s2],
      ['isobaric', isobaric],
    ] as const) {
      const { kit } = testKit();
      const lines = (k: string) => [
        `Trạng thái ${k}`,
        'p = 5,235·10⁵ Pa',
        'V = 0,1234 L',
        'T = 312,5 K',
      ];
      const { mid } = processPath(process, s1, end);
      const at = (u: number) => ({
        cylinders: gas3d(s1, end, stateOnPath(process, s1, end, u), mid),
        texts: lines('2'),
      });
      const cylinders = at(1).cylinders;
      const texts = [lines('1'), lines('2')];
      const scene = buildGasScene(kit, { cylinders, texts, at, push: 'Áp lực' });
      const view = openingView(scene, [0.25, 0.35, 1]);
      for (let u = 0; u <= 1; u += 0.1) {
        scene.setTime?.(u);
        const names = view.names();
        expect(names).toHaveLength(10);
        const { heights, arrows } = scene.state();
        for (const [i, [text, r]] of names.entries()) {
          const where = `${process}, ${text}, u = ${u.toFixed(1)}`;
          expect(r.top > 60 && r.bottom < 365 && r.left > 0 && r.right < 808, where).toBe(true);
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${where} on ${other}`).toBe(false);
          for (const k of [0, 1]) {
            const cx = (k - 0.5) * 2.2;
            const piston = COLUMN * (heights[k] ?? 0) + 0.14;
            const [tip, tail] = [view.px(cx, piston, 0), view.px(cx, piston + (arrows[k] ?? 0), 0)];
            expect(crosses(tip, tail, r), `${where} on arrow ${String(k + 1)}`).toBe(false);
            // The rim, drawn all round: no name lies across it.
            for (let a = 0; a < 2 * Math.PI; a += 0.05) {
              const q = view.px(cx + RADIUS * Math.cos(a), RIM, RADIUS * Math.sin(a));
              const on = q.x > r.left && q.x < r.right && q.y > r.top && q.y < r.bottom;
              expect(on, `${where} on rim ${String(k + 1)}`).toBe(false);
            }
            if (text === 'Áp lực') continue;
            for (const x of [cx - RADIUS, cx + RADIUS])
              expect(crosses(view.px(x, 0, 0), view.px(x, COLUMN, 0), r), where).toBe(false);
          }
        }
      }
      kit.dispose();
    }
  });
});
