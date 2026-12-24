import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import type { Rect } from '@/ui/three/labels';
import { AXIS, DIAL, GAP } from './apparatus';
import { magnetic3d, onBench } from './magnetic3d';
import { force, forceDirection } from './model';
import { crosses, overlap } from '../gas/openingView';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { FORCE_SPAN, HALF, MAGNETIC_VIEW, buildMagneticScene } from './scene3d';

const dot = (a: readonly number[], b: readonly number[]) =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);

describe('magnetic force 3D binding', () => {
  it('draws the model’s F and the left-hand rule’s direction for every angle', () => {
    for (const reversed of [false, true])
      for (let alpha = 0; alpha <= 180; alpha += 15) {
        const s = { B: 5e-2, I: 3, L: 1, alpha, reversed };
        const m = magnetic3d(s);
        expect(m.F).toBe(force(s.B, s.I, s.L, alpha));
        expect(m.share * s.B * s.I * s.L).toBeCloseTo(m.F, 15);
        expect(m.dir).toBe(forceDirection(alpha, reversed));
        if (m.dir === 'none') {
          expect(m.force).toBeNull();
          continue;
        }
        const f = m.force;
        if (!f) throw new Error('no force arrow');
        // F⃗ ⊥ the wire and ⊥ B⃗, out of the page (+z, towards the viewer) or into it.
        expect(dot(f, m.current)).toBeCloseTo(0, 12);
        expect(dot(f, m.field)).toBeCloseTo(0, 12);
        expect(Math.sign(f[2])).toBe(m.dir === 'into' ? -1 : 1);
      }
  });

  it('question 1 p. 63: 0,13 N into the page; no force with no current', () => {
    const m = magnetic3d({ B: 5e-2, I: 3, L: 1, alpha: 60, reversed: false });
    expect(m.F).toBeCloseTo(0.075 * Math.sqrt(3), 12);
    expect(m.dir).toBe('into');
    expect(magnetic3d({ B: 5e-2, I: 0, L: 1, alpha: 60, reversed: false }).force).toBeNull();
  });
});

const CSS = readFileSync(resolve(__dirname, '../../app/theme/tokens.css'), 'utf8');
const themeToken = (name: string) =>
  new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(CSS)?.[1] ?? '#808080';

const TEXTS = {
  B: 'B',
  I: 'I',
  current: '3 A',
  F: (m: { F: number }) => `F = ${m.F.toFixed(3)} N`,
  alpha: (a: number) => `α = ${String(a)}°`,
};

/** The lesson's scene on the plain stage or in the workshop. */
function rig(
  o: {
    reversed?: boolean;
    B?: number;
    I?: number;
    place?: boolean;
    token?: (n: string) => string;
  } = {},
) {
  const { reversed = false, B = 5e-2, I = 3 } = o;
  const made = testKit('medium', undefined, o.token);
  const modelAt = (alpha: number) => magnetic3d({ B, I, L: 1, alpha, reversed });
  const scene = buildMagneticScene(made.kit, {
    alpha: 0,
    on: { field: B > 0, current: I > 0 },
    reversed,
    place: o.place ? testPlace('workshop') : null,
    modelAt,
    texts: TEXTS,
  });
  return { ...made, scene, modelAt };
}

/** Where the points and the names of a scene fall on the stage of a 1366 × 768 window (px). */
function onStage(scene: ReturnType<typeof rig>['scene']) {
  const { width, height } = NEWTON_STAGE_VIEWPORT;
  const { camera, fits, subjectHeightShare } = placeFrameMetrics(
    scene.bounds,
    MAGNETIC_VIEW,
    NEWTON_VIEW_INSETS,
    NEWTON_STAGE_VIEWPORT,
  );
  const px = (...p: [number, number, number]) => {
    const q = new THREE.Vector3(...p).project(camera);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  const names = () => {
    const out: [string, Rect][] = [];
    scene.kit.scene.traverseVisible((o) => {
      if (!(o instanceof CSS2DObject) || !o.element.textContent) return;
      const text = o.element.textContent;
      const at = px(...o.position.toArray());
      const [w, h] = [text.length * 7.3 + 18, 24];
      const [left, top] = [at.x - o.center.x * w, at.y - o.center.y * h];
      out.push([text, { left, top, right: left + w, bottom: top + h }]);
    });
    return out;
  };
  return { px, names, fits, subjectHeightShare };
}

describe('magnetic force 3D scene', () => {
  it('sizes the force arrow by sinα, labels it with the model’s value and frees all', () => {
    const { kit, track, start, scene, modelAt } = rig({ reversed: true });
    scene.setTime?.(90);
    expect(scene.state().forceLength).toBeCloseTo(FORCE_SPAN, 12);
    expect(scene.state().dir).toBe('outOf');
    // The supply reads the lesson's own current.
    expect(scene.state().display).toBe('3 A');
    expect((kit.scene.getObjectByName('mag-field') as THREE.InstancedMesh).count).toBe(9);
    const texts: string[] = [];
    kit.scene.traverse((o) => {
      const el = (o as { element?: HTMLElement }).element;
      if (el?.textContent) texts.push(el.textContent);
    });
    expect(texts).toEqual(expect.arrayContaining(['B', 'I', 'F = 0.150 N', 'α = 90°']));
    // Turned by the time bar: the same arrows, the model's force at each angle, none along B⃗.
    const wire = kit.scene.getObjectByName('mag-wire');
    const push = kit.scene.getObjectByName('mag-force');
    const arc = kit.scene.getObjectByName('mag-angle') as Line2;
    const next = () => {
      const probe = new THREE.BufferGeometry();
      probe.dispose();
      return probe.id;
    };
    const before = next();
    for (const alpha of [0, 30, 137.5, 180]) {
      scene.setTime?.(alpha);
      const m = modelAt(alpha);
      expect(scene.state().F).toBe(m.F);
      expect(push?.visible).toBe(m.force !== null);
      // Twice the force, twice the arrow: nothing is added to it.
      expect(scene.state().forceLength).toBeCloseTo(FORCE_SPAN * m.share, 12);
      kit.scene.updateMatrixWorld();
      const turned = (o: THREE.Object3D | undefined) =>
        new THREE.Vector3(0, 1, 0).applyQuaternion(
          o?.getWorldQuaternion(new THREE.Quaternion()) ?? new THREE.Quaternion(),
        );
      // The page lies on the bench: the current runs in its plane, the force stands on it.
      onBench(m.current).forEach((v, i) => {
        expect(turned(wire).getComponent(i)).toBeCloseTo(v, 12);
      });
      if (m.force)
        onBench(m.force).forEach((v, i) => {
          expect(turned(push).getComponent(i)).toBeCloseTo(v, 12);
        });
      expect(arc.geometry.instanceCount).toBe(2 * alpha);
      expect(kit.scene.getObjectByName('mag-wire')).toBe(wire);
    }
    expect(next()).toBe(before + 1);
    expectAllFreed(kit, track, start);
  });

  it('F⃗ = I·L⃗ × B⃗ on the bench as on the page: a turned picture, never a mirrored one', () => {
    for (const reversed of [false, true])
      for (const alpha of [15, 60, 90, 170]) {
        const m = magnetic3d({ B: 5e-2, I: 3, L: 1, alpha, reversed });
        const v = (p: readonly [number, number, number]) => new THREE.Vector3(...onBench([...p]));
        const push = v(m.current).cross(v(m.field)).normalize();
        expect(push.distanceTo(v(m.force ?? [0, 0, 0]))).toBeCloseTo(0, 12);
      }
  });

  it('no field, no magnets; no current, no arrow on the rod; neither pushes', () => {
    const noField = rig({ B: 0 });
    noField.scene.setTime?.(90);
    for (const name of ['mag-north', 'mag-south', 'mag-field'])
      expect(noField.kit.scene.getObjectByName(name)).toBeUndefined();
    expect(noField.kit.scene.getObjectByName('mag-force')?.visible).toBe(false);
    const noCurrent = rig({ I: 0 });
    noCurrent.scene.setTime?.(90);
    expect(noCurrent.kit.scene.getObjectByName('mag-wire')).toBeUndefined();
    expect(noCurrent.kit.scene.getObjectByName('mag-north')).toBeDefined();
    expect(noCurrent.kit.scene.getObjectByName('mag-force')?.visible).toBe(false);
    noField.kit.dispose();
    noCurrent.kit.dispose();
  });

  it('the north pole is red and stands where the field comes from', () => {
    const { kit } = rig({ token: themeToken });
    const north = kit.scene.getObjectByName('mag-north');
    const south = kit.scene.getObjectByName('mag-south');
    expect(north?.position.x).toBeLessThan(0);
    expect(south?.position.x).toBeGreaterThan(0);
    const paint = (o: THREE.Object3D | undefined) =>
      ((o?.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color;
    expect(paint(north).r).toBeGreaterThan(paint(north).b);
    expect(paint(south).b).toBeGreaterThan(paint(south).r);
    kit.dispose();
  });

  it('fills the stage, keeps to the budget of a place, and the force stays over the plate', () => {
    const { kit, scene } = rig({ place: true });
    const { fits, subjectHeightShare } = onStage(scene);
    expect(fits).toBe(true);
    expect(subjectHeightShare).toBeGreaterThan(0.5);
    const cost = drawStats(kit.scene);
    expect(cost.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(cost.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    // The longest arrow down ends above the plate, the longest up inside the frame.
    expect(AXIS - FORCE_SPAN).toBeGreaterThan(DIAL.top + 0.01);
    // The turning rod clears both poles.
    expect(HALF).toBeLessThan(GAP - 0.02);
    kit.dispose();
  });

  it('each name stands beside its own part: on no arrow, not on the rod, on no other name', () => {
    for (const reversed of [false, true]) {
      const { kit, scene } = rig({ reversed });
      const view = onStage(scene);
      const o = view.px(0, AXIS, 0);
      for (let alpha = 0; alpha <= 180; alpha += 5) {
        scene.setTime?.(alpha);
        const { current, force: f, forceLength, share } = scene.state();
        const [cx, , cz] = onBench(current);
        const end = (k: number) => view.px(k * cx * HALF, AXIS, k * cz * HALF);
        const up = f?.[2] ?? 0;
        const tip = view.px(0, AXIS + up * forceLength, 0);
        const at = `α = ${String(alpha)}, reversed: ${String(reversed)}`;
        // Into the page is down, out of it is up; at least 60 px long at 90°.
        expect(Math.abs(tip.y - o.y), at).toBeGreaterThanOrEqual(60 * share);
        expect(Math.sign(o.y - tip.y), at).toBe(up);
        const names = view.names();
        expect(names.map(([t]) => t[0]).sort()).toEqual(
          [...(f ? ['F'] : []), 'B', 'I', 'α'].sort(),
        );
        for (const [i, [text, r]] of names.entries()) {
          expect(crosses(end(-1), end(1), r), `${text} on the rod, ${at}`).toBe(false);
          if (f) expect(crosses(o, tip, r), `${text} on the force, ${at}`).toBe(false);
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${text} on ${other}, ${at}`).toBe(false);
        }
      }
      kit.dispose();
    }
  });
});
