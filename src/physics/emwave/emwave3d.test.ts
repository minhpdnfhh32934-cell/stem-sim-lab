import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { HUD, STAGE, openingView, overlap } from '../gas/openingView';
import { PLACE_BUDGET } from '../view3d/placeTesting';
import { AMP, SPAN, WAVES, crestAt, fieldsAt, phaseAt, xAt } from './emwave3d';
import { EM_BANDS, bandsOf } from './model';
import { EM_VIEW, buildEmScene } from './scene3d';
import { SOURCE_NAMES, sourceBand } from './sources';

const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);

describe('electromagnetic wave 3D shape', () => {
  it('E ⊥ B ⊥ the direction of travel, in phase, one wavelength = SPAN / WAVES', () => {
    for (const phase of [0, 0.7, 2.1])
      for (let u = 0; u <= WAVES; u += 0.05) {
        const { e, b } = fieldsAt(u, phase);
        expect(dot(e, b)).toBe(0);
        expect(dot(e, [1, 0, 0])).toBe(0);
        expect(dot(b, [1, 0, 0])).toBe(0);
        // In phase: the same signed size at every point.
        expect(e[1]).toBe(b[2]);
        // Periodic in u with period 1 (one wavelength).
        expect(fieldsAt(u + 1, phase).e[1]).toBeCloseTo(e[1], 12);
        expect(Math.abs(e[1])).toBeLessThanOrEqual(AMP);
      }
    expect(xAt(1) - xAt(0)).toBeCloseTo(SPAN / WAVES, 15);
    expect(phaseAt(1)).toBeCloseTo(2 * Math.PI, 15);
  });
});

describe('electromagnetic wave 3D scene', () => {
  it('the λ bracket goes from crest to crest while the wave travels; E and B stay on theirs', () => {
    const { kit } = testKit();
    const scene = buildEmScene(kit, { texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ' } });
    const at = (name: string) => {
      let x = NaN;
      kit.scene.traverse((o) => {
        if ((o as { element?: HTMLElement }).element?.textContent === name) x = o.position.x;
      });
      return x;
    };
    for (let i = 0; i < 130; i++) {
      scene.setTime?.(i / 60);
      const { phase, crest } = scene.state();
      const u = crestAt(phase);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      expect(crest).toBeCloseTo(xAt(u), 12);
      // A crest at both ends of the bracket.
      expect(fieldsAt(u, phase).e[1]).toBeCloseTo(AMP, 9);
      expect(fieldsAt(u + 1, phase).e[1]).toBeCloseTo(AMP, 9);
      expect(at('B')).toBeCloseTo(crest, 12);
      expect(Math.abs(at('E') - crest)).toBeLessThan(0.5);
      expect(at('λ')).toBeCloseTo(crest + SPAN / WAVES / 2, 12);
    }
  });

  it('moves without rebuilding, labels λ and frees all', () => {
    const { kit, track, start } = testKit();
    const scene = buildEmScene(kit, { texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ = 500 nm' } });
    // Positions are stored as 32-bit floats.
    expect(scene.state().eAt0).toBeCloseTo(0, 5);
    scene.setTime?.(0.25);
    const s = scene.state();
    expect(s.phase).toBeCloseTo(Math.PI / 2, 12);
    // sin(−π/2) at the start of the drawn part, for E and B alike.
    expect(s.eAt0).toBeCloseTo(-AMP, 5);
    expect(s.bAt0).toBeCloseTo(-AMP, 5);
    expect(s.crestGap).toBeCloseTo(SPAN / WAVES, 15);
    const texts: string[] = [];
    kit.scene.traverse((o) => {
      const el = (o as { element?: HTMLElement }).element;
      if (el?.textContent) texts.push(el.textContent);
    });
    expect(texts).toEqual(expect.arrayContaining(['E', 'B', 'c', 'λ = 500 nm']));
    expectAllFreed(kit, track, start);
  });

  it('E⃗, B⃗ and the direction of travel are right-handed, and every arrow ends on its curve', () => {
    const { kit } = testKit();
    const scene = buildEmScene(kit, { texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ' } });
    const m = new THREE.Matrix4();
    /** The tips of the heads (their local origin) and where the curve is there. */
    const tips = (name: string) => {
      const heads = kit.scene.getObjectByName(name) as THREE.InstancedMesh;
      heads.updateWorldMatrix(true, false);
      return Array.from({ length: heads.count }, (_, k) => {
        heads.getMatrixAt(k, m);
        return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(heads.matrixWorld);
      });
    };
    for (const t of [0, 0.13, 0.5, 0.81]) {
      scene.setTime?.(t);
      const e = tips('em-e-heads');
      const b = tips('em-b-heads');
      e.forEach((p, k) => {
        const q = b[k] ?? new THREE.Vector3();
        const u = ((p.x + SPAN / 2) / SPAN) * WAVES;
        const drawn = fieldsAt(u, scene.state().phase);
        expect(p.y).toBeCloseTo(drawn.e[1], 3);
        expect(p.z).toBeCloseTo(0, 9);
        expect(q.x).toBeCloseTo(p.x, 6);
        expect(q.z).toBeCloseTo(drawn.b[2], 3);
        expect(q.y).toBeCloseTo(0, 6);
        // E⃗ × B⃗ points along the travel wherever the fields are not zero.
        if (Math.abs(p.y) > 0.01) expect(p.y * q.z).toBeGreaterThan(0);
      });
    }
    kit.dispose();
  });

  it('moving makes nothing: the same geometries from start to end', () => {
    const { kit } = testKit();
    const scene = buildEmScene(kit, { texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ' } });
    const next = () => {
      const probe = new THREE.BufferGeometry();
      probe.dispose();
      return probe.id;
    };
    const before = next();
    for (let t = 0; t < 2; t += 0.1) scene.setTime?.(t);
    expect(next()).toBe(before + 1);
    kit.dispose();
  });

  it('a wavelength has an example from one of its own bands, or none where the example sends none', () => {
    for (let e = -14; e <= 5; e += 0.05) {
      const lambda = 10 ** e;
      const id = sourceBand(lambda);
      // Gamma rays of radioactive nuclei start at about 0.1 pm, the light of a mercury lamp at 185 nm.
      const none = lambda < 0.999e-13 || (lambda > 3e-9 && lambda < 1.85e-7);
      expect(id === null, String(lambda)).toBe(none);
      if (id) expect(bandsOf(lambda).map((b) => b.id)).toContain(id);
    }
    expect(sourceBand(0.03)).toBe('microwave');
    expect(sourceBand(100)).toBe('radio');
    expect(sourceBand(5e-7)).toBe('visible');
    // Its two borders, which it shares with infrared and ultraviolet: the light bulb sends both.
    for (const lambda of [3.8e-7, 7.6e-7]) expect(sourceBand(lambda)).toBe('visible');
    // Ultraviolet and X-rays overlap from 1 to 3 nm: no mercury lamp sends that.
    expect(sourceBand(2e-9)).toBe('xray');
    expect(sourceBand(2.5e-7)).toBe('uv');
    expect(sourceBand(1.85e-7)).toBe('uv');
    expect(sourceBand(1e-12)).toBe('gamma');
    for (const lambda of [3.1e-9, 1e-8, 5e-8, 1e-7, 1e-14, 5e-14])
      expect(sourceBand(lambda), String(lambda)).toBeNull();
  });

  it('each source is freed, keeps to the budget and stands behind the wave, off its names', () => {
    for (const { id } of EM_BANDS) {
      const { kit, track, start } = testKit();
      const source = SOURCE_NAMES[id].vi;
      const scene = buildEmScene(kit, {
        texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ = 500 nm', source },
        source: id,
      });
      const cost = drawStats(kit.scene);
      expect(cost.calls, id).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(cost.triangles, id).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      const box = new THREE.Box3().setFromObject(
        kit.scene.getObjectByName('em-source') ?? new THREE.Object3D(),
      );
      expect(box.max.x, id).toBeLessThan(-SPAN / 2 - 0.35);
      const view = openingView(scene, EM_VIEW, HUD);
      // The source stands on its own base, with nothing under the wave, and has its name beside it.
      const base = new THREE.Box3().setFromObject(
        kit.scene.getObjectByName('em-base') ?? new THREE.Object3D(),
      );
      expect(base.max.y, id).toBeCloseTo(box.min.y, 1);
      expect(base.max.x, id).toBeLessThan(-SPAN / 2);
      // Nothing of it sticks out past the base, which itself is in the picture.
      expect(box.min.x, id).toBeGreaterThan(base.min.x);
      expect(box.max.x, id).toBeLessThan(base.max.x);
      expect(view.px(base.min.x, base.min.y, base.max.z).x, id).toBeGreaterThanOrEqual(0);
      const corner = view.px(base.max.x, base.min.y, base.max.z);
      const name = view.names().find(([text]) => text === source)?.[1];
      const from = Math.hypot((name?.left ?? NaN) - corner.x, (name?.top ?? NaN) + 13 - corner.y);
      expect(from, id).toBeLessThan(24);
      for (let i = 0; i <= 40; i++) {
        scene.setTime?.(i / 40);
        const names = view.names();
        expect(names).toHaveLength(5);
        for (const [k, [text, r]] of names.entries()) {
          const at = `${text}, ${id}, step ${String(i)}`;
          expect(r.left, at).toBeGreaterThanOrEqual(0);
          expect(r.right, at).toBeLessThanOrEqual(STAGE.width);
          for (const [other, q] of names.slice(k + 1))
            expect(overlap(r, q), `${other} on ${at}`).toBe(false);
        }
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('without a source too the waves and their names are whole on every stage', () => {
    const sizes = [
      STAGE,
      ...[
        [808, 560],
        [1100, 620],
        [1360, 740],
      ].map(([width = 0, height = 0]) => ({ width, height })),
    ];
    for (const stage of sizes) {
      const { kit } = testKit();
      const scene = buildEmScene(kit, {
        texts: { E: 'E', B: 'B', c: 'c', lambda: 'λ = 100 nm' },
        source: null,
      });
      const view = openingView(scene, EM_VIEW, HUD, stage);
      const at = JSON.stringify(stage);
      for (const [x, y, z] of [
        [0, AMP, 0],
        [0, -AMP, 0],
        [0, 0, AMP],
        [0, 0, -AMP],
      ] as const)
        for (const end of [-SPAN / 2, SPAN / 2]) {
          const p = view.px(x + end, y, z);
          expect(p.x, at).toBeGreaterThan(0);
          expect(p.x, at).toBeLessThan(stage.width);
          expect(p.y, at).toBeGreaterThan(0);
          expect(p.y, at).toBeLessThan(stage.height);
        }
      for (let i = 0; i <= 20; i++) {
        scene.setTime?.(i / 20);
        for (const [text, r] of view.names()) {
          expect(r.left, `${text}, ${at}, step ${String(i)}`).toBeGreaterThanOrEqual(0);
          expect(r.right, `${text}, ${at}, step ${String(i)}`).toBeLessThanOrEqual(stage.width);
        }
      }
      kit.dispose();
    }
  });
});
