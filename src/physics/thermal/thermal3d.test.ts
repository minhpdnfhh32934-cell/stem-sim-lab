import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelOverlaps,
  testPlace,
} from '../view3d/placeTesting';
import { benchAt, emptyContents, fillVessel, ICE, PIECES, solidVolume, submerged } from './heat3d';
import {
  heatingPlan,
  PRESETS,
  presetDef,
  stateAt,
  totalTime,
  type Preset,
  type Stage,
} from './model';
import { BOX_H, BOX_W, R, buildThermalScene, vesselOf } from './scene3d';
import { COUNT, phasesAt } from './thermal3d';

// The book's question 2, p. 24: 2 kg of copper from 30 °C, 20 000 W, 50 %.
const copper = heatingPlan({ preset: 'copper', m: 2, t0: 30, P: 20000, eff: 0.5 });
const ice = heatingPlan({ preset: 'ice', m: 1, t0: -10, P: 2000, eff: 1 });

const DIR: [number, number, number] = [0.08, 0.3, 1];
const options = (stages: Stage[], preset: Preset, place = false) => ({
  stages,
  preset,
  place: place ? testPlace('workshop') : null,
  texts: {
    t: (p: { t: number }) => `t = ${p.t.toFixed(1)} °C · thể rắn đang nóng lên`,
    reading: (t: number) => `${t.toFixed(0)} °C`,
    model: 'Particle picture (enlarged)',
  },
});

describe('what stands in the vessel', () => {
  it('the volumes drawn are the model’s shares; ice floats, a metal lies on the floor', () => {
    for (const floats of [true, false]) {
      const r = floats ? 0.0495 : 0.036;
      const c = emptyContents(r);
      const whole = solidVolume(r);
      for (const melted of [0, 1e-6, 0.05, 0.2, 0.4, 0.6, 0.8, 0.95, 0.999, 1]) {
        fillVessel(c, r, floats, melted, 0);
        let left = 0;
        for (const e of c.edges) left += e ** 3;
        expect(left / whole).toBeCloseTo(1 - melted, 5);
        const liquid = Math.PI * r * r * c.level - submerged(c, c.level);
        expect(liquid / whole).toBeCloseTo((floats ? ICE : 1) * melted, 5);
        for (let i = 0; i < PIECES; i++) {
          const e = c.edges[i] ?? 0;
          expect((c.ys[i] ?? 0) - e / 2).toBeGreaterThan(-1e-6);
          expect(Math.hypot(c.xs[i] ?? 0, c.zs[i] ?? 0) + e / 2).toBeLessThan(r);
          // Pieces of one layer stay clear of the layer above.
          const above = c.ys[i + 7];
          if (above !== undefined && (c.edges[i + 7] ?? 0) > 0)
            expect(above - (c.ys[i] ?? 0)).toBeGreaterThanOrEqual((e + (c.edges[i + 7] ?? 0)) / 2);
        }
      }
      const full = c.level;
      fillVessel(c, r, floats, 1, 0.25);
      expect(c.level).toBeCloseTo(0.75 * full, 9);
      fillVessel(c, r, floats, 1, 1);
      expect(c.level).toBe(0);
    }
  });

  it('floating ice has 0.917 of its volume under water, at every share melted', () => {
    const r = 0.0495;
    const c = emptyContents(r);
    const floating: number[] = [];
    for (let i = 0; i < 100; i++) {
      const melted = i / 100;
      fillVessel(c, r, true, melted, 0);
      const lowest = Math.min(...Array.from(c.ys, (y, k) => y - (c.edges[k] ?? 0) / 2));
      const under = submerged(c, c.level) / (solidVolume(r) * (1 - melted));
      // On the floor (a little room is left under it) the water does not carry all of it yet.
      if (lowest < 0.02 * r) expect(under, String(melted)).toBeLessThanOrEqual(ICE + 1e-6);
      else {
        floating.push(melted);
        expect(under, String(melted)).toBeCloseTo(ICE, 5);
      }
    }
    expect(floating.at(-1)).toBe(0.99);
    expect(floating.length).toBeGreaterThan(20);
  });

  it('the heater is on from the start to the end; it boils only while the model boils', () => {
    expect(benchAt(ice, 0)).toMatchObject({ melted: 0, boiled: 0, heating: false });
    const boil = ice.find((s) => s.kind === 'boil');
    if (!boil) throw new Error('no boiling');
    expect(benchAt(ice, boil.start - 1)).toMatchObject({ melted: 1, boiling: false });
    const mid = benchAt(ice, boil.start + 0.3 * boil.dt);
    expect(mid).toMatchObject({ melted: 1, boiling: true, heating: true });
    expect(mid.boiled).toBeCloseTo(0.3, 9);
    expect(benchAt(ice, totalTime(ice))).toMatchObject({
      boiled: 1,
      boiling: false,
      heating: false,
    });
  });

  it('at the end of every plan the change of state is over, also where its share rounds below 1', () => {
    const wrong: string[] = [];
    for (const preset of PRESETS)
      for (let i = 0; i <= 20; i++)
        for (const m of [0.3, 1, 1.7])
          for (const P of [700, 2000])
            for (const eff of [0.5, 0.83]) {
              const [lo, hi] = presetDef(preset).t0;
              const plan = { preset, m, t0: lo + (i / 20) * (hi - lo), P, eff };
              const stages = heatingPlan(plan);
              const end = totalTime(stages);
              const boils = stages[stages.length - 1]?.kind === 'boil';
              const { melted, boiled, boiling, heating } = benchAt(stages, end);
              const { doing } = phasesAt(stages, end);
              if (melted !== 1 || boiled !== (boils ? 1 : 0) || boiling || heating)
                wrong.push(`bench ${JSON.stringify(plan)}`);
              if (doing !== (boils ? 'boiled' : 'melted'))
                wrong.push(`${doing} ${JSON.stringify(plan)}`);
            }
    expect(wrong).toEqual([]);
  });
});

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
      const scene = buildThermalScene(kit, options(stages, stages === ice ? 'ice' : 'copper'));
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
    const scene = buildThermalScene(kit, options(ice, 'ice'));
    const boil = ice.find((s) => s.kind === 'boil');
    if (!boil) throw new Error('no boiling');
    scene.setTime?.(boil.start + 0.5 * boil.dt);
    expect(scene.state().gas).toBe(Math.round(COUNT * 0.5));
    scene.tick?.(1 / 60);
    const parts = kit.scene.getObjectByName('th-parts') as THREE.InstancedMesh;
    expect(parts.count).toBe(COUNT);
    expectAllFreed(kit, track, start);
  });

  it('every substance, coldest and hottest start: in view, names apart, inside the budget', () => {
    for (const preset of PRESETS)
      for (const t0 of presetDef(preset).t0)
        for (const [m, P, eff] of [
          [0.001, 1e6, 1],
          [100, 1, 0.01],
        ] as const) {
          const { kit, track, start } = testKit();
          const stages = heatingPlan({ preset, m, t0, P, eff });
          const scene = buildThermalScene(kit, options(stages, preset, true));
          const end = totalTime(stages);
          const { height, r } = vesselOf(preset);
          for (const share of [0, 0.02, 0.35, 0.7, 0.98, 1]) {
            scene.setTime?.(share * end);
            scene.tick?.(1 / 60);
            const now = stateAt(stages, share * end);
            const s = scene.state();
            expect(s.reading).toBe(`${now.t.toFixed(0)} °C`);
            expect(s.level).toBeLessThan(0.75 * height);
            expect(s.level).toBeGreaterThanOrEqual(0);
            const column = kit.scene.getObjectByName('thermometer-column');
            expect(column !== undefined).toBe(preset === 'ice' || preset === 'water');
            kit.scene.traverse((o) => {
              expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true);
            });
            // Bubbles stay in the liquid, inside the vessel.
            const bubbles = kit.scene.getObjectByName('bubbles') as THREE.InstancedMesh;
            expect(bubbles.visible).toBe(s.boiling && s.level > 0.002);
            if (bubbles.visible) {
              const m4 = new THREE.Matrix4();
              const at = new THREE.Vector3();
              for (let i = 0; i < bubbles.count; i++) {
                bubbles.getMatrixAt(i, m4);
                at.setFromMatrixPosition(m4);
                expect(at.y).toBeLessThanOrEqual(Math.max(0.0075, s.level) + 1e-6);
                expect(Math.hypot(at.x, at.z)).toBeLessThan(r);
              }
            }
            expect(
              placeLabelOverlaps(scene, DIR, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS),
            ).toEqual([]);
          }
          const view = placeFrameMetrics(
            scene.bounds,
            DIR,
            NEWTON_VIEW_INSETS,
            NEWTON_STAGE_VIEWPORT,
          );
          expect(view.fits).toBe(true);
          expect(view.subjectHeightShare).toBeGreaterThan(0.5);
          const cost = drawStats(kit.scene);
          expect(cost.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
          expect(cost.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
          expectAllFreed(kit, track, start);
        }
  });

  it('mercury boiled away is all in the bottle beside the vessel, and fits in it', () => {
    const { kit } = testKit();
    const mercury = heatingPlan({ preset: 'mercury', m: 1, t0: 20, P: 1000, eff: 1 });
    const boil = mercury.find((s) => s.kind === 'boil');
    if (!boil) throw new Error('no boiling');
    const scene = buildThermalScene(kit, options(mercury, 'mercury'));
    const { r } = vesselOf('mercury');
    const full = solidVolume(r);
    const pool = kit.scene.getObjectByName('collected') as THREE.Mesh;
    for (const done of [0, 0.01, 0.4, 0.99, 1]) {
      scene.setTime?.(boil.start + done * boil.dt);
      scene.tick?.(1 / 60);
      const { level, collected } = scene.state();
      expect(collected / full).toBeCloseTo(done, 6);
      expect((collected + Math.PI * r * r * level) / full).toBeCloseTo(1, 6);
      expect(pool.visible).toBe(done > 0);
      // The tube ends 0,086 m above the bottle's floor.
      expect(pool.scale.y).toBeLessThan(0.083);
    }
    kit.dispose();
  });

  it('the thermometer’s column ends at the temperature the model gives', () => {
    const { kit } = testKit();
    const scene = buildThermalScene(kit, options(ice, 'ice'));
    const column = kit.scene.getObjectByName('thermometer-column') as THREE.Mesh;
    const heights: [number, number][] = [];
    for (const share of [0, 0.3, 0.42, 1]) {
      const tau = share * totalTime(ice);
      scene.setTime?.(tau);
      heights.push([stateAt(ice, tau).t, column.scale.y]);
    }
    const [[t0, h0] = [0, 0], ...rest] = heights;
    const [t1, h1] = rest[rest.length - 1] ?? [1, 1];
    for (const [t, h] of rest) expect((h - h0) / (h1 - h0)).toBeCloseTo((t - t0) / (t1 - t0), 9);
  });
});
