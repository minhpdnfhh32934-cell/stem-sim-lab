import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { heatingPlan, stateAt, totalTime } from './model';
import { BOX_H, BOX_W, R, buildThermalScene } from './scene3d';
import { COUNT, phasesAt } from './thermal3d';

// The book's question 2, p. 24: 2 kg of copper from 30 °C, 20 000 W, 50 %.
const copper = heatingPlan({ preset: 'copper', m: 2, t0: 30, P: 20000, eff: 0.5 });
const ice = heatingPlan({ preset: 'ice', m: 1, t0: -10, P: 2000, eff: 1 });

describe('heat and phase 3D binding', () => {
  it('solid while heating, the model’s share melted while melting', () => {
    const melt = copper.find((s) => s.kind === 'melt');
    if (!melt) throw new Error('no melting');
    expect(phasesAt(copper, 0)).toMatchObject({
      solid: COUNT,
      liquid: 0,
      gas: 0,
      kind: 'heatSolid',
    });
    // Just after the start: at τ = start exactly, the model still counts the end of heating.
    for (const share of [0.01, 0.25, 0.5, 0.9]) {
      const tau = melt.start + share * melt.dt;
      const p = phasesAt(copper, tau);
      expect(p.kind).toBe('melt');
      expect(p.liquid).toBe(Math.round(COUNT * stateAt(copper, tau).done));
      expect(p.solid + p.liquid + p.gas).toBe(COUNT);
      expect(p.t).toBe(stateAt(copper, tau).t);
    }
  });

  it('ice → water → steam: the share boiled while boiling; hotter jiggles harder', () => {
    const boil = ice.find((s) => s.kind === 'boil');
    if (!boil) throw new Error('no boiling');
    const p = phasesAt(ice, boil.start + 0.3 * boil.dt);
    expect(p).toMatchObject({ solid: 0, gas: Math.round(COUNT * 0.3), kind: 'boil' });
    expect(phasesAt(ice, 0).jiggle).toBeLessThan(p.jiggle);
    expect(phasesAt(ice, totalTime(ice)).gas).toBe(COUNT);
  });
});

describe('heat and phase 3D scene', () => {
  it('the solid visibly jiggles harder as it warms; every particle stays in the container', () => {
    const { kit } = testKit();
    for (const stages of [copper, ice]) {
      const scene = buildThermalScene(kit, { stages, texts: { t: () => '' } });
      const parts = kit.scene.getObjectByName('th-parts') as THREE.InstancedMesh;
      parts.name = 'th-done';
      const m = new THREE.Matrix4();
      const at = new THREE.Vector3();
      /** Over 2 s of jiggling at τ: how far the last particle (a solid's) swings along x. */
      const swing = (tau: number) => {
        scene.setTime?.(tau);
        let [lo, hi] = [Infinity, -Infinity];
        for (let i = 0; i < 100; i++) {
          scene.tick?.(1 / 50);
          for (let k = 0; k < COUNT; k++) {
            parts.getMatrixAt(k, m);
            at.setFromMatrixPosition(m);
            expect(Math.max(Math.abs(at.x), Math.abs(at.z)) + R).toBeLessThan(BOX_W / 2 + 1e-6);
            expect(at.y - R).toBeGreaterThan(-1e-6);
            expect(at.y + R).toBeLessThan(BOX_H + 1e-6);
          }
          [lo, hi] = [Math.min(lo, at.x), Math.max(hi, at.x)];
        }
        return hi - lo;
      };
      const melt = stages.find((s) => s.kind === 'melt');
      if (!melt) throw new Error('no melting');
      const cold = swing(0);
      const hot = swing(melt.start);
      expect(hot).toBeGreaterThan(cold);
      // Copper, 30 °C → 1 084 °C: over four times as far, and still less than the spacing 0,32.
      if (stages === copper) expect(hot).toBeGreaterThan(4 * cold);
      expect(hot).toBeLessThan(0.32);
      swing(totalTime(stages));
    }
  });

  it('setTime recounts the states from the model; frees all', () => {
    const { kit, track, start } = testKit();
    const scene = buildThermalScene(kit, { stages: ice, texts: { t: (p) => String(p.t) } });
    const boil = ice.find((s) => s.kind === 'boil');
    if (!boil) throw new Error('no boiling');
    scene.setTime?.(boil.start + 0.5 * boil.dt);
    expect(scene.state().gas).toBe(Math.round(COUNT * 0.5));
    scene.tick?.(1 / 60);
    const parts = kit.scene.getObjectByName('th-parts') as THREE.InstancedMesh;
    expect(parts.count).toBe(COUNT);
    expectAllFreed(kit, track, start);
  });
});
