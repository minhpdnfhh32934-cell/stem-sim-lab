import type * as THREE from 'three';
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

const g = 9.8;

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
});
