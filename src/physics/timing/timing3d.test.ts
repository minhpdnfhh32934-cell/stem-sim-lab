import type * as THREE from 'three';
import * as Three from 'three';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { ProjectileEngine } from '../projectile/engine';
import {
  PLACE_BUDGET,
  placeFrameMetrics,
  placeLabelAreaShare,
  testPlace,
} from '../view3d/placeTesting';
import { RULER, STAND, fallTime, timerReading } from './model';
import { buildGateScene, buildRulerScene } from './scene3d';
import type { RulerPeopleAssets, RulerPersonAsset } from './people';

const g = 9.8;

interface SourceGltf {
  accessors: { count: number }[];
  materials: { name: string }[];
  meshes: { primitives: { material: number; indices: number }[] }[];
}

/** The two shipped source GLBs are the oracle for generated body triangle counts. */
function sourceMaterialTriangles(name: string): Map<string, number> {
  const path = join(process.cwd(), 'game', 'public', 'max', 'people', name, 'body.glb');
  const raw = readFileSync(path);
  const jsonLength = raw.readUInt32LE(12);
  const doc = JSON.parse(raw.toString('utf8', 20, 20 + jsonLength)) as SourceGltf;
  const counts = new Map<string, number>();
  for (const primitive of doc.meshes[0]?.primitives ?? []) {
    const material = doc.materials[primitive.material]?.name;
    const index = doc.accessors[primitive.indices];
    if (!material || !index) throw new Error(`Incomplete source mesh in ${name}.`);
    counts.set(material, (counts.get(material) ?? 0) + index.count / 3);
  }
  return counts;
}

function sourceModel(name: string, contactPoint: [number, number, number]): RulerPersonAsset {
  const model = new Three.Group();
  for (const triangles of sourceMaterialTriangles(name).values()) {
    const geometry = new Three.BufferGeometry();
    geometry.setIndex(new Three.BufferAttribute(new Uint16Array(triangles * 3), 1));
    geometry.setAttribute('position', new Three.Float32BufferAttribute([0, 0, 0], 3));
    model.add(new Three.Mesh(geometry, new Three.MeshStandardMaterial()));
  }
  return { model, contactPoint };
}

/** The lesson's own engine after `t` seconds of a fall from `h0`. */
function at(h0: number, t: number) {
  const engine = new ProjectileEngine();
  engine.reset({ v0: 0, angle: 0, h0, g });
  while (engine.time() < t - 1e-9 && !engine.finished()) engine.step();
  const out = new Float64Array(engine.stateSize);
  engine.readState(out);
  return out;
}

describe('measuring g with a light gate in 3D', () => {
  const s = 0.4;
  const gate = (read: () => Float64Array | null, inPlace = true) => {
    const made = testKit();
    const scene = buildGateScene(made.kit, {
      place: inPlace ? testPlace('workshop') : null,
      g,
      s,
      read,
      reading: (t) => timerReading(t, s, g, 0.001).toFixed(3),
      texts: { magnet: 'magnet', gate: 'gate', timer: 'timer' },
    });
    return { ...made, scene };
  };

  it('frames the gate and timer at 1366×768 with compact labels and readouts', () => {
    const { kit, track, start, scene } = gate(() => null);
    const frame = placeFrameMetrics(scene.bounds, [0.2, 0, 1]);
    const labelArea = placeLabelAreaShare(
      scene,
      [0.2, 0, 1],
      ['s = … m', 't′ = … s', 'g′ = … m/s²'],
    );
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    const body = kit.scene.getObjectByName('gate-body') as THREE.Mesh;
    const material = body.material as THREE.MeshStandardMaterial;
    expect(material.metalness).toBe(0.9);
    expect(material.roughness).toBe(0.24);
    expect(body.castShadow).toBe(true);
    expect(body.receiveShadow).toBe(true);
    expectAllFreed(kit, track, start);
  });

  it('the body falls from the magnet, breaks the beam s below, and the timer stops there', () => {
    let st: Float64Array | null = null;
    const { kit, track, start, scene } = gate(() => st);
    expect(scene.state()).toMatchObject({ y: STAND.release, broken: false, reading: '0.000' });
    expect(scene.state().gate).toBeCloseTo(STAND.release - s, 12);
    const body = kit.scene.getObjectByName('gate-body');
    const beam = kit.scene.getObjectByName('gate-beam');
    expect(beam?.visible).toBe(true);
    st = at(STAND.release, fallTime(s, g) + 0.005);
    scene.tick?.(1 / 60);
    expect(scene.state().broken).toBe(true);
    expect(beam?.visible).toBe(false);
    expect(body?.position.y).toBeCloseTo(scene.state().y + STAND.bodyLength / 2, 12);
    expect(scene.state().reading).toBe(fallTime(s, g).toFixed(3));
    st = at(STAND.release, 5);
    scene.tick?.(1 / 60);
    // In the box: the reading stays, the velocity arrow is gone.
    expect(scene.state().reading).toBe(fallTime(s, g).toFixed(3));
    expect(kit.scene.getObjectByName('gate-v')?.visible).toBe(false);
    expectAllFreed(kit, track, start);
  });

  it('stays within the budget of a place, and works without one', () => {
    const { kit, track, start } = gate(() => null);
    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
    const bare = gate(() => null, false);
    expect(bare.kit.scene.getObjectByName('place-ground')).toBeUndefined();
    expectAllFreed(bare.kit, bare.track, bare.start);
  });
});

describe('the falling ruler in 3D', () => {
  it('frames the ruler and hands at 1366×768 with time marks and compact readouts', () => {
    const { kit, track, start } = testKit();
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g,
      d: 0.2,
      times: [10, 20, 30, 40, 50].map((cm) => ({ cm, text: `${String(cm)} cm` })),
      read: () => null,
      peopleLoader: null,
    });
    const frame = placeFrameMetrics(scene.bounds, [0.2, 0, 1]);
    const labelArea = placeLabelAreaShare(scene, [0.2, 0, 1], ['d = … cm', 't = … s']);
    expect(frame.fits).toBe(true);
    expect(frame.subjectHeightShare).toBeGreaterThanOrEqual(1 / 3);
    expect(labelArea).toBeLessThanOrEqual(0.15);
    for (const name of ['hand-left', 'hand-right']) {
      const hand = kit.scene.getObjectByName(name) as THREE.Mesh;
      const material = hand.material as THREE.MeshStandardMaterial;
      expect(material.transparent).toBe(false);
      expect(material.opacity).toBe(1);
      expect(hand.geometry.getAttribute('color')).toBeUndefined();
      expect(hand.castShadow).toBe(true);
      expect(hand.receiveShadow).toBe(true);
    }
    expectAllFreed(kit, track, start);
  });

  it('falls d, is caught at the mark, and the hands let go and take hold in turn', () => {
    const d = 0.2;
    let st: Float64Array | null = null;
    const { kit, track, start } = testKit();
    const scene = buildRulerScene(kit, {
      place: testPlace('workshop'),
      g,
      d,
      times: [{ cm: 10, text: '0.14 s' }],
      read: () => st,
      peopleLoader: null,
    });
    const ruler = kit.scene.getObjectByName('ruler');
    const upper = kit.scene.getObjectByName('hand-left') as THREE.Mesh;
    const lower = kit.scene.getObjectByName('hand-right') as THREE.Mesh;
    const hung = ruler?.position.y ?? NaN;
    const held = upper.geometry;
    expect(lower.geometry).not.toBe(held);

    st = at(d, 0.1);
    scene.tick?.(1 / 60);
    expect(scene.state()).toMatchObject({ caught: false });
    expect(scene.state().fallen).toBeCloseTo(0.5 * g * 0.1 ** 2, 6);
    expect(ruler?.position.y).toBeCloseTo(hung - scene.state().fallen, 12);
    expect(upper.geometry).not.toBe(held);
    expect(lower.geometry).not.toBe(held);

    st = at(d, 1);
    scene.tick?.(1 / 60);
    expect(scene.state().caught).toBe(true);
    expect(scene.state().fallen).toBeCloseTo(d, 12);
    expect(lower.geometry).toBe(held);
    // The caught mark is now at the height where the hand waited.
    expect((ruler?.position.y ?? 0) - RULER.length / 2 + d).toBeCloseTo(
      hung - RULER.length / 2,
      12,
    );

    const stats = drawStats(kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });

  it('loads both figures by their contact points and stays within the per-tier place budget', async () => {
    const female = sourceMaterialTriangles('rocketbox-female-adult-08');
    const male = sourceMaterialTriangles('rocketbox-male-adult-04');
    const sourceTriangles = (counts: Map<string, number>) =>
      [...counts.values()].reduce((sum, count) => sum + count, 0);
    expect(sourceTriangles(female) + sourceTriangles(male)).toBe(16_960);

    for (const tier of ['medium', 'high'] as const) {
      const { kit, track, start } = testKit(tier);
      const dropper = sourceModel('rocketbox-male-adult-04', [0.2, 1.7, -0.04]);
      const catcher = sourceModel('rocketbox-female-adult-08', [-0.25, 0.8, 0.06]);
      let reported = false;
      const scene = buildRulerScene(kit, {
        place: testPlace('workshop'),
        g,
        d: 0.2,
        times: [],
        read: () => null,
        peopleLoader: () => Promise.resolve<RulerPeopleAssets>({ dropper, catcher }),
        onPeopleDrawn: (drawn) => {
          reported = drawn;
        },
      });
      await expect(scene.peopleReady).resolves.toBe(true);
      expect(reported).toBe(true);
      expect(scene.state().people).toBe(true);
      expect(scene.frames?.people?.bounds.points).toHaveLength(16);
      expect(kit.scene.getObjectByName('hand-left')?.visible).toBe(false);
      expect(kit.scene.getObjectByName('hand-right')?.visible).toBe(false);

      const upper = kit.scene.getObjectByName('ruler-person-dropper') as Three.Group;
      const lower = kit.scene.getObjectByName('ruler-person-catcher') as Three.Group;
      expect(upper.position.toArray()).toEqual([
        -dropper.contactPoint[0],
        1.2 + RULER.length - dropper.contactPoint[1],
        -dropper.contactPoint[2],
      ]);
      expect(lower.position.toArray()).toEqual([
        -catcher.contactPoint[0],
        1.2 - catcher.contactPoint[1],
        -catcher.contactPoint[2],
      ]);
      const stats = drawStats(kit.scene);
      expect(stats).toEqual({ calls: 13, triangles: 17_130, lines: 0 });
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });

  it('keeps the hand fallback on Low tier or when either person fails to load', async () => {
    const low = testKit('low');
    let lowLoads = 0;
    const lowScene = buildRulerScene(low.kit, {
      place: testPlace('workshop'),
      g,
      d: 0.2,
      times: [],
      read: () => null,
      peopleLoader: () => {
        lowLoads++;
        return Promise.reject(new Error('Low tier should not load people.'));
      },
    });
    await expect(lowScene.peopleReady).resolves.toBe(false);
    expect(lowLoads).toBe(0);
    const lowStats = drawStats(low.kit.scene);
    expect(lowStats).toEqual({ calls: 9, triangles: 2_342, lines: 0 });
    expect(lowStats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(lowStats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expect(low.kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(low.kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expectAllFreed(low.kit, low.track, low.start);

    const medium = testKit('medium');
    const failed = buildRulerScene(medium.kit, {
      place: null,
      g,
      d: 0.2,
      times: [],
      read: () => null,
      peopleLoader: () => Promise.reject(new Error('One or both people could not load.')),
    });
    await expect(failed.peopleReady).resolves.toBe(false);
    expect(medium.kit.scene.getObjectByName('hand-left')?.visible).toBe(true);
    expect(medium.kit.scene.getObjectByName('hand-right')?.visible).toBe(true);
    expect(failed.state().people).toBe(false);
    expectAllFreed(medium.kit, medium.track, medium.start);
  });
});
