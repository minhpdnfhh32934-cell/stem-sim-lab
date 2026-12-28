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
import { verticalScale } from './draw';
import { MODE, SW, StandingWaveEngine, standingInput, waveOf } from './engine';
import { nodes, standing } from './model';
import { buildStandingScene } from './scene3d';
import {
  drawnLength,
  riseScale,
  sceneScale,
  weightScale,
  weightSize,
  weightsOf,
} from './standing3d';

const texts = { N: 'N', B: 'B', P: 'P', f: '25 Hz', F: 'F = 2 N' };
const front: [number, number, number] = [0.12, 0, 1];

/** The middle of ring `i` of the string (its seam vertex is there twice). */
function ring(scene: THREE.Scene, i: number): [number, number] {
  const at = (scene.getObjectByName('sw-string') as THREE.Mesh).geometry.getAttribute('position');
  let [x, y] = [0, 0];
  for (let j = 0; j < 8; j++) {
    x += at.getX(9 * i + j) / 8;
    y += at.getY(9 * i + j) / 8;
  }
  return [x, y];
}

describe('standing wave on the bench: the binding', () => {
  it('a string that fits the bench has its real length, the height of the 2D picture', () => {
    const q = standingInput({});
    expect(sceneScale(q)).toBe(1);
    expect(riseScale(q)).toBe(verticalScale(q));
    for (const L of [0.1, 0.6, 1.2, 2, 5]) {
      const long = standingInput({ L });
      expect(sceneScale(long) * L).toBeCloseTo(drawnLength(long), 12);
    }
  });

  it('the weights add up to the tension, whatever it is', () => {
    for (const F of [0.1, 0.35, 1, 2, 3.7, 5, 12.34, 99, 123.4, 500, 1000, 1600, 1e5]) {
      const weights = weightsOf(F);
      expect(weights.length).toBeGreaterThanOrEqual(4);
      expect(weights.length).toBeLessThanOrEqual(5);
      expect(weights.every((w) => w > 0)).toBe(true);
      expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(F, 5);
      // Their iron is in proportion to their weight.
      for (const w of weights)
        for (const scale of [1, weightScale(F)]) {
          const { radius, height } = weightSize(w, scale);
          expect((Math.PI * radius ** 2 * height) / w).toBeCloseTo(scale ** 3 / 77e3, 12);
          expect(radius).toBeLessThanOrEqual(0.07);
        }
    }
    expect(weightsOf(5)).toEqual([2, 1, 1, 1]);
    expect(weightsOf(2)).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
});

describe('standing wave on the bench: the scene', () => {
  it('string at the model’s y = 2A sin kx sin ωt (×S) at the engine’s instant; P is the engine’s y', () => {
    const { kit, track, start } = testKit();
    const q = standingInput({});
    const w = waveOf(q);
    if (!w) throw new Error('no wave');
    const engine = new StandingWaveEngine();
    engine.reset({});
    const state = new Float64Array(engine.stateSize);
    const scene = buildStandingScene(kit, { q, texts, read: () => state });
    for (let i = 0; i < 37; i++) engine.step();
    engine.readState(state);
    scene.tick?.(1 / 60);
    const t = (state[SW.phi] ?? 0) / w.omega;
    expect(scene.state().t).toBeCloseTo(t, 15);
    const S = riseScale(q);
    const { rings } = scene.state();
    const [, axis] = ring(kit.scene, 0);
    for (const i of [0, 40, 81, 120, 200, rings - 1]) {
      const [x, y] = ring(kit.scene, i);
      const at = (i * q.L) / (rings - 1);
      // The buffers are 32-bit floats.
      expect(x + q.L / 2).toBeCloseTo(at, 6);
      expect(y - axis).toBeCloseTo(S * standing(w, at, t), 6);
    }
    expect(scene.state().yP).toBeCloseTo((state[SW.y] ?? 0) * S, 15);
    expect(Math.abs(scene.state().yP)).toBeGreaterThan(0);
    expect((kit.scene.getObjectByName('sw-p') as THREE.Mesh).position.y - axis).toBeCloseTo(
      scene.state().yP,
      6,
    );
    // The band of the fast string: as high as the antinodes, nothing at the nodes.
    const band = (kit.scene.getObjectByName('sw-loops') as THREE.Mesh).geometry;
    const at = band.getAttribute('position');
    let top = 0;
    for (let i = 0; i < at.count; i++) {
      const high = Math.abs(at.getY(i) - axis);
      top = Math.max(top, high);
      const x = at.getX(i) + q.L / 2;
      expect(high).toBeLessThanOrEqual(2 * q.A * S * Math.abs(Math.sin(w.k * x)) + 1e-6);
    }
    expect(top).toBeCloseTo(2 * q.A * S, 6);
    // Both ends of the string are nodes: one at the generator, one on the pulley.
    const marks = kit.scene.getObjectByName('sw-nodes') as THREE.InstancedMesh;
    expect(marks.count).toBe(nodes(q.L, 3).length);
    const pulley = kit.scene.getObjectByName('sw-pulley') as THREE.Mesh;
    expect(pulley.position.x).toBeCloseTo(q.L / 2, 12);
    expectAllFreed(kit, track, start);
  });

  it('no whole number of half wavelengths: a still string (the page says why); frees all', () => {
    const { kit, track, start } = testKit();
    const q = standingInput({ mode: MODE.harmonic, f: 26.3 });
    expect(waveOf(q)).toBeNull();
    buildStandingScene(kit, { q, texts, read: () => null });
    expect(kit.scene.getObjectByName('sw-loops')).toBeUndefined();
    expect(ring(kit.scene, 100)[1]).toBeCloseTo(ring(kit.scene, 0)[1], 9);
    expectAllFreed(kit, track, start);
  });

  it('a typed problem or a file may hold any number: a string at rest, never a frozen page', () => {
    for (const params of [
      { L: 0 },
      { L: -1 },
      { n: 1e6 },
      { vFrom: 1, tension: 0 },
      { vFrom: 1, tension: -2 },
      { f: 0, mode: MODE.harmonic },
    ]) {
      const at = JSON.stringify(params);
      const { kit, track, start } = testKit();
      const q = standingInput(params);
      const scene = buildStandingScene(kit, { q, texts, read: () => null });
      expect(kit.scene.getObjectByName('sw-loops'), at).toBeUndefined();
      const { rings } = scene.state();
      expect(rings, at).toBeLessThan(400);
      const [first, last] = [ring(kit.scene, 0), ring(kit.scene, rings - 1)];
      expect(last[0] - first[0], at).toBeCloseTo(drawnLength(q), 6);
      expect(last[1], at).toBeCloseTo(first[1], 9);
      kit.scene.traverse((o) => {
        o.updateMatrix();
        expect(o.matrix.elements.every(Number.isFinite), at).toBe(true);
      });
      expect(Number.isFinite(scene.bounds.radius), at).toBe(true);
      expectAllFreed(kit, track, start);
    }
  });

  it('draws the whole range of values in view, off the bench and the floor, within the budget', () => {
    for (const L of [0.1, 1.2, 5])
      for (const n of [1, 3, 20])
        for (const A of [0.001, 0.005, 0.1])
          for (const tension of [0.1, 2, 500]) {
            const q = standingInput({ L, n, A, vFrom: 1, tension, xP: L / 3 });
            const at = JSON.stringify({ L, n, A, tension });
            const { kit, track, start } = testKit();
            const state = new Float64Array(4);
            state[SW.phi] = Math.PI / 2;
            const scene = buildStandingScene(kit, {
              q,
              place: testPlace('workshop'),
              texts,
              read: () => state,
            });
            for (const name of ['sw-string', 'sw-loops']) {
              const box = new THREE.Box3().setFromObject(
                kit.scene.getObjectByName(name) as THREE.Mesh,
              );
              expect([...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite), at).toBe(
                true,
              );
              expect(box.min.y, at).toBeGreaterThan(0.95);
            }
            const ys = scene.bounds.points?.map((p) => p[1]) ?? [];
            expect(Math.min(...ys), at).toBeGreaterThan(0.1);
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

  it('hangs the weights of a tension past the slider over the floor too, as near as the others', () => {
    // The slider stops at 500 N, but a typed problem keeps its own tension.
    for (const tension of [500, 700, 1000, 1600, 1e5]) {
      const { kit, track, start } = testKit();
      const scene = buildStandingScene(kit, {
        q: standingInput({ vFrom: 1, tension }),
        place: testPlace('workshop'),
        texts,
        read: () => null,
      });
      const weights = kit.scene.getObjectByName('sw-weights') as THREE.InstancedMesh;
      const box = new THREE.Box3().setFromObject(weights);
      expect(box.min.y, String(tension)).toBeGreaterThan(0.2);
      expect(box.max.x - box.min.x, String(tension)).toBeGreaterThan(0.1);
      const view = placeFrameMetrics(
        scene.bounds,
        front,
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      expect(view.cameraDistance, String(tension)).toBeLessThan(2);
      expectAllFreed(kit, track, start);
    }
  });

  it('opens with its names apart', () => {
    const { kit } = testKit();
    const scene = buildStandingScene(kit, { q: standingInput({}), texts, read: () => null });
    expect(placeLabelOverlaps(scene, front, NEWTON_STAGE_VIEWPORT, NEWTON_VIEW_INSETS)).toEqual([]);
    kit.dispose();
  });
});
