import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { COARSE_PIXELS } from '@/ui/three/useThreeHost';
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
  CROWDED_SIZE,
  FAINT_SIZE,
  MIN_PER_LAMBDA,
  TANK,
  crestRoom,
  heightAt,
  meshCells,
  riseScale,
  sceneScale,
  surfaceGrid,
} from './interference3d';
import { amplitudeAt, waveAt } from './model';
import { interference } from './scenes';
import { HUD, STAGE, openingView } from '../gas/openingView';
import { BAR, BAR_FRONT, NAME_SIDE, WATER, buildInterferenceScene } from './scene3d';
import { FADE, screenMaterial, setPhase, waterMaterial, waveUniforms } from './water';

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

  it('is seen from so far above that the water fills much of the stage, S₁S₂ behind the bar', () => {
    const { kit, scene } = tank(p, null, true);
    // The stage of a 1366×768 window, free between the chips and the caption.
    const { camera } = placeFrameMetrics(scene.bounds, front, HUD, { ...STAGE, fov: 50 });
    kit.dispose();
    const { height } = STAGE;
    const y = (h: number, z: number) =>
      ((1 - new THREE.Vector3(0, WATER + h, z).project(camera).y) / 2) * height;
    const deep = TANK / 2.6;
    expect((y(0, deep) - y(0, -deep)) / height).toBeGreaterThan(0.35);
    // The bar of the dippers, a few pixels thick, lies over the water before the segment.
    expect(y(BAR + 0.003, BAR_FRONT) - y(0, 0)).toBeGreaterThan(8);
  });

  it('nothing stands before M, wherever it floats, but the ball right beside it', () => {
    const at = (d1: number, d2: number) => ({ ...p, d1, d2 });
    // Midway between the sources, where M sinks deepest as the bar rises: λ = S₁S₂, waves of full height.
    const places = [p, { ...at(0.05, 0.05), f: 3, a: 3.4e-4 }];
    // On the central maximum, then all over the water: S₁S₂ = 10 cm, and the view grows with M.
    for (let d1 = 0.05; d1 < 0.4; d1 += 0.01) places.push(at(d1, d1));
    for (let d1 = 0.01; d1 < 0.4; d1 *= 1.25)
      for (let d2 = 0.01; d2 < 0.4; d2 *= 1.25) places.push(at(d1, d2));
    let seen = 0;
    for (const params of [...places, ...places.map((v) => ({ ...v, mode: 1 }))]) {
      if (!interferenceInput(params).m) continue;
      for (const place of [true, false]) {
        const state = new Float64Array(5);
        const { kit, scene, input, sources, view, k } = tank(params, state, place);
        const float = kit.scene.getObjectByName('if-M') as THREE.Group;
        const { camera } = place
          ? placeFrameMetrics(scene.bounds, front, HUD, { ...STAGE, fov: 50 })
          : openingView(scene, [0.3, 0.75, 1]);
        const cx = (view.xMin + view.xMax) / 2;
        const off = sources.map((s) =>
          Math.hypot(float.position.x - (s.x - cx) * k, float.position.z),
        );
        if (Math.min(...off) > 0.06) {
          const solids: THREE.Object3D[] = [];
          kit.scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh) || o instanceof Line2) return;
            if (o.name !== 'if-water' && o.parent !== float) solids.push(o);
          });
          expect(solids.length).toBeGreaterThan(5);
          // At four moments of a period: the bar, its rods and M go up and down.
          for (const turn of [0, 0.25, 0.5, 0.75]) {
            state[IF.t] = turn / input.f1;
            scene.tick?.(0);
            kit.scene.updateMatrixWorld(true);
            // The float from side to side and its mast up to the name.
            for (const [x, y] of [
              [-0.01, 0],
              [0, 0],
              [0.01, 0],
              [0, 0.025],
              [0, 0.045],
              [0, 0.065],
            ] as const) {
              const to = new THREE.Vector3(x, y, 0).add(float.position).sub(camera.position);
              const ray = new THREE.Raycaster(camera.position, to.clone().normalize());
              ray.far = to.length() - 0.005;
              const before = ray.intersectObjects(solids, false);
              const { mode, d1, d2 } = params as typeof p;
              expect(before.length, JSON.stringify({ place, mode, d1, d2, turn, x, y })).toBe(0);
            }
          }
          seen++;
        }
        kit.dispose();
      }
    }
    expect(seen).toBeGreaterThan(200);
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

/** The water on a laptop's stage as its shader sees it: every pixel, `sharp` of them per CSS pixel. */
function waterPixels(params: Record<string, number>, sharp: number) {
  const { kit, scene, input, view, sources, k } = tank(params, null, true);
  const { camera } = placeFrameMetrics(
    scene.bounds,
    front,
    NEWTON_VIEW_INSETS,
    NEWTON_STAGE_VIEWPORT,
  );
  kit.dispose();
  const w = Math.round(NEWTON_STAGE_VIEWPORT.width * sharp);
  const h = Math.round(NEWTON_STAGE_VIEWPORT.height * sharp);
  const cx = (view.xMin + view.xMax) / 2;
  const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  // Both waves' turns r/λ and the order of the lines at the middle of every pixel.
  const turns: ({ r: [number, number]; order: number; x: number; y: number } | null)[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      ray.setFromCamera(new THREE.Vector2((2 * i + 1) / w - 1, 1 - (2 * j + 1) / h), camera);
      const on = ray.ray.intersectPlane(level, hit);
      const [x, y] = [cx + hit.x / k, -hit.z / k];
      if (!on || Math.abs(hit.x) > TANK / 2 || y < view.yMin || y > view.yMax) turns.push(null);
      else {
        const r = sources.map((s) => (Math.hypot(x - s.x, y - s.y) * s.k) / (2 * Math.PI));
        const [r1 = 0, r2 = 0] = r;
        turns.push({ r: [r1, r2], order: r2 - r1, x, y });
      }
    }
  type Pixel = NonNullable<(typeof turns)[number]>;
  const at = (i: number, j: number) => turns[j * w + i] ?? null;
  /** The shader's fwidth: how far `of` moves on from this pixel to the next two. */
  const fwidth = (i: number, j: number, of: (p: Pixel) => number) => {
    const [p, right, down] = [at(i, j), at(i + 1, j), at(i, j + 1)];
    if (!p || !right || !down) return null;
    return Math.abs(of(right) - of(p)) + Math.abs(of(down) - of(p));
  };
  const fade = (wide: number | null, [from, to]: readonly [number, number]) =>
    wide === null ? null : 1 - THREE.MathUtils.smoothstep(wide, from, to);
  return {
    w,
    h,
    at,
    /** λ as a share of the view, fewer pixels counted: what the page goes by. */
    size: (sharp * Math.min(input.lambda1, input.lambda2)) / (view.xMax - view.xMin),
    waveShare: (i: number, j: number, s: 0 | 1) =>
      fade(
        fwidth(i, j, (p) => 2 * Math.PI * p.r[s]),
        FADE.wave,
      ),
    lineShare: (i: number, j: number) =>
      fade(
        fwidth(i, j, (p) => p.order),
        FADE.line,
      ),
  };
}

const SHARP = [1, COARSE_PIXELS];

describe('the ripple tank: no more than its pixels can show', () => {
  it('draws no false rings: between two crests in a row of pixels the model has no other', () => {
    for (const params of [
      { ...p, f: 50 },
      { ...p, f: 60 },
      { ...p, f: 85 },
      { ...p, d: 0.5, d1: 0.45, d2: 0.6, f: 14 },
      { ...p, mode: 1, f2: 85 },
    ])
      for (const sharp of SHARP) {
        const water = waterPixels(params, sharp);
        let [crests, skipped] = [0, 0];
        for (const s of [0, 1] as const)
          for (let i = 0; i < water.w; i += 5) {
            let [before, last, rising] = [0, null as number | null, false];
            for (let j = 0; j < water.h; j++) {
              const share = water.waveShare(i, j, s);
              const turn = water.at(i, j)?.r[s] ?? 0;
              if (share === null || share < 0.1) {
                [before, last, rising] = [0, null, false];
                continue;
              }
              const u = share * Math.cos(2 * Math.PI * turn);
              // The pixel before was a crest.
              if (rising && u < before) {
                const top = water.at(i, j - 1)?.r[s] ?? 0;
                if (last !== null && Math.abs(top - last) > 1.5) skipped++;
                last = top;
                crests++;
              }
              rising = u > before;
              before = u;
            }
          }
        expect(crests, JSON.stringify([params, sharp])).toBeGreaterThan(0);
        expect(skipped, JSON.stringify([params, sharp])).toBe(0);
      }
  });

  it('leaves the waves out only where it must, and the page says so', () => {
    for (const sharp of SHARP)
      for (const f of [10, 15, 20, 24, 27, 30, 40, 60]) {
        const water = waterPixels({ ...p, f }, sharp);
        let [sum, count] = [0, 0];
        for (let j = 0; j < water.h; j++)
          for (let i = 0; i < water.w; i++) {
            const share = water.waveShare(i, j, 0);
            if (share === null) continue;
            sum += share;
            count++;
          }
        const drawn = sum / count;
        const at = JSON.stringify([f, sharp, water.size]);
        if (f === 10) expect(drawn, at).toBeGreaterThan(0.999);
        if (water.size >= FAINT_SIZE) expect(drawn, at).toBeGreaterThan(0.9);
      }
  });

  it('shows the lines between the sources, or the page says that they are too close', () => {
    for (const sharp of SHARP)
      for (const f of [10, 13, 15, 16.7, 18, 20, 30]) {
        const water = waterPixels({ ...p, f }, sharp);
        if (water.size < CROWDED_SIZE) continue;
        let seen = 0;
        for (let j = 0; j < water.h; j++)
          for (let i = 0; i < water.w; i++) {
            const here = water.at(i, j);
            const below = water.at(i, j + 1);
            if (!here || !below || here.y < 0 || below.y >= 0 || Math.abs(here.x) > 0.04) continue;
            seen++;
            expect(water.lineShare(i, j), JSON.stringify([f, sharp, here.x])).toBeGreaterThan(0.5);
          }
        expect(seen).toBeGreaterThan(20);
      }
  });

  it('the shaders of the water and of the screen both leave out what these limits say', () => {
    const { sources, k, kit } = tank(p, null);
    const u = waveUniforms(sources, (s) => [s.x * k, s.y * k], k, 1);
    for (const material of [waterMaterial('#123456', u), screenMaterial('#ffffff', u, 1.9)]) {
      const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <begin_vertex>\n}',
        fragmentShader:
          'void main() {\n#include <color_fragment>\n#include <normal_fragment_maps>\n}',
      };
      material.onBeforeCompile(shader as never, null as never);
      const glsl = shader.fragmentShader;
      const limits = FADE.wave.map((v) => `vec2(${v.toFixed(3)})`).join(', ');
      expect(glsl).toContain(`1.0 - smoothstep(${limits}, fwidth(uQ * vec2(r1, r2)))`);
      expect(glsl).toContain(`smoothstep(${FADE.line.map((v) => v.toFixed(3)).join(', ')}, wide)`);
      // Every wave that is drawn carries its share.
      const waves = glsl.match(/(?:cos|sin)\(/g);
      expect(waves).toHaveLength(material.roughness < 0.5 ? 4 : 6);
      expect(glsl.match(/share\.[xy] \*(?: uQ\.[xy] \*)? (?:cos|sin)\(/g)).toHaveLength(
        waves?.length ?? NaN,
      );
      material.dispose();
    }
    kit.dispose();
  });
});
