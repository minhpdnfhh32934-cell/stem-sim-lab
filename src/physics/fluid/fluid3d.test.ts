import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelAreaShare,
  testPlace,
} from '../view3d/placeTesting';
import type { Params } from '../types';
import { FluidFallEngine } from './engine';
import { fallInput, motionAt, vacuumAt } from './model';
import { buildFluidScene, fluidLayout } from './scene3d';
import { fluidFall } from './scenes';

const pingPong = { ...fluidFall.defaults, g: 9.8, m: 0.0027, r: 0.02, cd: 0.47, H: 8 };
const texts = { fluid: 'air', vacuum: 'vacuum', weight: 'P' };

function at(p: Params, t: number) {
  const engine = new FluidFallEngine();
  engine.reset(p);
  engine.writeState(new Float64Array(0), t);
  const out = new Float64Array(engine.stateSize);
  engine.readState(out);
  return { out, t: engine.time() };
}

function build(p: Params, read: () => Float64Array | null, inPlace = true) {
  const made = testKit();
  const scene = buildFluidScene(made.kit, {
    q: fallInput(p),
    place: inPlace ? testPlace('field') : null,
    band: 2,
    marks: [2, 4, 6].map((y) => ({ y, text: String(y) })),
    texts,
    read,
  });
  return { ...made, scene, find: (name: string) => made.kit.scene.getObjectByName(name) };
}

describe('air and vacuum in 3D', () => {
  it('uses the drawn glass columns as the caption tube count', () => {
    for (const [p, expected] of [
      [pingPong, ['fluid-vacuum-tube']],
      [{ ...pingPong, fluid: 1, m: 0.1 }, ['fluid-liquid-tube', 'fluid-vacuum-tube']],
    ] as const) {
      const { kit, track, start } = build(p, () => null);
      const names: string[] = [];
      kit.scene.traverse((object) => {
        if (object.name.endsWith('-tube')) names.push(object.name);
      });
      const layout = fluidLayout(fallInput(p));
      expect(layout.tubes).toHaveLength(names.length);
      expect(names.sort()).toEqual([...expected].sort());
      expectAllFreed(kit, track, start);
    }
  });

  it('frames the tubes and bodies at 1366×768 with labels and chips under 15%', () => {
    const { kit, track, start, scene, find } = build(pingPong, () => null);
    const frame = placeFrameMetrics(scene.bounds, [0.3, 0, 1]);
    const labelArea = placeLabelAreaShare(
      scene,
      [0.3, 0, 1],
      ['H = … m', 't = … s', 'v = … m/s', 'vₜ = … m/s'],
    );
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    // Both balls are seen in the photo, clear of their names.
    const ball = find('fluid-ball') as THREE.Mesh;
    const other = find('fluid-vacuum-ball') as THREE.Mesh;
    expect(ball.scale.x).toBeGreaterThanOrEqual(0.04 * 8);
    for (const [body, word] of [
      [ball, 'air'],
      [other, 'vacuum'],
    ] as const) {
      const name = kit.scene.children.find(
        (part) => part instanceof CSS2DObject && part.element.textContent === word,
      );
      // The vacuum's name stands over its tube; the air's goes beside its ball.
      if (word === 'vacuum')
        expect((name?.position.y ?? 0) - body.position.y - body.scale.y).toBeGreaterThan(0.09 * 8);
      else {
        expect(name?.position.y).toBe(body.position.y);
        expect(name?.position.x).toBeLessThan(body.position.x - body.scale.x);
      }
    }
    expect(find('fluid-ball')?.castShadow).toBe(true);
    expect(find('fluid-ball')?.receiveShadow).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('both spheres are where the model puts them, their lowest points at the same height at first', () => {
    let st: Float64Array | null = null;
    const { kit, track, start, scene, find } = build(pingPong, () => st);
    const R = fluidLayout(fallInput(pingPong)).radius;
    expect(scene.state()).toEqual({ y: 8, yVacuum: 8 });
    const shadows = kit.scene.getObjectByName('place-contact-shadows') as
      THREE.InstancedMesh | undefined;
    // The ball in the open air; the vacuum tube stands on a plate that hides the floor.
    expect(shadows?.count).toBe(1);
    const opacity = shadows?.geometry.getAttribute('instanceOpacity') as
      THREE.InstancedBufferAttribute | undefined;
    expect(opacity?.getX(0)).toBe(0);
    const now = at(pingPong, 1);
    st = now.out;
    scene.tick?.(1 / 60);
    const q = fallInput(pingPong);
    expect(find('fluid-ball')?.position.y).toBeCloseTo(8 - motionAt(q, now.t).s + R, 9);
    const air = kit.scene.children.find(
      (part) => part instanceof CSS2DObject && part.element.textContent === 'air',
    );
    expect(air?.position.y).toBe(find('fluid-ball')?.position.y);
    expect(find('fluid-vacuum-ball')?.position.y).toBeCloseTo(8 - vacuumAt(q, now.t).s + R, 9);
    // Without air it is lower at every moment.
    expect(scene.state().yVacuum).toBeLessThan(scene.state().y);
    expect(opacity?.getX(0)).toBeGreaterThan(0);
    expectAllFreed(kit, track, start);
  });

  it('draws the weight and the drag, not an upthrust too small to see', () => {
    const { kit, track, start, scene, find } = build(pingPong, () => at(pingPong, 1).out);
    expect(find('fluid-weight')?.visible).toBe(true);
    expect(find('fluid-drag')?.visible).toBe(true);
    expect(find('fluid-upthrust')?.visible).toBe(false);
    // On the ground the weight's arrow ends below it, still in the picture.
    expect(Math.min(...(scene.bounds.points ?? []).map(([, y]) => y))).toBeLessThan(-1);
    expectAllFreed(kit, track, start);
  });

  it('rising in water: a column of liquid, no sphere in a vacuum, the sphere starts at the bottom', () => {
    const p = { ...pingPong, fluid: 1 };
    let st: Float64Array | null = null;
    const { kit, track, start, scene, find } = build(p, () => st);
    expect(scene.state()).toEqual({ y: 0, yVacuum: null });
    expect(find('fluid-liquid')).toBeDefined();
    expect(find('fluid-vacuum-ball')).toBeUndefined();
    st = at(p, 1).out;
    scene.tick?.(1 / 60);
    expect(scene.state().y).toBeCloseTo(motionAt(fallInput(p), 1).s, 9);
    const upthrust = find('fluid-upthrust');
    expect(upthrust?.visible).toBe(true);
    // At the top its arrow is still in the picture: it ends above the column.
    const tip = new THREE.Box3().setFromObject(upthrust as THREE.Object3D).max.y;
    const highest = Math.max(...(scene.bounds.points ?? []).map(([, y]) => y));
    expect(highest).toBeGreaterThan(tip + p.H - scene.state().y);
    expectAllFreed(kit, track, start);
  });

  it('stays within the budget of a place, and works without one', () => {
    for (const p of [pingPong, { ...pingPong, fluid: 1 }, { ...pingPong, H: 200 }]) {
      const { kit, track, start } = build(p, () => at(p, 0.5).out);
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
    const { kit, track, start, find } = build(pingPong, () => null, false);
    expect(find('place-ground')).toBeUndefined();
    expectAllFreed(kit, track, start);
  });
});
