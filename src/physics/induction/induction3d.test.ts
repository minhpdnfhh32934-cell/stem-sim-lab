import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { muted } from '@/biology/view3d/palette';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { averageEmf, emfAt, flux, fluxAt } from './model';
import { buildInductionScene } from './scene3d';
import { induction3d, type Induction3D } from './induction3d';
import { generatorOf, useInductionStore, type InductionState } from './store';

const base = (): InductionState => ({ ...useInductionStore.getState() });
const texts = {
  B: 'B',
  north: 'N',
  south: 'S',
  now: (m: Induction3D) => ({ n: 'n', phi: String(m.now.phi) }),
};

describe('induction 3D binding', () => {
  it('flux tab: the normals’ x share times BS is the model’s flux; the mean e.m.f. is −NΔΦ/Δt', () => {
    for (const [a1, a2] of [
      [0, 90],
      [30, 150],
      [90, 270],
      [45, 360],
    ] as const) {
      const s = { ...base(), tab: 'flux' as const, alpha1: a1, alpha2: a2, B1: 0.1, B2: 0.2 };
      const m = induction3d(s);
      expect(m.before?.phi).toBe(flux(0.1, s.S, a1));
      expect(m.now.phi).toBe(flux(0.2, s.S, a2));
      expect((m.before?.normal[0] ?? NaN) * 0.1 * s.S).toBeCloseTo(flux(0.1, s.S, a1), 15);
      expect(m.now.normal[0] * 0.2 * s.S).toBeCloseTo(flux(0.2, s.S, a2), 15);
      expect(m.emf).toBe(averageEmf(s.N, m.before?.phi ?? NaN, m.now.phi, s.dt));
      expect(Math.hypot(...m.now.normal)).toBeCloseTo(1, 15);
    }
  });

  it('generator tab: the coil turns at ω, Φ(t) and e(t) are the model’s', () => {
    const s0 = { ...base(), tab: 'generator' as const, alpha0: 30 };
    const g = generatorOf(s0);
    for (const t of [0, 0.0025, 0.005, 0.0137, 0.04]) {
      const m = induction3d({ ...s0, t });
      expect(m.now.phi).toBe(fluxAt(g, t));
      expect(m.emf).toBe(emfAt(g, t));
      expect(m.now.normal[0] * g.B * g.S).toBeCloseTo(fluxAt(g, t), 14);
      expect(m.before).toBeNull();
    }
  });
});

describe('induction 3D scene', () => {
  it('moves with the clock without being built again: the coil, its texts and the field’s side', () => {
    const { kit, track, start } = testKit();
    const s = { ...base(), tab: 'flux' as const, B1: 0.2, B2: -0.2, alpha1: 0, alpha2: 90 };
    const modelAt = (turn: number) => induction3d({ ...s, turn });
    const scene = buildInductionScene(kit, { model: modelAt(1), modelAt, texts });
    const coil = kit.scene.getObjectByName('ind-coil');
    for (const turn of [0, 0.3, 0.7, 1]) {
      scene.setTime?.(turn);
      const B = 0.2 - 0.4 * turn;
      const state = scene.state();
      expect(state.now.phi).toBeCloseTo(flux(B, s.S, 90 * turn), 15);
      expect(state.coilNormal[0]).toBeCloseTo(Math.cos((turn * Math.PI) / 2), 12);
      expect(state.emf, 'the mean e.m.f. is the whole change’s').toBe(modelAt(1).emf);
      expect(kit.scene.getObjectByName('ind-coil')).toBe(coil);
      expect(Math.sign(kit.scene.getObjectByName('ind-south')?.position.x ?? 0)).toBe(
        B < 0 ? -1 : 1,
      );
    }
    expectAllFreed(kit, track, start);
  });

  it('turns the drawn coil to the model’s normal and frees all', () => {
    const { kit, track, start } = testKit();
    const s = { ...base(), tab: 'generator' as const, alpha0: 0, t: 0.0025 };
    const model = induction3d(s);
    const scene = buildInductionScene(kit, { model, texts });
    const drawn = scene.state().coilNormal;
    model.now.normal.forEach((v, i) => {
      expect(drawn[i]).toBeCloseTo(v, 12);
    });
    expect(kit.scene.getObjectByName('ind-coil-before')).toBeUndefined();
    expectAllFreed(kit, track, start);
  });

  it('B leaves the north pole (red) and enters the south pole (blue)', () => {
    for (const B2 of [0.2, -0.2]) {
      const { kit, track, start } = testKit();
      const model = induction3d({ ...base(), tab: 'flux', B2 });
      buildInductionScene(kit, { model, texts });
      const north = kit.scene.getObjectByName('ind-north') as THREE.Mesh;
      const south = kit.scene.getObjectByName('ind-south') as THREE.Mesh;
      // The field points along +x when fieldSign is 1: it leaves the pole on the −x side.
      expect(Math.sign(north.position.x)).toBe(-model.fieldSign);
      expect(Math.sign(south.position.x)).toBe(model.fieldSign);
      const tok = (n: string) => kit.color(n);
      const colorOf = (m: THREE.Mesh) =>
        `#${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`;
      expect(colorOf(north)).toBe(`#${new THREE.Color(muted(tok, '--chart-4')).getHexString()}`);
      expect(colorOf(south)).toBe(`#${new THREE.Color(muted(tok, '--chart-1')).getHexString()}`);
      expectAllFreed(kit, track, start);
    }
  });

  it('flux tab: a ghost coil before the change', () => {
    const { kit, track, start } = testKit();
    const model = induction3d({ ...base(), tab: 'flux' });
    buildInductionScene(kit, {
      model,
      texts: { ...texts, before: { n: 'n₁', phi: 'Φ₁' } },
    });
    expect(kit.scene.getObjectByName('ind-coil-before')).toBeDefined();
    expectAllFreed(kit, track, start);
  });
});
