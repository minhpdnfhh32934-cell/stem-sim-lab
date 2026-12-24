import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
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
import { interferenceView } from './draw';
import { IF, InterferenceEngine, interferenceInput, sourcesOf } from './engine';
import {
  MIN_PER_LAMBDA,
  crestRoom,
  heightAt,
  meshCells,
  riseScale,
  sceneScale,
  surfaceGrid,
} from './interference3d';
import { amplitudeAt, waveAt } from './model';
import { interference } from './scenes';
import { NAME_SIDE, WATER, buildInterferenceScene } from './scene3d';
import { setPhase, waveUniforms } from './water';

const p = { ...interference.defaults };
const q = interferenceInput(p);
const [s1, s2] = sourcesOf(q);

describe('interference 3D binding', () => {
  it('the height at M is the engine’s displacement u(M)/(2a) at every moment', () => {
    const engine = new InterferenceEngine();
    engine.reset(p);
    const state = new Float64Array(engine.stateSize);
    const m = q.m;
    if (!m) throw new Error('no M');
    for (let i = 0; i < 200; i++) {
      engine.step();
      engine.readState(state);
      const t = state[IF.t] ?? NaN;
      expect(heightAt(s1, s2, m.x, m.y, t)).toBeCloseTo((state[IF.u] ?? NaN) / (2 * q.a), 12);
    }
  });

  it('on S₁S₂ maxima stand still at the amplitude 2a|cos(πΔr/λ)| of the model', () => {
    for (const x of [-0.03, -0.015, 0, 0.0075, 0.02]) {
      const dr = Math.abs(x - s2.x) - Math.abs(x - s1.x);
      const amp = amplitudeAt(q.a, dr, q.lambda1) / (2 * q.a);
      let peak = 0;
      for (let k = 0; k < 400; k++)
        peak = Math.max(peak, Math.abs(heightAt(s1, s2, x, 0, (k / 400) * (1 / q.f1))));
      expect(peak).toBeCloseTo(amp, 3);
    }
  });

  it('never fewer than 4 grid points per wavelength; too fine a wave draws no surface', () => {
    const v = interferenceView(p);
    const g = surfaceGrid(v, q.lambda1, 200);
    if (!g) throw new Error('no grid');
    expect(q.lambda1 / g.step).toBeGreaterThanOrEqual(MIN_PER_LAMBDA);
    expect(g.nx * g.step).toBeGreaterThanOrEqual(v.xMax - v.xMin);
    expect(surfaceGrid(v, q.lambda1 / 100, 200)).toBeNull();
  });
});

describe('the ripple tank: the binding', () => {
  it('enlarges the crests by a round factor and never past the room they have', () => {
    for (const d of [0.01, 0.1, 0.5])
      for (const v of [0.01, 0.3, 5])
        for (const a of [1e-5, 2e-4, 0.02]) {
          const input = interferenceInput({ ...p, d, v, a });
          const view = interferenceView({ ...p, d, v, a });
          const S = riseScale(view, input.lambda1, a);
          expect(2 * a * S).toBeGreaterThan(0);
          expect(2 * a * S).toBeLessThanOrEqual(crestRoom(view, input.lambda1) * (1 + 1e-6));
        }
  });

  it('the moving mesh has at least 4 cells per wavelength, or stays flat', () => {
    const v = interferenceView(p);
    for (const lambda of [0.001, 0.004, 0.01, 0.03, 5]) {
      const cells = meshCells(v, lambda, 8000);
      if (!cells) continue;
      expect((lambda * cells.nx) / (v.xMax - v.xMin)).toBeGreaterThanOrEqual(MIN_PER_LAMBDA - 0.1);
      expect(cells.nx * cells.ny).toBeLessThanOrEqual(8000);
    }
    expect(meshCells(v, q.lambda1, 8000)).not.toBeNull();
    expect(meshCells(v, 0.001, 8000)).toBeNull();
  });
});

const texts = { S1: 'S₁', S2: 'S₂', M: 'M' };
const front: [number, number, number] = [0.12, 0, 1];

function tank(params: Record<string, number>, state: Float64Array | null, place = false) {
  const made = testKit();
  const input = interferenceInput(params);
  const view = interferenceView(params);
  const lambdaMin = Math.min(input.lambda1, input.lambda2);
  const crest = 2 * input.a * riseScale(view, lambdaMin, input.a);
  const sources = sourcesOf(input);
  const scene = buildInterferenceScene(made.kit, {
    sources,
    view,
    lambdaMin,
    m: input.m,
    crest,
    place: place ? testPlace('workshop') : null,
    texts,
    read: () => state,
  });
  return { ...made, scene, input, view, sources, k: sceneScale(view), crest };
}

describe('the ripple tank: the scene', () => {
  it('moves water, balls and M to the engine’s time without rebuilding; frees all', () => {
    for (const params of [p, { ...p, mode: 1, f2: 12 }]) {
      const state = new Float64Array(5);
      const { kit, track, start, scene, input, view, sources, k, crest } = tank(params, state);
      const water = kit.scene.getObjectByName('if-water') as THREE.Mesh;
      const before = water.geometry;
      expect(scene.state().grid).not.toBeNull();
      state[IF.t] = 0.0371;
      scene.tick?.(1 / 60);
      expect(water.geometry).toBe(before);
      const m = input.m;
      if (!m) throw new Error('no M');
      expect(scene.state().t).toBe(0.0371);
      const hM = heightAt(...sources, m.x, m.y, 0.0371);
      expect(scene.state().hM).toBeCloseTo(hM, 15);
      // Every point of the water: the model's u, `crest` high where u = 2a.
      const [cx, cy] = [(view.xMin + view.xMax) / 2, (view.yMin + view.yMax) / 2];
      const at = water.geometry.getAttribute('position');
      expect(at.count).toBeGreaterThan(1000);
      for (let i = 0; i < at.count; i += 37) {
        const u = heightAt(...sources, cx + at.getX(i) / k, cy - at.getZ(i) / k, 0.0371);
        expect(at.getY(i)).toBeCloseTo(crest * k * u, 6);
      }
      // M floats on it, at its own place of the tank.
      const float = kit.scene.getObjectByName('if-M') as THREE.Group;
      expect(float.position.x).toBeCloseTo((m.x - cx) * k, 12);
      expect(float.position.z).toBeCloseTo(-(m.y - cy) * k, 12);
      expect(float.position.y).toBeCloseTo(WATER + crest * k * hM, 12);
      // The balls: at S₁ and S₂, each moved by its own source's displacement.
      const m4 = new THREE.Matrix4();
      const ball = new THREE.Vector3();
      const balls: THREE.Vector3[] = [];
      kit.scene.updateMatrixWorld(true);
      kit.scene.traverse((o) => {
        if (o.name !== 'if-balls') return;
        const beads = o as THREE.InstancedMesh;
        for (let i = 0; i < beads.count; i++) {
          beads.getMatrixAt(i, m4);
          balls.push(ball.setFromMatrixPosition(m4).applyMatrix4(beads.matrixWorld).clone());
        }
      });
      expect(balls).toHaveLength(2);
      sources.forEach((s, i) => {
        expect(balls[i]?.x).toBeCloseTo((s.x - cx) * k, 6);
        expect(balls[i]?.z).toBeCloseTo(cy * k, 6);
        const u = waveAt(s, input.a, 0, 0.0371) / (2 * input.a);
        expect((balls[i]?.y ?? NaN) - WATER).toBeCloseTo(crest * k * u, 6);
      });
      expectAllFreed(kit, track, start);
    }
  });

  it('the shader gets the model’s waves: k and the sources in the picture, phases within a turn', () => {
    const { sources, k, kit } = tank(p, null);
    const u = waveUniforms(sources, (s) => [s.x * k, s.y * k], k, 1);
    const t = 612.345;
    setPhase(u, sources, t);
    expect(Math.abs(u.uPhase.value.x)).toBeLessThanOrEqual(2 * Math.PI);
    // The formula of the shader, written out, gives the model's height.
    for (const [x, y] of [
      [0.02, 0.03],
      [-0.06, 0.01],
    ] as const) {
      const r1 = Math.hypot(x * k - u.uS1.value.x, y * k - u.uS1.value.y);
      const r2 = Math.hypot(x * k - u.uS2.value.x, y * k - u.uS2.value.y);
      const wave =
        0.5 *
        (Math.cos(u.uPhase.value.x - u.uQ.value.x * r1) +
          Math.cos(u.uPhase.value.y - u.uQ.value.y * r2));
      expect(wave).toBeCloseTo(heightAt(...sources, x, y, t), 9);
    }
    kit.dispose();
  });

  it('the lines on the water are the model’s maxima and minima; none with two frequencies', () => {
    const { sources, k, kit } = tank(p, null);
    const at = (s: { x: number; y: number }): [number, number] => [s.x * k, s.y * k];
    const u = waveUniforms(sources, at, k, 1);
    expect(u.uLines.value).toBe(1);
    // The shader's order (r₂ − r₁)/λ, written out: whole on a maximum, a half more on a minimum.
    for (const x of [-0.045, -0.0075, 0, 0.0075, 0.015, 0.03]) {
      const r1 = Math.hypot(x * k - u.uS1.value.x);
      const r2 = Math.hypot(x * k - u.uS2.value.x);
      const order = (u.uQ.value.x / 6.283185307) * (r2 - r1);
      const amp = amplitudeAt(q.a, (r2 - r1) / k, q.lambda1);
      expect(amp).toBeCloseTo(2 * q.a * Math.abs(Math.cos(Math.PI * order)), 9);
    }
    kit.dispose();
    const two = tank({ ...p, mode: 1, f2: 12 }, null);
    expect(waveUniforms(two.sources, at, k, 1).uLines.value).toBe(0);
    two.kit.dispose();
  });

  it('draws the whole range of values in view, within the budget; too fine a wave: still water', () => {
    const cases = [
      p,
      { ...p, mode: 1, f2: 100 },
      { ...p, d: 0.01, d1: 1, d2: 1 },
      { ...p, d: 0.5, d1: 0.4, d2: 0.3 },
      { ...p, d: 0.01, d1: 0.01, d2: 0.01, a: 0.02 },
      { ...p, v: 5, f: 1, a: 0.02 },
      { ...p, v: 0.01, f: 100 },
      // A typed problem or a file: the sources the other way round, or in one place.
      { ...p, d: -0.1 },
      { ...p, d: 0 },
      // No point is that far from both: no M.
      { ...p, d1: 0.01, d2: 0.02 },
    ];
    for (const params of cases) {
      const at = JSON.stringify(params);
      const state = new Float64Array(5);
      state[IF.t] = 0.013;
      const { kit, track, start, scene, input } = tank(params, state, true);
      const water = new THREE.Box3().setFromObject(
        kit.scene.getObjectByName('if-water') as THREE.Mesh,
      );
      expect([...water.min.toArray(), ...water.max.toArray()].every(Number.isFinite), at).toBe(
        true,
      );
      // The water never climbs over the foam round it.
      expect(water.max.y - WATER, at).toBeLessThan(0.02);
      if (!scene.state().grid) expect(water.max.y - water.min.y, at).toBe(0);
      expect(kit.scene.getObjectByName('if-M') !== undefined, at).toBe(input.m !== null);
      const balls = kit.scene.getObjectByName('if-balls') as THREE.InstancedMesh;
      balls.computeBoundingSphere();
      expect(balls.boundingSphere?.radius ?? NaN, at).toBeLessThan(0.4);
      const m4 = new THREE.Matrix4();
      balls.getMatrixAt(0, m4);
      expect(m4.elements[0], at).toBeGreaterThanOrEqual(0);
      expect(m4.elements[0], at).toBeLessThan(0.012);
      const view = placeFrameMetrics(
        scene.bounds,
        front,
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      expect(view.fits, at).toBe(true);
      const stats = drawStats(kit.scene);
      expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });

  it('opens with its names apart and clear of what they name', () => {
    const { kit, scene, sources, view, k } = tank(p, null);
    expect(placeLabelOverlaps(scene, front, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS)).toEqual([]);
    const names: Record<string, THREE.Vector3> = {};
    kit.scene.traverse((o) => {
      const name = (o as { element?: HTMLElement }).element?.textContent;
      if (name) names[name] = o.position;
    });
    const float = kit.scene.getObjectByName('if-M') as THREE.Group;
    expect((names.M?.y ?? NaN) - float.position.y).toBeGreaterThan(0.045);
    const cx = (view.xMin + view.xMax) / 2;
    const [x1, x2] = sources.map((s) => (s.x - cx) * k);
    expect((x1 ?? NaN) - (names['S₁']?.x ?? NaN)).toBeCloseTo(NAME_SIDE, 12);
    expect((names['S₂']?.x ?? NaN) - (x2 ?? NaN)).toBeCloseTo(NAME_SIDE, 12);
    kit.dispose();
  });
});
