import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { testKit } from '@/biology/view3d/testing';
import { MODE, bankInput } from '../capacitor/model';
import { buildCapacitorScene } from '../capacitor/scene3d';
import { capacitor } from '../capacitor/scenes';
import { SIDE } from '../circular/circular3d';
import { circular } from '../circular/model';
import { buildCircularScene } from '../circular/scene3d';
import { CONTROLS, HUD, STAGE, openingView, overlap } from '../gas/openingView';
import { interferenceView } from '../interference/draw';
import { interferenceInput, sourcesOf } from '../interference/engine';
import { buildInterferenceScene } from '../interference/scene3d';
import { interference } from '../interference/scenes';
import { PE, pendulumInput } from '../pendulum/engine';
import { buildPendulumScene } from '../pendulum/scene3d';
import { potential3d } from '../potential/potential3d';
import { POTENTIAL_VIEW, buildPotentialScene } from '../potential/scene3d';
import { electricPotential } from '../potential/scenes';

/** The box on the stage (px) of every solid the scene draws; dots and lines (instances) left out. */
function drawnBox(scene: Bio3DScene, px: ReturnType<typeof openingView>['px']) {
  const box = new THREE.Box2();
  const p = new THREE.Vector3();
  scene.kit.scene.updateMatrixWorld(true);
  scene.kit.scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    if (geometry instanceof THREE.InstancedBufferGeometry) return;
    const { position } = geometry.attributes;
    for (let i = 0; position && i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      const { x, y } = px(p.x, p.y, p.z);
      box.expandByPoint(new THREE.Vector2(x, y));
    }
  });
  return box;
}

const bank = (mode: number) => bankInput({ ...capacitor.defaults, mode });
const bankScene = (mode: number) => (kit: SceneKit) =>
  buildCapacitorScene(kit, {
    bank: bank(mode),
    names: ['C₁ = 2 µF', 'C₂ = 3 µF', 'C₃ = 4 µF'],
    source: () => 'U = 36 V',
    read: () => null,
  });
const swing =
  (theta0: number, th: number, omega0 = 0) =>
  (kit: SceneKit) => {
    const q = pendulumInput({ L: 1, theta0, omega0, m: 0.5, g: 9.8 });
    const s = new Float64Array(6);
    s[PE.th] = s[PE.thS] = th;
    s[PE.T] = q.m * q.g * Math.cos(th);
    return buildPendulumScene(kit, {
      q,
      place: null,
      showSmall: true,
      texts: { v: 'v', P: 'P', T: 'T' },
      read: () => s,
    });
  };
const orbit = (phi: number) => (kit: SceneKit) =>
  buildCircularScene(kit, {
    c: circular({ r: 1, v: 2 }),
    place: null,
    texts: { v: 'v', a: 'a_ht, F_ht', omega: 'ω = 2 rad/s' },
    read: () =>
      Float64Array.of(
        phi,
        Math.cos(phi),
        Math.sin(phi),
        -2 * Math.sin(phi),
        2 * Math.cos(phi),
        -4 * Math.cos(phi),
        -4 * Math.sin(phi),
      ),
  });
const waves = (kit: SceneKit) => {
  const q = interferenceInput(interference.defaults);
  return buildInterferenceScene(kit, {
    sources: sourcesOf(q),
    view: interferenceView(interference.defaults),
    lambdaMin: Math.min(q.lambda1, q.lambda2),
    m: q.m,
    texts: { S1: 'S₁', S2: 'S₂', M: 'M' },
    read: () => null,
  });
};
const plates = (kit: SceneKit) =>
  buildPotentialScene(kit, {
    model: potential3d(electricPotential.defaults),
    texts: {
      plus: 'Bản (+): V = 36 V',
      minus: 'Bản (−): V = 0',
      E: 'E = 900 V/m',
      planes: { M: 'V_M = 18 V', N: 'V_N = 0 V' },
      F: 'F',
    },
    read: () => null,
  });

/** The least height of the drawing (px), of 260 px between the chips and the caption. */
const CASES: [string, (kit: SceneKit) => Bio3DScene, Vec3, number, typeof HUD?][] = [
  ...[0, 1, 2, 3, 4, 5].map((k): (typeof CASES)[number] => [
    `orbit at ${String(k)} rad`,
    orbit(k),
    [SIDE[0], 0.6, SIDE[1]],
    230,
  ]),
  ['one capacitor', bankScene(MODE.single), [0.9, 0.7, 1], 210],
  ['capacitors in series', bankScene(MODE.series), [0.6, 0.55, 1], 190],
  ['capacitors side by side', bankScene(MODE.parallel), [0.9, 0.7, 1], 220],
  ['pendulum at its lowest point', swing(Math.PI / 3, 0), [0.18, 0, 1], 250],
  ['pendulum over the top', swing(0, Math.PI, 9), [0.18, 0, 1], 100],
  ['two sources', waves, [0.3, 0.75, 1], 210],
  // No row of chips: the upper plate stays below the title.
  ['two plates', plates, POTENTIAL_VIEW, 270, { ...HUD, top: 0 }],
];

describe('the 3D lessons without a place, as first seen at 1366×768', () => {
  it.each(CASES)('%s fills the free area, clear of the controls', (_, build, dir, least, hud) => {
    const { kit } = testKit('low');
    const scene = build(kit);
    const view = openingView(scene, dir, hud);
    const { min, max } = drawnBox(scene, view.px);
    const solid = { left: min.x, top: min.y, right: max.x, bottom: max.y };
    expect(solid.bottom - solid.top).toBeGreaterThan(least);
    for (const [name, box] of [['solids', solid] as const, ...view.names()]) {
      const seen = `${name} ${JSON.stringify(box)}`;
      expect(Math.min(box.left, box.top), seen).toBeGreaterThan(0);
      expect(box.right, seen).toBeLessThan(STAGE.width);
      expect(box.bottom, seen).toBeLessThan(STAGE.height);
      for (const control of CONTROLS) expect(overlap(box, control), seen).toBe(false);
    }
    kit.dispose();
  });
});
