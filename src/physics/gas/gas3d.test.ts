import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { formatNumber } from '@/app/i18n';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { PARTICLES, dialScale, gas3d, type Cylinder3D } from './gas3d';
import { moles, processPath, stateOnPath, type GasState, type Process } from './model';
import { crosses, openingView, overlap } from './openingView';
import {
  COLUMN,
  GAP,
  GAUGE,
  PUSH,
  RADIUS,
  RIM,
  SPINDLE,
  WHEEL,
  buildGasScene,
  toWorld,
  type GasSceneOptions,
} from './scene3d';
import { statesOf, useGasStore } from './store';

const { s1, s2 } = statesOf(useGasStore.getState());
const DIR: [number, number, number] = [0, 0.3, 1];

/** The scene's options as the view makes them: scales up to the largest values met on the way. */
function options(
  a: GasState,
  b: GasState | null,
  more: Partial<GasSceneOptions> & { cylinders: Cylinder3D[]; mid?: GasState | null },
): GasSceneOptions {
  const met = [a, b, more.mid ?? null].filter((x) => x !== null);
  const most = (k: keyof GasState) => Math.max(...met.map((x) => x[k]));
  return {
    place: null,
    texts: [['1'], ['2']],
    push: 'Áp lực',
    dials: {
      p: { ...dialScale(most('p'), 1e5), unit: 'Pa' },
      V: { ...dialScale(most('V'), 1e-3), unit: 'L' },
      T: { ...dialScale(most('T')), unit: 'K' },
    },
    write: String,
    vMax: most('V'),
    ...more,
  };
}

describe('ideal gas 3D binding', () => {
  it('the worked example of Bài 11: columns ∝ V, pushes ∝ p, speeds ∝ √T; the same gas', () => {
    if (!s2) throw new Error('no state 2');
    // 100 cm³, 27 °C, 10⁵ Pa → 20 cm³, 39 °C: p₂ = 5,2·10⁵ Pa (tr. 45–46).
    expect(s2.p).toBeCloseTo(5.2e5, 6);
    const [a, b] = gas3d(s1, s2);
    if (!a || !b) throw new Error('two cylinders');
    expect(b.height / a.height).toBeCloseTo(s2.V / s1.V, 12);
    expect(b.push / a.push).toBeCloseTo(s2.p / s1.p, 12);
    expect(b.speed / a.speed).toBeCloseTo(Math.sqrt(s2.T / s1.T), 12);
    expect(moles(s2)).toBeCloseTo(moles(s1), 15);
    expect(gas3d(s1, null)).toHaveLength(1);
  });

  it('on the way to state 2 the scale stays put, and nothing outgrows it (Hình 11.1)', () => {
    if (!s2) throw new Error('no state 2');
    const { mid } = processPath('general', s1, s2);
    for (let k = 0; k <= 40; k++) {
      const now = stateOnPath('general', s1, s2, k / 40);
      const [a, b] = gas3d(s1, s2, now, mid);
      expect(a).toEqual(gas3d(s1, s2, s2, mid)[0]);
      expect((b?.height ?? 0) / (a?.height ?? 1)).toBeCloseTo(now.V / s1.V, 12);
      for (const share of [b?.height, b?.push, b?.speed])
        expect(share ?? 9).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
});

describe('ideal gas 3D scene', () => {
  it('the same particles in both, kept inside the column while they move; frees all', () => {
    if (!s2) throw new Error('no state 2');
    const { kit, track, start } = testKit();
    const cylinders = gas3d(s1, s2);
    const scene = buildGasScene(kit, options(s1, s2, { cylinders }));
    for (let i = 0; i < 400; i++) scene.tick?.(1 / 60);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    cylinders.forEach((c, i) => {
      const parts = kit.scene.getObjectByName(`gas-parts-${String(i + 1)}`) as THREE.InstancedMesh;
      expect(parts.count).toBe(PARTICLES);
      const cx = (i - 0.5) * GAP;
      for (let k = 0; k < PARTICLES; k++) {
        parts.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        expect(Math.hypot(p.x - cx, p.z)).toBeLessThanOrEqual(0.9 * RADIUS + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(0.052 - 1e-6);
        expect(p.y).toBeLessThanOrEqual(COLUMN * c.height - 0.052 + 1e-6);
      }
    });
    // Speeds keep their √T ratio (bounces change directions only).
    const s = scene.state().speeds;
    expect((s[1] ?? 0) / (s[0] ?? 1)).toBeCloseTo(Math.sqrt(s2.T / s1.T), 6);
    expectAllFreed(kit, track, start);
  });

  it('the time bar moves the right piston in place: V, p and √T of the state, the gas inside', () => {
    if (!s2) throw new Error('no state 2');
    const { kit, track, start } = testKit();
    const at = (u: number) => ({
      cylinders: gas3d(s1, s2, stateOnPath('general', s1, s2, u)),
      texts: [`u = ${String(u)}`],
    });
    const scene = buildGasScene(kit, options(s1, s2, { cylinders: gas3d(s1, s2), at }));
    const piston = kit.scene.getObjectByName('gas-piston-2');
    const parts = kit.scene.getObjectByName('gas-parts-2') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const u of [0, 0.25, 0.5, 0.8, 1, 0.1]) {
      scene.setTime?.(u);
      for (let i = 0; i < 30; i++) scene.tick?.(1 / 60);
      const now = stateOnPath('general', s1, s2, u);
      const { heights, pushes, speeds, arrows, needles } = scene.state();
      expect((heights[1] ?? 0) / (heights[0] ?? 1)).toBeCloseTo(now.V / s1.V, 12);
      expect((pushes[1] ?? 0) / (pushes[0] ?? 1)).toBeCloseTo(now.p / s1.p, 12);
      // The arrows as drawn: twice the pressure, twice the length.
      expect((arrows[1] ?? 0) / (arrows[0] ?? 1)).toBeCloseTo(now.p / s1.p, 9);
      expect(arrows[1]).toBeCloseTo(PUSH * (pushes[1] ?? 0), 9);
      expect((speeds[1] ?? 0) / (speeds[0] ?? 1)).toBeCloseTo(Math.sqrt(now.T / s1.T), 5);
      // The needle turns in proportion to p over the printed scale.
      expect((needles[1] ?? 0) * dialScale(s2.p, 1e5).top * 1e5).toBeCloseTo(now.p, 4);
      const h = COLUMN * (heights[1] ?? 0);
      expect(piston?.position.y).toBeCloseTo(h + 0.06, 12);
      for (let k = 0; k < PARTICLES; k++) {
        parts.getMatrixAt(k, m);
        p.setFromMatrixPosition(m);
        expect(p.y).toBeLessThanOrEqual(h - 0.052 + 1e-6);
      }
    }
    expectAllFreed(kit, track, start);
  });

  it('every name stands clear of the cylinders, the gauges and the arrows, all the way', () => {
    if (!s2) throw new Error('no state 2');
    const isobaric = { ...s1, V: 1.5 * s1.V, T: 1.5 * s1.T };
    for (const [process, end, real] of [
      ['general', s2, false],
      ['general', s2, true],
      ['isobaric', isobaric, true],
      ['isothermal', { ...s1, V: 1e-3 * s1.V, p: 1e3 * s1.p }, false],
      ['isothermal', { ...s1, V: 1e-3 * s1.V, p: 1e3 * s1.p }, true],
    ] as const) {
      const { kit } = testKit();
      const lines = (k: string) => [
        `Trạng thái ${k}`,
        'p = 5,235·10⁵ Pa',
        'V = 0,1234 L',
        'T = 312,5 K',
      ];
      const { mid } = processPath(process, s1, end);
      const at = (u: number) => ({
        cylinders: gas3d(s1, end, stateOnPath(process, s1, end, u), mid),
        texts: lines('2'),
      });
      const scene = buildGasScene(
        kit,
        options(s1, end, {
          cylinders: at(1).cylinders,
          texts: [lines('1'), lines('2')],
          at,
          mid,
          place: real ? testPlace('workshop') : null,
        }),
      );
      const view = real ? placeView(scene) : openingView(scene, DIR);
      const px = (x: number, y: number, z: number) => view.px(...toWorld(x, y, z));
      for (let u = 0; u <= 1; u += 0.1) {
        scene.setTime?.(u);
        const names = view.names();
        expect(names).toHaveLength(10);
        const { heights, arrows } = scene.state();
        for (const [i, [text, r]] of names.entries()) {
          const where = `${process}, ${text}, u = ${u.toFixed(1)}`;
          expect(r.top > 60 && r.bottom < 365 && r.left > 0 && r.right < 808, where).toBe(true);
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${where} on ${other}`).toBe(false);
          for (const k of [0, 1]) {
            const cx = (k - 0.5) * GAP;
            const piston = COLUMN * (heights[k] ?? 0) + 0.12;
            const [tip, tail] = [px(cx, piston, 0), px(cx, piston + (arrows[k] ?? 0), 0)];
            expect(crosses(tip, tail, r), `${where} on arrow ${String(k + 1)}`).toBe(false);
            for (const x of [cx - RADIUS, cx + RADIUS])
              expect(crosses(px(x, 0, 0), px(x, RIM, 0), r), where).toBe(false);
            // The rim, drawn all round: no name lies across it.
            for (let a = 0; a < 2 * Math.PI; a += 0.05) {
              const q = px(cx + RADIUS * Math.cos(a), RIM, RADIUS * Math.sin(a));
              const on = q.x > r.left && q.x < r.right && q.y > r.top && q.y < r.bottom;
              expect(on, `${where} on rim ${String(k + 1)}`).toBe(false);
              const w = px(
                cx + WHEEL * Math.cos(a),
                COLUMN * (heights[k] ?? 0) + 0.12 + SPINDLE,
                WHEEL * Math.sin(a),
              );
              const under = w.x > r.left && w.x < r.right && w.y > r.top && w.y < r.bottom;
              expect(under, `${where} on wheel ${String(k + 1)}`).toBe(false);
            }
            // Its gauge: no name lies on the face.
            const gx = cx + (k === 0 ? 1 : -1) * GAUGE.x;
            const across = [-1, -0.5, 0, 0.5, 1].map((s) => s * GAUGE.r);
            for (const d of across)
              expect(
                crosses(
                  px(gx - GAUGE.r, GAUGE.y + d, GAUGE.z),
                  px(gx + GAUGE.r, GAUGE.y + d, GAUGE.z),
                  r,
                ),
                `${where} on gauge ${String(k + 1)}`,
              ).toBe(false);
          }
        }
      }
      kit.dispose();
    }
  });

  it('the coil at the foot is on only while T changes: red up, blue down, off at both ends', () => {
    const state = (p: number, V: number, T: number): GasState => ({ p, V, T });
    const cases: [Process, GasState, GasState, number[]][] = [
      ['isothermal', state(1e5, 1e-4, 300), state(2e5, 5e-5, 300), [0, 0, 0, 0, 0]],
      ['isochoric', state(1e5, 1e-4, 300), state(2e5, 1e-4, 600), [0, 1, 1, 1, 0]],
      ['isobaric', state(1e5, 1e-4, 300), state(1e5, 5e-5, 150), [0, -1, -1, -1, 0]],
      // Isothermal first, then warmed at constant pressure.
      ['general', state(1e5, 1e-4, 300), state(4e5, 5e-5, 600), [0, 0, 1, 1, 0]],
    ];
    for (const [process, a, b, coil] of cases) {
      const { kit } = testKit();
      const { mid } = processPath(process, a, b);
      const at = (u: number) => ({
        cylinders: gas3d(a, b, stateOnPath(process, a, b, u), mid),
        texts: ['2'],
      });
      const scene = buildGasScene(kit, options(a, b, { cylinders: at(1).cylinders, at, mid }));
      const shown = [0, 0.2, 0.55, 0.9, 1].map((u) => {
        scene.setTime?.(u);
        return scene.state().coil;
      });
      expect(shown, process).toEqual(coil);
      kit.dispose();
    }
  });

  it('the whole range: finite, in view, the needle on its scale, inside the budget', () => {
    const state = (p: number, V: number, T: number): GasState => ({ p, V, T });
    const cases: [Process, GasState, GasState][] = [
      ['isothermal', state(1e5, 1e-9, 300), state(1e-7, 1e3, 300)],
      ['isothermal', state(1, 1e3, 1), state(1e12, 1e-9, 1)],
      ['isochoric', state(1e9, 1e3, 1), state(1e14, 1e3, 1e5)],
      ['isobaric', state(1, 1e-9, 1e5), state(1, 1e-14, 1)],
    ];
    for (const [process, a, b] of cases) {
      const { kit, track, start } = testKit();
      const { mid } = processPath(process, a, b);
      const at = (u: number) => ({
        cylinders: gas3d(a, b, stateOnPath(process, a, b, u), mid),
        texts: ['2'],
      });
      const scene = buildGasScene(
        kit,
        options(a, b, { cylinders: at(1).cylinders, at, mid, place: testPlace('workshop') }),
      );
      const parts = kit.scene.getObjectByName('gas-parts-2') as THREE.InstancedMesh;
      for (const u of [1, 0, 0.5, 1]) {
        scene.setTime?.(u);
        for (let i = 0; i < 20; i++) scene.tick?.(1 / 20);
        const s = scene.state();
        for (const v of Object.values(s).flat()) expect(Number.isFinite(v)).toBe(true);
        for (const v of s.needles) {
          expect(v).toBeGreaterThanOrEqual(-1e-9);
          expect(v).toBeLessThanOrEqual(1 + 1e-9);
        }
        const h = COLUMN * (s.heights[1] ?? 0);
        const m = new THREE.Matrix4();
        const p = new THREE.Vector3();
        for (let k = 0; k < PARTICLES; k++) {
          parts.getMatrixAt(k, m);
          p.setFromMatrixPosition(m);
          expect(p.y).toBeGreaterThanOrEqual(-1e-6);
          expect(p.y).toBeLessThanOrEqual(h + 1e-6);
        }
      }
      const view = placeFrameMetrics(scene.bounds, DIR, NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT);
      expect(view.fits).toBe(true);
      const cost = drawStats(kit.scene);
      expect(cost.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(cost.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });
});

describe('the printed scale of an instrument', () => {
  it('reaches the largest value in a few whole steps; a power of ten outside the usual range', () => {
    expect(dialScale(5.2e5, 1e5)).toMatchObject({ exp: 0, step: 1, top: 6 });
    expect(dialScale(300)).toMatchObject({ exp: 0, step: 50, top: 300 });
    expect(dialScale(1e14, 1e5)).toMatchObject({ exp: 9, step: 0.2, top: 1 });
    for (let e = -14; e <= 14; e += 0.37) {
      const max = 10 ** e;
      const { one, step, top } = dialScale(max, 1e5);
      expect(top * one).toBeGreaterThanOrEqual(max * (1 - 1e-9));
      expect(top / step).toBeCloseTo(Math.round(top / step), 9);
      expect(Math.round(top / step)).toBeGreaterThanOrEqual(4);
      expect(Math.round(top / step)).toBeLessThanOrEqual(10);
      expect((max / one / top) * 1.35).toBeGreaterThan(1);
    }
  });

  it('every number is printed whole on its plate and clear of its mark, also from 1000 up', () => {
    // 27 °C at 10⁵ Pa → 5·10⁵ Pa at constant volume: 1500 K, on a scale 0, 200 … 1600.
    const states: GasState[] = [{ p: 5e5, V: 1e-4, T: 1500 }];
    for (const T of [1, 39, 300, 999, 1200, 9999, 1e5]) states.push({ p: 1e5, V: 1e-4, T });
    for (const V of [1.2e-5, 2e-5, 1e-3, 0.15, 1.2, 9.9, 1e3]) states.push({ p: 1e5, V, T: 300 });
    for (const p of [1, 1200, 1e7, 1.6e8, 9.9e8]) states.push({ p, V: 1e-4, T: 300 });
    for (const locale of ['vi', 'en'] as const) {
      const write = (v: number) => formatNumber(locale, v, { maximumSignificantDigits: 4 });
      const seen = new Set<string>();
      for (const s of states) {
        const { kit } = testKit();
        const plates = printing(() => {
          buildGasScene(kit, options(s, null, { cylinders: gas3d(s, null), write }));
        });
        kit.dispose();
        // The gauge, the volume scale of either side and the thermometer.
        expect(plates.filter((p) => p.texts.length > 0)).toHaveLength(4);
        for (const { width, marks, texts } of plates)
          for (const { text, left, right, y } of texts) {
            const where = `${text} of ${JSON.stringify(s)}`;
            seen.add(text);
            expect(left, `${where}: cut on the left`).toBeGreaterThanOrEqual(0);
            expect(right, `${where}: cut on the right`).toBeLessThanOrEqual(width);
            for (const m of marks)
              if (y >= m.y && y <= m.y + m.h)
                expect(right <= m.left || left >= m.right, `${where}: on its mark`).toBe(true);
          }
      }
      for (const v of [800, 1600]) expect(seen).toContain(write(v));
    }
  });
});

it('the pipes of the gauge and of the thermometer reach the gas under any piston', () => {
  const { kit } = testKit();
  const small: GasState = { p: 2e6, V: 5e-6, T: 300 };
  const large: GasState = { p: 1e5, V: 1e-4, T: 300 };
  buildGasScene(kit, options(large, small, { cylinders: gas3d(large, small) }));
  const rig = kit.scene.getObjectByName('gas-piston-1')?.parent;
  const m = new THREE.Matrix4();
  const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  let pipes = 0;
  for (const mesh of rig?.children ?? []) {
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    if (!(mesh.geometry instanceof THREE.CylinderGeometry)) continue;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      m.decompose(at, turn, size);
      // The bars lying across the bench.
      if (Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(turn).x) < 0.99) continue;
      pipes += 1;
      expect(at.y, 'in the floor the gas stands on').toBeLessThan(0.02);
    }
  }
  // A pipe and its union, to the gauge and to the thermometer of each cylinder.
  expect(pipes).toBe(8);
  kit.dispose();
});

interface Span {
  left: number;
  right: number;
  y: number;
}
interface Plate {
  width: number;
  marks: (Span & { h: number })[];
  texts: (Span & { text: string })[];
}

/** jsdom has no 2D canvas: a stand-in that notes the marks and texts printed on each plate (px). */
function printing(build: () => void): Plate[] {
  const plates: Plate[] = [];
  // Arial Bold, which Windows takes for Inter: the widths of its signs (em).
  const em = (c: string) => (/[.,]/.test(c) ? 0.278 : /\d/.test(c) ? 0.556 : 0.7);
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const plate: Plate = { width: this.width, marks: [], texts: [] };
    plates.push(plate);
    const nothing = () => undefined;
    const ctx = {
      canvas: this,
      font: '',
      textAlign: 'left',
      beginPath: nothing,
      moveTo: nothing,
      lineTo: nothing,
      stroke: nothing,
      measureText: (text: string) => ({
        width:
          Number(/(\d+)px/.exec(ctx.font)?.[1]) * Array.from(text, em).reduce((a, b) => a + b, 0),
      }),
      fillRect: (x: number, y: number, w: number, h: number) => {
        if (w < plate.width) plate.marks.push({ left: x, right: x + w, y, h });
      },
      fillText: (text: string, x: number, y: number, most = Infinity) => {
        const w = Math.min(most, ctx.measureText(text).width);
        const left = x - (ctx.textAlign === 'right' ? w : ctx.textAlign === 'center' ? w / 2 : 0);
        plate.texts.push({ text, y, left, right: left + w });
      },
    };
    return ctx as unknown as CanvasRenderingContext2D;
  });
  build();
  spy.mockRestore();
  return plates;
}

/** The opening view in the real place, with the names' boxes as `openingView` makes them. */
function placeView(scene: ReturnType<typeof buildGasScene>) {
  const { width, height } = NEWTON_STAGE_VIEWPORT;
  const { camera } = placeFrameMetrics(
    scene.bounds,
    DIR,
    NEWTON_VIEW_INSETS,
    NEWTON_STAGE_VIEWPORT,
  );
  const project = (v: THREE.Vector3) => {
    const q = v.project(camera);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
  return {
    px: (x: number, y: number, z: number) => project(new THREE.Vector3(x, y, z)),
    names: () => openingView(scene, DIR).names(project),
  };
}
