import * as THREE from 'three';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { magnetic3d } from './magnetic3d';
import { force, forceDirection } from './model';
import { crosses, openingView, overlap } from '../gas/openingView';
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

describe('magnetic force 3D scene', () => {
  it('sizes the force arrow by sinα, labels it with the model’s value and frees all', () => {
    const { kit, track, start } = testKit();
    const modelAt = (alpha: number) => magnetic3d({ B: 5e-2, I: 3, L: 1, alpha, reversed: true });
    const scene = buildMagneticScene(kit, {
      alpha: 90,
      modelAt,
      texts: {
        B: 'B',
        I: 'I',
        F: (m) => `F = ${m.F.toFixed(2)} N`,
        alpha: (a) => `α = ${String(a)}°`,
      },
    });
    expect(scene.state().forceLength).toBeCloseTo(FORCE_SPAN, 12);
    expect(scene.state().dir).toBe('outOf');
    expect(kit.scene.getObjectByName('mag-force')).toBeDefined();
    expect(kit.scene.getObjectByName('mag-field')?.children).toHaveLength(9);
    const texts: string[] = [];
    kit.scene.traverse((o) => {
      const el = (o as { element?: HTMLElement }).element;
      if (el?.textContent) texts.push(el.textContent);
    });
    expect(texts).toEqual(expect.arrayContaining(['B', 'I', 'F = 0.15 N', 'α = 90°']));
    // Turned by the time bar: the same arrows, the model's force at each angle, none along B⃗.
    const wire = kit.scene.getObjectByName('mag-wire');
    const push = kit.scene.getObjectByName('mag-force');
    const arc = kit.scene.getObjectByName('mag-angle') as Line2;
    for (const alpha of [0, 30, 137.5, 180]) {
      scene.setTime?.(alpha);
      const m = modelAt(alpha);
      expect(scene.state().F).toBe(m.F);
      expect(push?.visible).toBe(m.force !== null);
      // Twice the force, twice the arrow: nothing is added to it.
      expect(scene.state().forceLength).toBeCloseTo(FORCE_SPAN * m.share, 12);
      const along = new THREE.Vector3(0, 1, 0).applyQuaternion(
        wire?.quaternion ?? new THREE.Quaternion(),
      );
      expect(along.x).toBeCloseTo(m.current[0], 12);
      expect(along.y).toBeCloseTo(m.current[1], 12);
      expect(arc.geometry.instanceCount).toBe(2 * alpha);
      expect(kit.scene.getObjectByName('mag-wire')).toBe(wire);
    }
    expectAllFreed(kit, track, start);
  });

  it('the force runs sideways, clear of the wire, and each name stands beside its own part', () => {
    for (const reversed of [false, true]) {
      const { kit } = testKit();
      const scene = buildMagneticScene(kit, {
        alpha: 0,
        modelAt: (alpha) => magnetic3d({ B: 5e-2, I: 3, L: 1, alpha, reversed }),
        texts: { B: 'B', I: 'I', F: () => 'F = 0,101 N', alpha: () => 'α = 42,5°' },
      });
      const view = openingView(scene, MAGNETIC_VIEW);
      const o = view.px(0, 0, 0);
      for (const alpha of [0, 15, 45, 60, 90, 135]) {
        scene.setTime?.(alpha);
        const { current: c, force: f, share } = scene.state();
        const end = (k: number) => view.px(k * c[0] * HALF * 0.95, k * c[1] * HALF * 0.95, 0);
        const tip = view.px(0, 0, (f?.[2] ?? 0) * scene.state().forceLength);
        const at = `α = ${String(alpha)}, reversed: ${String(reversed)}`;
        // At least 100 px long at 90°, to the left into the page, to the right out of it.
        expect(Math.abs(tip.x - o.x), at).toBeGreaterThanOrEqual(100 * share);
        expect(Math.sign(tip.x - o.x), at).toBe(f ? f[2] : 0);
        const names = view.names();
        expect(names.map(([t]) => t)).toEqual([
          'B',
          'I',
          'α = 42,5°',
          ...(f ? ['F = 0,101 N'] : []),
        ]);
        for (const [i, [text, r]] of names.entries()) {
          expect(crosses(end(-1), end(1), r), `${text} on the wire, ${at}`).toBe(false);
          if (f) expect(crosses(o, tip, r), `${text} on the force, ${at}`).toBe(false);
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${text} on ${other}, ${at}`).toBe(false);
        }
      }
      kit.dispose();
    }
  });

  it('a narrow angle has its value above the middle field line, on no line, arrow or name', () => {
    for (const reversed of [false, true]) {
      const { kit } = testKit();
      const scene = buildMagneticScene(kit, {
        alpha: 0,
        modelAt: (alpha) => magnetic3d({ B: 5e-2, I: 3, L: 1, alpha, reversed }),
        texts: { B: 'B', I: 'I', F: () => 'F = 0,101 N', alpha: () => 'α = 42,5°' },
      });
      const view = openingView(scene, MAGNETIC_VIEW);
      const o = view.px(0, 0, 0);
      for (let alpha = 0; alpha <= 60; alpha++) {
        scene.setTime?.(alpha);
        const { current: c, force: f, forceLength } = scene.state();
        const names = view.names();
        const value = names.find(([text]) => text.startsWith('α'))?.[1];
        if (!value) throw new Error('no value of α');
        const lines = [
          [view.px(-c[0] * HALF, -c[1] * HALF, 0), view.px(c[0] * HALF, c[1] * HALF, 0)],
        ];
        lines.push([o, view.px(0, 0, (f?.[2] ?? 0) * forceLength)]);
        for (const y of [-0.8, 0, 0.8])
          for (const z of [-0.8, 0, 0.8])
            lines.push([-1, 1].map((x) => view.px(x * HALF, y * HALF, z * HALF)));
        for (const [i, [from = o, to = o]] of lines.entries())
          expect(crosses(from, to, value), `line ${String(i)} at ${String(alpha)}°`).toBe(false);
        for (const [text, r] of names)
          if (r !== value && !text.startsWith('α'))
            expect(overlap(r, value), `${text} at ${String(alpha)}°`).toBe(false);
        // Close to the end of its arc once there is room for it.
        if (alpha >= 24) expect(value.left - view.px(0.9, 0, 0).x).toBeLessThan(30);
      }
      kit.dispose();
    }
  });
});
