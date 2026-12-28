import * as THREE from 'three';
import type { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { describe, expect, it, vi } from 'vitest';
import type { Params } from '../types';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { crosses } from '../gas/openingView';
import { SP, springInput } from './engine';
import { buildSpringScene } from './scene3d';
import { blockSize } from './scenes';
import {
  LONGEST,
  WIRE_SIDES,
  closedLength,
  spring3d,
  swingOf,
  wireRings,
  writeSpring,
  type Coil,
} from './spring3d';

const texts = { v: 'v', F: 'F', P: 'P', O: 'O', eq: 'eq', l0: 'l0', m: '0,25 kg' };
const BENCH = 0.75;
/** As the view opens (`Spring3DView`). */
const VERTICAL_VIEW: [number, number, number] = [0.2, 0, 1];

function buffer(x: number, v: number, F: number) {
  const b = new Float64Array(5);
  b[SP.x] = x;
  b[SP.v] = v;
  b[SP.F] = F;
  return b;
}

function open(p: Params, read: () => Float64Array | null, photo = false) {
  const q = springInput(p);
  const t = testKit();
  const place = photo ? testPlace('workshop') : null;
  const sc = buildSpringScene(t.kit, { q, place, locale: 'vi', texts, read });
  t.kit.scene.updateMatrixWorld(true);
  return { q, sc, ...t, L: spring3d(q) };
}

/** The wire's reach along its axis and the distance of its skin from the middle line. */
function wire(c: Coil, length: number) {
  const n = 3 * WIRE_SIDES * wireRings(c);
  const at = new Float32Array(n);
  const normal = new Float32Array(n);
  writeSpring(at, normal, c, length);
  let min = Infinity;
  let max = -Infinity;
  let off = 0;
  for (let i = 0; i < wireRings(c); i++) {
    const mid = [0, 0, 0];
    for (let k = 0; k < WIRE_SIDES; k++)
      for (let a = 0; a < 3; a++)
        mid[a] = (mid[a] ?? 0) + (at[3 * (i * WIRE_SIDES + k) + a] ?? NaN) / WIRE_SIDES;
    min = Math.min(min, mid[0] ?? NaN);
    max = Math.max(max, mid[0] ?? NaN);
    for (let k = 0; k < WIRE_SIDES; k++) {
      const j = 3 * (i * WIRE_SIDES + k);
      const d = Math.hypot(
        (at[j] ?? NaN) - (mid[0] ?? 0),
        (at[j + 1] ?? NaN) - (mid[1] ?? 0),
        (at[j + 2] ?? NaN) - (mid[2] ?? 0),
      );
      off = Math.max(off, Math.abs(d - c.wire));
    }
  }
  return { min, max, off };
}

describe('spring 3D', () => {
  it('the steel wire runs exactly from one end to the other and keeps its thickness', () => {
    const c: Coil = { turns: 20, r: 0.012, wire: 0.0012 };
    for (const length of [0.35, 0.3, 0.2, 0.08]) {
      const w = wire(c, length);
      expect(w.min).toBeCloseTo(0, 6);
      expect(w.max).toBeCloseTo(length, 6);
      expect(w.off).toBeLessThan(1e-6);
    }
    // Hooke's law goes on where no real spring can: the picture stays finite.
    for (const length of [0, -0.2]) expect(wire(c, length).off).toBeLessThan(1e-6);
  });

  it('horizontal: the glider at the engine’s x, the spring on its face, F towards O', () => {
    let s = buffer(0.03, -0.4, -3);
    const { q, sc, kit, track, start, L } = open(
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3, vertical: 0 },
      () => s,
    );
    const bs = blockSize(q);
    expect(sc.state().block).toEqual([0.03, bs / 2, 0]);
    expect(sc.state().coilEnd).toEqual([0.03 - bs / 2, bs / 2, 0]);
    // Drawn at full size: the glider's own place is the model's.
    expect(L.ratio).toBe(1);
    const block = kit.scene.getObjectByName('spring-block');
    expect(block?.position.toArray()).toEqual([0.03, bs / 2, 0]);
    const coil = kit.scene.getObjectByName('spring-coil') as THREE.Mesh;
    const reach = () => {
      coil.geometry.computeBoundingBox();
      return coil.position.x + (coil.geometry.boundingBox?.max.x ?? NaN);
    };
    expect(coil.position.x).toBeCloseTo(-0.3 - bs / 2, 9);
    expect(Math.abs(reach() - (0.03 - bs / 2))).toBeLessThan(1.1 * L.coil.wire);
    // The marks of the printed scale.
    expect(kit.scene.getObjectByName('mark-O')?.position.x).toBe(0);
    expect(kit.scene.getObjectByName('mark-A')?.position.x).toBeCloseTo(0.05, 9);
    expect(kit.scene.getObjectByName('mark-minus-A')?.position.x).toBeCloseTo(-0.05, 9);
    const F = kit.scene.getObjectByName('spring-F');
    expect(F?.up.clone().applyQuaternion(F.quaternion).x).toBeCloseTo(-1, 9);
    s = buffer(-0.02, 0.5, 2);
    sc.tick?.(1 / 60);
    expect(sc.state().x).toBe(-0.02);
    expect(Math.abs(reach() - (-0.02 - bs / 2))).toBeLessThan(1.1 * L.coil.wire);
    expect(F?.up.clone().applyQuaternion(F.quaternion).x).toBeCloseTo(1, 9);
    expectAllFreed(kit, track, start);
  });

  it('a swing a drag has made larger still ends on the track and on its scale', () => {
    // Held at 24.9 cm and let go: ω₀ = 2 rad/s, A = 5 cm at the start.
    const p = { m: 5, k: 20, x0: 0.05, l0: 0.3 };
    const q = springInput({ ...p, vertical: 0 });
    const turning = buffer(0.249, 0, 0);
    // Passing the equilibrium on that swing, it goes as far.
    expect(swingOf(q, [buffer(0, 0.498, 0)])).toBeCloseTo(0.249, 12);
    expect(swingOf(q, [turning, buffer(0.05, 0, 0)])).toBeCloseTo(0.249, 12);
    // On its way there the hand moved it at 2 m/s: no swing of its own.
    expect(swingOf(q, [buffer(0.1, 2, 0), turning])).toBeCloseTo(0.249, 12);
    for (const vertical of [0, 1]) {
      const q = springInput({ ...p, vertical });
      const swing = swingOf(q, [turning]);
      const { kit, track, start } = testKit();
      const sc = buildSpringScene(kit, {
        q,
        swing,
        place: null,
        locale: 'vi',
        texts,
        read: () => turning,
      });
      kit.scene.updateMatrixWorld(true);
      const block = new THREE.Box3().setFromObject(
        kit.scene.getObjectByName('spring-block') ?? kit.scene,
      );
      const axis = vertical ? 'y' : 'x';
      const ends = (sc.bounds.points ?? []).map((at) => at[vertical]);
      expect(block.max[axis]).toBeLessThan(Math.max(...ends.map((e) => e ?? NaN)));
      if (!vertical) {
        const rail = new THREE.Box3().setFromObject(
          kit.scene.getObjectByName('air-rail') ?? kit.scene,
        );
        expect(block.max.x).toBeLessThan(rail.max.x);
      }
      // The marks ±A stay those of the start, the amplitude of the solution.
      const mark = kit.scene.getObjectByName('mark-A');
      expect(mark?.position[axis]).toBeCloseTo(0.05 / spring3d(q, swing).ratio, 9);
      expectAllFreed(kit, track, start);
    }
    // No drag: the picture of the starting amplitude, to the last digit.
    expect(spring3d(q, swingOf(q, [buffer(0.05, 0, 0)]))).toEqual(spring3d(q));
  });

  it('vertical: the weight hangs at the engine’s x, the spring from the stand to its hook', () => {
    const { q, sc, kit, track, start } = open(
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3, vertical: 1, g: 9.8 },
      () => buffer(-0.04, 0.3, 2.45 + 4),
    );
    const bs = blockSize(q);
    expect(sc.state().block).toEqual([0, -0.04, 0]);
    expect(sc.state().coilEnd).toEqual([0, -0.04 + bs / 2, 0]);
    expect(kit.scene.getObjectByName('spring-block')?.position.toArray()).toEqual([0, -0.04, 0]);
    const P = kit.scene.getObjectByName('spring-P');
    expect(P?.up.clone().applyQuaternion(P.quaternion).y).toBeCloseTo(-1, 9);
    const v = kit.scene.getObjectByName('spring-v');
    expect(v?.visible).toBe(true);
    expect(v?.up.clone().applyQuaternion(v.quaternion).y).toBeCloseTo(1, 9);
    // Where the middle of the block is with the spring unstretched: mg/k above the equilibrium.
    const natural = kit.scene.getObjectByName('spring-l0') as Line2;
    natural.geometry.computeBoundingBox();
    expect(natural.geometry.boundingBox?.max.y).toBeCloseTo((0.25 * 9.8) / 100, 6);
    expectAllFreed(kit, track, start);
  });

  it('a spring with no length left is still one to be seen, and the plate a name can be read on', () => {
    const asked: [number, number][] = [];
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      asked.push([this.width, this.height]);
      return null;
    });
    // Typed or imported: no slider goes there.
    for (const p of [
      { l0: 0, x0: 0.05 },
      { l0: 0, x0: 0 },
      { l0: 0, x0: 0.05, g: 0 },
      { l0: 0.3, x0: 30_000 },
      { l0: 0.3, x0: 0.05, v0: 1e6 },
      { l0: 0.3, x0: 1e308 },
    ])
      for (const vertical of [0, 1]) {
        const id = JSON.stringify({ ...p, vertical });
        const run = { m: 0.25, k: 100, ...p, vertical };
        const { L, kit, track, start } = open(run, () => buffer(p.x0, 0, 0));
        const coil = kit.scene.getObjectByName('spring-coil') as THREE.Mesh;
        const at = coil.geometry.getAttribute('position').array;
        expect(at.length, id).toBe(3 * WIRE_SIDES * wireRings(L.coil));
        expect(Array.from(at).every(Number.isFinite), id).toBe(true);
        expect(L.coil.r, id).toBeGreaterThan(0.003);
        const { x: w, y: h } = kit.scene.getObjectByName('mass-plate')?.scale ?? { x: 0, y: 0 };
        expect(h, id).toBeGreaterThan(0.005);
        expect(w / h, id).toBeLessThan(6);
        expectAllFreed(kit, track, start);
      }
    spy.mockRestore();
    expect(asked.length).toBeGreaterThan(0);
    for (const [w, h] of asked) {
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(16);
      expect(Math.max(w, h)).toBeLessThanOrEqual(4096);
    }
  });

  it('tells drawn coils that touch from a spring pressed to nothing, which no real one can be', () => {
    const at = (x0: number, l0 = 0.3, vertical = 0) =>
      spring3d(springInput({ m: 0.25, k: 100, x0, l0, vertical }));
    expect(at(0.05).tight).toBe(false);
    expect(at(0.05, 0.3, 1).tight).toBe(false);
    // The end of the slider at the default length: the glider touches the bracket.
    expect(at(-0.3).tight).toBe(true);
    expect(at(-0.3).pressed).toBe(true);
    // Squeezed to 13 of its 30 cm, or to 3 of 5: only the coils as drawn touch.
    for (const L of [at(-0.17), at(-0.02, 0.05)]) {
      expect(L.tight).toBe(true);
      expect(L.pressed).toBe(false);
    }
    expect(at(-0.3).through).toBe(false);
    expect(at(-0.31, 0.3).through).toBe(true);
    for (const x0 of [0.1, 0.15, 0.2, 0.25]) {
      const L = at(-x0);
      expect(L.tight).toBe((L.len - L.A) / L.ratio < closedLength(L.coil));
    }
    // A short spring is not closed already at its own length.
    expect(at(0.005, 0.05).tight).toBe(false);
    expect(at(0.005, 0.05, 1).tight).toBe(false);
  });

  it('vertical: P and F stay apart and their names clear of both arrows, also when F pushes', () => {
    for (const x of [0.05, 0.03, 0, -0.05]) {
      const F = -100 * x + 0.25 * 9.8;
      const { sc, kit, track, start } = open(
        { m: 0.25, k: 100, x0: 0.05, l0: 0.3, vertical: 1, g: 9.8 },
        () => buffer(x, -0.6, F),
        true,
      );
      const { camera } = placeFrameMetrics(
        sc.bounds,
        VERTICAL_VIEW,
        NEWTON_VIEW_INSETS,
        NEWTON_STAGE_VIEWPORT,
      );
      const px = (v: THREE.Vector3) => {
        v.project(camera);
        return {
          x: ((v.x + 1) / 2) * NEWTON_STAGE_VIEWPORT.width,
          y: ((1 - v.y) / 2) * NEWTON_STAGE_VIEWPORT.height,
        };
      };
      for (const id of ['spring-F', 'spring-P']) {
        const arrow = kit.scene.getObjectByName(id);
        const cone = arrow?.children[1];
        if (!arrow || !cone) throw new Error('no arrow');
        const tail = px(arrow.getWorldPosition(new THREE.Vector3()));
        const tip = px(arrow.localToWorld(new THREE.Vector3(0, cone.position.y, 0)));
        for (const tag of kit.scene.children) {
          if (!('element' in tag) || !tag.visible) continue;
          const { element, center } = tag as unknown as {
            element: HTMLElement;
            center: THREE.Vector2;
          };
          const at = px(tag.getWorldPosition(new THREE.Vector3()));
          const w = element.textContent.length * 8 + 14;
          const left = at.x - center.x * w;
          const top = at.y - center.y * 24;
          const box = { left, top, right: left + w, bottom: top + 24 };
          expect(crosses(tail, tip, box), `${element.textContent} on ${id}, x = ${String(x)}`).toBe(
            false,
          );
        }
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('every size fits on the bench, in view and in budget, drawn smaller where it must be', () => {
    const cases: Params[] = [
      { m: 0.25, k: 100, x0: 0.05, l0: 0.3 },
      { m: 0.01, k: 1000, x0: 0.01, l0: 0.05 },
      { m: 5, k: 1, x0: 0.3, v0: 5, l0: 0.3 },
      { m: 5, k: 100, x0: -0.3, l0: 1 },
      { m: 5, k: 1, x0: 0, l0: 0.05, g: 25 },
      { m: 5, k: 1, x0: -0.3, v0: -5, l0: 1, g: 25 },
    ];
    for (const p of cases)
      for (const vertical of [0, 1]) {
        const id = JSON.stringify({ ...p, vertical });
        const { A, ratio, anchor, size, len } = spring3d(springInput({ ...p, vertical }));
        let x = 0;
        const { sc, kit, track, start } = open(
          { ...p, vertical },
          () => buffer(x, 1, -(p.k ?? 1) * x),
          true,
        );
        const span = (Math.max(len, A) + A) / ratio;
        expect(span, id).toBeLessThan(vertical ? LONGEST.stand : LONGEST.track);
        // The spring keeps the model's length on the drawn scale.
        expect((anchor - size / 2) * ratio, id).toBeCloseTo(len, 9);
        const block = kit.scene.getObjectByName('spring-block');
        for (x of [A, 0, -A]) {
          sc.tick?.(1 / 60);
          kit.scene.updateMatrixWorld(true);
          const at = block?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(NaN);
          expect(at.y - (vertical ? size / 2 : 0), id).toBeGreaterThan(BENCH);
          expect(at.toArray().every(Number.isFinite), id).toBe(true);
        }
        const seen = placeFrameMetrics(
          sc.bounds,
          vertical ? VERTICAL_VIEW : [0.1, 0, 1],
          NEWTON_VIEW_INSETS,
          NEWTON_STAGE_VIEWPORT,
        );
        expect(seen.fits, id).toBe(true);
        const drawn = drawStats(kit.scene);
        expect(drawn.calls, id).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(drawn.triangles, id).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
  });
});
