import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { SceneKit } from '@/biology/view3d/kit';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { overlap } from '../gas/openingView';
import { AXIS, BENCH, DIAL, GAP, POLE } from '../magnetic/apparatus';
import { standingView, sunkInto } from '../magnetic/standingView';
import { PLACE_BUDGET, testPlace } from '../view3d/placeTesting';
import { G_GAP, SIDE, SWING, WIDTH } from './apparatus';
import { inductionCaption } from './caption3d';
import { averageEmf, emfAt, flux, fluxAt, peakEmf, threePhaseAt } from './model';
import { INDUCTION_VIEW, NORMAL, buildInductionScene, type InductionTexts } from './scene3d';
import { induction3d, type Induction3D } from './induction3d';
import { generatorOf, useInductionStore, type InductionState } from './store';

const base = (): InductionState => ({ ...useInductionStore.getState() });
const texts = {
  B: 'B',
  now: (m: Induction3D) => ({ n: 'n', phi: String(m.now.phi) }),
  e: (m: Induction3D) => `e = ${m.emf.toPrecision(3)} V`,
  phases: ['e₁', 'e₂', 'e₃'],
};
const build = (
  kit: SceneKit,
  o: Omit<Parameters<typeof buildInductionScene>[1], 'texts' | 'locale'> & {
    texts?: InductionTexts;
  },
) => buildInductionScene(kit, { texts, locale: 'vi', ...o });

/** The theme's own colours, for the tests that look at paint. */
const CSS = readFileSync(resolve(__dirname, '../../app/theme/tokens.css'), 'utf8');
const themeToken = (name: string) =>
  new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS)?.[1] ?? '#808080';

describe('induction 3D binding', () => {
  it('the voltmeter shows the mean e.m.f. only while the flux is changing', () => {
    const s = { ...base(), tab: 'flux' as const };
    const e = averageEmf(s.N, flux(s.B1, s.S, s.alpha1), flux(s.B2, s.S, s.alpha2), s.dt);
    for (const [turn, shown] of [
      [0, 0],
      [0.01, e],
      [0.5, e],
      [0.99, e],
      [1, 0],
    ] as const) {
      const m = induction3d({ ...s, turn });
      expect(m.readings).toEqual([shown]);
      expect(m.emf).toBe(e);
      expect(m.peak).toBe(Math.abs(e));
    }
  });

  it('Φ₂ = Φ₁ but for the rounding of the cosines: no e.m.f., and the dial stays at ±1 V', () => {
    for (const [B2, a1, a2] of [
      [0.1, 30, 330],
      [0.1, 45, 315],
      [-0.1, 30, 150],
      [-0.1, 45, 135],
    ] as const) {
      const at = `B₂ = ${String(B2)}, ${String(a1)}° → ${String(a2)}°`;
      const s = { ...base(), tab: 'flux' as const, B2, alpha1: a1, alpha2: a2, turn: 0.5 };
      const raw = averageEmf(s.N, flux(s.B1, s.S, a1), flux(B2, s.S, a2), s.dt);
      expect(raw, `${at}: the case has noise to clean`).not.toBe(0);
      const model = induction3d(s);
      expect([model.emf, model.peak, ...model.readings].map(Math.abs), at).toEqual([0, 0, 0]);
      const { kit } = testKit();
      const { needles, full } = build(kit, { model, electro: s.B1 !== B2 }).state();
      expect(needles[0], at).toBeCloseTo(0, 12);
      expect(full, at).toBe(1);
      kit.dispose();
    }
  });

  it('a field that dies or is born keeps the side of its other end at B = 0', () => {
    for (const [B1, B2, side] of [
      [-0.1, 0, -1],
      [0, -0.1, -1],
      [0.1, 0, 1],
      [0, 0.1, 1],
    ] as const)
      for (const turn of [0, 0.005, 0.5, 0.995, 1])
        expect(
          induction3d({ ...base(), tab: 'flux', B1, B2, turn }).fieldSign,
          `${String(B1)} → ${String(B2)}, turn ${String(turn)}`,
        ).toBe(side);
  });

  it('three phases: each coil’s own angle gives the model’s e₁, e₂, e₃', () => {
    const s = { ...base(), tab: 'generator' as const, threePhase: true, alpha0: 20, t: 0.0037 };
    const m = induction3d(s);
    const g = generatorOf(s);
    expect(m.coils).toHaveLength(3);
    expect(m.readings).toEqual(threePhaseAt(g, s.t));
    m.coils.forEach((turn, i) => {
      const e = peakEmf(g) * Math.sin(((m.now.angle + turn) * Math.PI) / 180);
      expect(e / peakEmf(g)).toBeCloseTo((m.readings[i] ?? NaN) / peakEmf(g), 12);
    });
    expect(induction3d({ ...s, threePhase: false }).readings).toEqual([emfAt(g, s.t)]);
  });

  it('shares stay between −1 and 1, and no field gives none', () => {
    for (const [B1, B2] of [
      [0, 0],
      [100, -100],
      [-100, 0],
    ] as const)
      for (const turn of [0, 0.25, 0.5, 1]) {
        const m = induction3d({ ...base(), tab: 'flux', B1, B2, turn });
        for (const v of [m.fieldShare, m.fluxShare]) expect(Math.abs(v)).toBeLessThanOrEqual(1);
        if (B1 === B2) expect([m.fieldShare, m.fluxShare]).toEqual([0, 0]);
      }
    const none = induction3d({ ...base(), tab: 'generator', gB: 0 });
    expect([none.fieldShare, none.fluxShare, none.peak]).toEqual([0, 0, 0]);
  });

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

describe('what the picture says about itself', () => {
  const says = (s: Partial<InductionState>, speed = 1) =>
    inductionCaption({ ...base(), tab: 'generator', ...s }, speed)
      .map((c) => c.vi)
      .join(' ');

  it('slower or faster than the real machine, by its period and the speed of the time bar', () => {
    expect(says({ f: 50 })).toContain('chậm hơn thật');
    // One period in 4 s at ×1: a machine of 100 s a turn is shown faster than it is.
    expect(says({ f: 0.01 })).toContain('nhanh hơn thật');
    expect(says({ f: 0.01 })).not.toContain('chậm');
    expect(says({ f: 0.25 })).not.toMatch(/chậm|nhanh/);
    expect(says({ f: 0.3 }, 2)).toContain('nhanh hơn thật');
    expect(says({ f: 0.2 }, 0.5)).toContain('chậm hơn thật');
  });

  it('where B passes 0 the caption says why the core is left unpainted', () => {
    const flux = (B1: number, B2: number) => says({ tab: 'flux', B1, B2 });
    for (const [B1, B2] of [
      [0.1, 0],
      [0, -0.1],
      [0.1, -0.1],
    ] as const)
      expect(flux(B1, B2)).toContain('Lúc B = 0');
    for (const [B1, B2] of [
      [0.1, 0.2],
      [0.1, 0.1],
      [0, 0],
    ] as const)
      expect(flux(B1, B2)).not.toContain('Lúc B = 0');
  });

  it('three coils of three sizes are said to have one S, and whose Φ₁ it is', () => {
    expect(says({ threePhase: true })).toMatch(/có cùng S; n₁, Φ₁ .* khung e₁/);
    expect(says({ threePhase: false })).not.toContain('Ba khung');
  });
});

/** The id the next geometry gets: nothing was made between two of these but the probes. */
const nextGeometry = () => {
  const probe = new THREE.BufferGeometry();
  probe.dispose();
  return probe.id;
};

describe('induction 3D scene', () => {
  it('moves with the clock without being built again: the coil, its texts and the field’s side', () => {
    const { kit, track, start } = testKit();
    const s = { ...base(), tab: 'flux' as const, B1: 0.2, B2: -0.2, alpha1: 0, alpha2: 90 };
    const modelAt = (turn: number) => induction3d({ ...s, turn });
    const scene = build(kit, { model: modelAt(1), modelAt, electro: true });
    const coil = kit.scene.getObjectByName('ind-coil');
    const before = nextGeometry();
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
      // The pointer stands at the reading: the mean e.m.f. on the way, zero at both ends.
      const shown = turn > 0 && turn < 1 ? state.emf : 0;
      expect(state.needles[0]).toBeCloseTo((SWING * shown) / state.full, 12);
    }
    expect(nextGeometry()).toBe(before + 1);
    expectAllFreed(kit, track, start);
  });

  it('turns the drawn coil to the model’s normal and frees all', () => {
    for (const threePhase of [false, true]) {
      const { kit, track, start } = testKit();
      const s = { ...base(), tab: 'generator' as const, alpha0: 0, t: 0.0025, threePhase };
      const modelAt = (t: number) => induction3d({ ...s, t });
      const scene = build(kit, { model: modelAt(s.t), modelAt });
      const before = nextGeometry();
      for (const t of [0.0025, 0.0071, 0.02, 0.04]) {
        scene.setTime?.(t);
        const { coilNormal, now, needles, readings, full } = scene.state();
        now.normal.forEach((v, i) => {
          expect(coilNormal[i]).toBeCloseTo(v, 12);
        });
        expect(needles).toHaveLength(threePhase ? 3 : 1);
        readings.forEach((e, i) => {
          expect(needles[i]).toBeCloseTo((SWING * e) / full, 12);
        });
      }
      expect(nextGeometry()).toBe(before + 1);
      expect(kit.scene.getObjectByName('ind-coil-before')).toBeUndefined();
      expectAllFreed(kit, track, start);
    }
  });

  it('the generator lies on its side: B⃗ points down, from the north pole on top to the south', () => {
    const { kit } = testKit();
    build(kit, { model: induction3d({ ...base(), tab: 'generator' }) });
    kit.scene.updateMatrixWorld();
    const at = (name: string) =>
      kit.scene.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
    expect(at('ind-north').y).toBeGreaterThan(at('ind-south').y + 2 * G_GAP);
    const lines = kit.scene.getObjectByName('ind-field') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    lines.getMatrixAt(0, m);
    const down = new THREE.Vector3(0, 1, 0).transformDirection(m.premultiply(lines.matrixWorld));
    expect(down.y).toBeCloseTo(-1, 9);
    kit.dispose();
  });

  it('nothing turns through a pole or the plate, over the whole circle', () => {
    // The farthest point of the winding from the axle, and the normal's tip.
    const reach = Math.hypot(SIDE + 0.006, WIDTH + 0.002);
    expect(reach).toBeLessThan(GAP);
    expect(reach).toBeLessThan(G_GAP);
    expect(NORMAL.flux).toBeLessThan(GAP);
    expect(NORMAL.generator).toBeLessThan(G_GAP);
    expect(AXIS - SIDE - 0.006).toBeGreaterThan(DIAL.top + 0.02);
  });

  it('each name keeps to its own part all the way round, and Φ stands still off the coil', () => {
    const phi = 'Φ = 8,66·10⁻⁴ Wb';
    for (const B of [0.1, -0.1]) {
      const { kit } = testKit();
      const s = { ...base(), tab: 'flux' as const, B1: B, B2: B, alpha1: 0, alpha2: 360 };
      const modelAt = (turn: number) => induction3d({ ...s, turn });
      const scene = build(kit, {
        model: modelAt(0),
        modelAt,
        texts: {
          ...texts,
          now: () => ({ n: 'n', phi }),
          before: { n: 'n₁', phi: `Φ₁${phi.slice(1)}` },
          e: () => 'e trung bình trong Δt = −1,73·10⁻³ V',
        },
      });
      const view = standingView(scene, INDUCTION_VIEW);
      expect(view.fits).toBe(true);
      expect(view.subjectHeightShare).toBeGreaterThan(0.5);
      const named = (text: string) => view.names().find(([t]) => t === text)?.[1];
      const still = named(phi);
      for (let turn = 0; turn <= 1; turn += 1 / 24) {
        scene.setTime?.(turn);
        const at = `B = ${String(B)}, turn ${turn.toFixed(2)}`;
        const names = view.names();
        // The poles' names are painted on them: B, n, n₁, Φ, Φ₁ and e are left.
        expect(names, at).toHaveLength(6);
        for (const [i, [text, r]] of names.entries())
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${text} on ${other}, ${at}`).toBe(false);
        const box = named(phi);
        expect(box, at).toEqual(still);
        // Φ close over the coil, n₁ short of the pole its arrow points to.
        expect(view.px(0, AXIS + SIDE, 0).y - (box?.bottom ?? NaN), at).toBeLessThan(55);
        expect(named('n₁')?.right, at).toBeLessThan(view.px(GAP, AXIS, POLE.d / 2).x);
        const [nx, , nz] = scene.state().coilNormal;
        // The coil's corners stay under Φ; the tip of n⃗ is right under its own name.
        for (const side of [SIDE, -SIDE])
          expect(view.px(-nz * side, AXIS + SIDE, nx * side).y, at).toBeGreaterThan(
            box?.bottom ?? NaN,
          );
        const tip = view.px(nx * NORMAL.flux, AXIS, nz * NORMAL.flux);
        const n = named('n');
        expect(tip.y - (n?.bottom ?? NaN), at).toBeCloseTo(4.8, 6);
        expect(((n?.left ?? NaN) + (n?.right ?? NaN)) / 2, at).toBeCloseTo(tip.x, 6);
      }
      kit.dispose();
    }
  });

  it('the generator’s names keep apart all the way round and stand on the stage', () => {
    for (const threePhase of [false, true]) {
      const { kit } = testKit();
      const s = { ...base(), tab: 'generator' as const, threePhase };
      const modelAt = (t: number) => induction3d({ ...s, t });
      const scene = build(kit, {
        model: modelAt(0),
        modelAt,
        texts: {
          ...texts,
          now: () => ({ n: 'n', phi: 'Φ = −8,66·10⁻⁴ Wb' }),
          e: () => 'e = −62,8 V',
        },
      });
      const view = standingView(scene, INDUCTION_VIEW);
      expect(view.fits).toBe(true);
      expect(view.subjectHeightShare).toBeGreaterThan(0.5);
      for (let i = 0; i <= 24; i++) {
        scene.setTime?.((i / 24) * 0.02);
        const names = view.names();
        expect(names).toHaveLength(threePhase ? 3 : 4);
        for (const [k, [text, r]] of names.entries()) {
          expect(r.top, text).toBeGreaterThan(0);
          for (const [other, q] of names.slice(k + 1))
            expect(overlap(r, q), `${text} on ${other}, step ${String(i)}`).toBe(false);
        }
      }
      kit.dispose();
    }
  });

  it('B leaves the north pole (red) and enters the south pole (blue)', () => {
    for (const B2 of [0.2, -0.2]) {
      const { kit, track, start } = testKit('medium', undefined, themeToken);
      const model = induction3d({ ...base(), tab: 'flux', B2 });
      build(kit, { model, electro: true });
      const north = kit.scene.getObjectByName('ind-north');
      const south = kit.scene.getObjectByName('ind-south');
      // The field points along +x when fieldSign is 1: it leaves the pole on the −x side.
      expect(Math.sign(north?.position.x ?? 0)).toBe(-model.fieldSign);
      expect(Math.sign(south?.position.x ?? 0)).toBe(model.fieldSign);
      const colorOf = (o: THREE.Object3D | undefined) =>
        `#${((o?.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()}`;
      expect(colorOf(north)).toBe(themeToken('--place-paint'));
      expect(colorOf(south)).toBe(themeToken('--place-paint-blue'));
      expectAllFreed(kit, track, start);
    }
  });

  it('no field at all: no magnet, no field lines, the pointer at zero', () => {
    for (const s of [
      { tab: 'flux' as const, B1: 0, B2: 0, turn: 0.5 },
      { tab: 'generator' as const, gB: 0, t: 0.004 },
    ]) {
      const { kit } = testKit();
      const scene = build(kit, { model: induction3d({ ...base(), ...s }) });
      for (const name of ['ind-north', 'ind-south', 'ind-field'])
        expect(kit.scene.getObjectByName(name), name).toBeUndefined();
      expect(scene.state().needles[0]).toBeCloseTo(0, 12);
      kit.dispose();
    }
  });

  it('an electromagnet has poles, their letters and B only while there is a field', () => {
    for (const B1 of [0.1, -0.1]) {
      const { kit, track, start } = testKit();
      const s = { ...base(), tab: 'flux' as const, B1, B2: 0, alpha1: 0, alpha2: 0 };
      const modelAt = (turn: number) => induction3d({ ...s, turn });
      const scene = build(kit, { model: modelAt(1), modelAt, electro: true });
      const shown = () => {
        const names: string[] = [];
        kit.scene.updateMatrixWorld();
        kit.scene.traverseVisible((o) => {
          const text = (o as { element?: HTMLElement }).element?.textContent;
          if (o.name || text) names.push(text ?? o.name);
        });
        return names;
      };
      /** Where the iron begins, from the middle of the gap towards ±x (the coil is nearer). */
      const iron = (side: number) => {
        const meshes: THREE.Object3D[] = [];
        kit.scene.traverseVisible((o) => {
          if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) meshes.push(o);
        });
        const from = new THREE.Vector3(side * (NORMAL.flux + 0.002), AXIS + 0.03, 0.03);
        const ray = new THREE.Raycaster(from, new THREE.Vector3(side, 0, 0));
        return Math.abs(ray.intersectObjects(meshes, false)[0]?.point.x ?? NaN);
      };
      const magnetic = ['ind-north', 'ind-south', 'ind-field', 'B'];
      const before = nextGeometry();
      for (const turn of [1, 0.995, 0, 1]) {
        scene.setTime?.(turn);
        const at = `B₁ = ${String(B1)}, turn ${String(turn)}`;
        for (const name of magnetic)
          expect(shown().includes(name), `${name}, ${at}`).toBe(turn < 1);
        if (turn < 1)
          expect(Math.sign(kit.scene.getObjectByName('ind-north')?.position.x ?? 0), at).toBe(
            -Math.sign(B1),
          );
        // The bare core stands where the painted poles stood.
        for (const side of [-1, 1]) expect(Math.abs(iron(side) - GAP), at).toBeLessThan(0.0015);
      }
      expect(nextGeometry()).toBe(before + 1);
      expectAllFreed(kit, track, start);
    }
  });

  it('flux tab: a ghost coil before the change', () => {
    const { kit, track, start } = testKit();
    const model = induction3d({ ...base(), tab: 'flux' });
    build(kit, { model, texts: { ...texts, before: { n: 'n₁', phi: 'Φ₁' } } });
    expect(kit.scene.getObjectByName('ind-coil-before')).toBeDefined();
    expectAllFreed(kit, track, start);
  });

  it('every form keeps to the budget of a place', () => {
    for (const [name, s] of [
      ['flux', { tab: 'flux' as const, turn: 0.5 }],
      ['electromagnet', { tab: 'flux' as const, B2: -0.05, turn: 0.2 }],
      ['generator', { tab: 'generator' as const }],
      ['three phases', { tab: 'generator' as const, threePhase: true }],
    ] as const) {
      const { kit } = testKit();
      const state = { ...base(), ...s };
      const scene = build(kit, {
        model: induction3d(state),
        electro: state.tab === 'flux' && state.B1 !== state.B2,
        place: testPlace('workshop'),
      });
      const cost = drawStats(kit.scene);
      expect(cost.calls, name).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(cost.triangles, name).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expect(sunkInto(scene, BENCH), name).toBeLessThan(1e-4);
      kit.dispose();
    }
  });
});
