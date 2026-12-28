import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import type { Params } from '../types';
import { linesFor } from './draw';
import { FieldEngine } from './engine';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { COPIES, chargeAxis, fading, field3d, turn, type Vec3 } from './field3d';
import { MODE, fieldSetup } from './model';
import { electricField } from './scenes';
import { LAYER } from '@/ui/three/layers';
import { drawStats } from '@/ui/three/drawStats';
import { PLACE_BUDGET } from '../view3d/placeTesting';
import {
  POINTS_VIEW,
  away,
  buildFieldScene,
  fadeByVertex,
  headSpot,
  plateLines,
  segments,
  tagSpots,
  widthByDepth,
} from './scene3d';
import { FE } from './probe';

const base: Params = { ...electricField.defaults };
const texts = { charges: ['q₁', 'q₂', 'q₃'], M: 'M', E: 'E', nul: 'E = 0' };

/** Coulomb's law in space (test only): E = Σ k qᵢ (r − rᵢ)/|r − rᵢ|³. */
function field3(p: Params, r: Vec3): Vec3 {
  const s = fieldSetup(p);
  const e: Vec3 = [0, 0, 0];
  for (const c of s.charges) {
    const d: Vec3 = [r[0] - c.x, r[1] - c.y, r[2]];
    const n = Math.hypot(...d);
    const f = (s.k * c.q) / (n * n * n);
    e[0] += f * d[0];
    e[1] += f * d[1];
    e[2] += f * d[2];
  }
  return e;
}

function engineE(p: Params): [number, number] {
  const eng = new FieldEngine();
  eng.reset(p);
  const out = new Float64Array(eng.stateSize);
  eng.readState(out);
  return [out[FE.ex] ?? NaN, out[FE.ey] ?? NaN];
}

describe('electric field 3D binding', () => {
  it('two charges: the plane’s lines are the 2D lines; turned copies; E at M is the engine’s', () => {
    const m = field3d(base);
    const traced = linesFor(base);
    expect(m.axis).not.toBeNull();
    expect(m.lines).toHaveLength(COPIES * traced.lines.length);
    traced.lines.forEach((l, i) => {
      const drawn = m.lines[i]?.points ?? [];
      expect(drawn).toHaveLength(l.points.length / 2);
      drawn.forEach((pt, k) => {
        expect(pt).toEqual([l.points[2 * k], l.points[2 * k + 1], 0]);
      });
    });
    const [ex, ey] = engineE(base);
    expect(m.E[0]).toBe(ex);
    expect(m.E[1]).toBe(ey);
  });

  it('the field is symmetric about the charges’ line, so a turned field line is one', () => {
    const m = field3d(base);
    const axis = m.axis;
    if (!axis) throw new Error('no axis');
    for (const p of [
      [0.05, 0.03, 0],
      [0.1, -0.07, 0],
      [0.31, 0.12, 0],
    ] as Vec3[])
      for (const k of [1, 2]) {
        const theta = (k * Math.PI) / COPIES;
        const e0 = field3(base, p);
        const e1 = field3(base, turn(p, axis.at, axis.dir, theta));
        // E at the turned point = E at the point, turned (a vector: about the origin).
        const rotated = turn(e0, [0, 0, 0], axis.dir, theta);
        const scale = Math.hypot(...e0);
        for (let j = 0; j < 3; j++)
          expect((e1[j] ?? 0) / scale).toBeCloseTo((rotated[j] ?? 0) / scale, 12);
      }
  });

  it('three charges off one line: only the plane’s lines', () => {
    const p: Params = { ...base, n: 3, x3: 0.1, y3: 0.1 };
    const m = field3d(p);
    expect(m.axis).toBeNull();
    expect(m.lines).toHaveLength(linesFor(p).lines.length);
    expect(m.lines.every((l) => l.points.every((q) => q[2] === 0))).toBe(true);
    expect(
      chargeAxis([
        { x: 0, y: 0 },
        { x: 0.2, y: 0 },
        { x: 0.4, y: 0 },
      ]),
    ).not.toBeNull();
  });

  it('capacitor: E = U/d from the + plate to the − plate', () => {
    const p: Params = { ...base, mode: MODE.plates, U: 100, d: 0.02 };
    const m = field3d(p);
    expect(m.mode).toBe('plates');
    expect(m.E).toEqual([0, -5000]);
    expect(engineE(p)).toEqual([0, -5000]);
  });
});

describe('field lines never seem to end in empty space', () => {
  it('a line cut at the edge of the traced region fades out; one between charges does not', () => {
    const { lines } = field3d(base);
    const open = lines.filter((l) => l.open);
    const closed = lines.filter((l) => !l.open);
    expect(open.length).toBeGreaterThan(0);
    expect(closed.length).toBeGreaterThan(0);
    for (const l of open) {
      const f = fading(l);
      expect(f[0]).toBe(0);
      expect(f.at(-1)).toBe(1);
      f.slice(1).forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(f[i] ?? 0);
      });
    }
    for (const l of closed) expect(fading(l).every((v) => v === 0)).toBe(true);
    const one = open.slice(0, 1);
    const { positions, shown } = segments(one);
    expect(shown).toHaveLength(positions.length);
    expect(Array.from(positions.slice(-3))).toEqual(
      (one[0]?.points.at(-1) ?? []).map((v) => Math.fround(v)),
    );
    expect(shown[0]).toBe(1);
    expect(shown.at(-1)).toBe(0);
    // The faded part is see-through, whatever lies behind it: three's own line shader is patched.
    const shader = { fragmentShader: new LineMaterial().fragmentShader };
    fadeByVertex(shader);
    expect(shader.fragmentShader).toContain('alpha *= vColor.r;');
  });
});

describe('field lines have depth', () => {
  it('the patch finds its places in three’s own line shader', () => {
    const { vertexShader, fragmentShader } = new LineMaterial();
    const shader = { vertexShader, fragmentShader };
    fadeByVertex(shader);
    widthByDepth(shader);
    expect(shader.vertexShader).toContain('uniform float reach;');
    expect(shader.vertexShader).toContain('offset *= linewidth * clamp(near');
    expect(shader.vertexShader).toContain('vNear = ');
    expect(shader.fragmentShader).toContain('varying float vNear;');
    expect(shader.fragmentShader).toContain('float pixel = fwidth(vUv.x);');
    expect(shader.fragmentShader).toContain('alpha *= vNear;');
  });
});

describe('names of the charges, of M and E', () => {
  it('a charge’s name stands away from the other charges, so M and E⃗ between them are free', () => {
    const at = (x: number, y: number) => ({ at: [x, y, 0] as Vec3 });
    expect(away([at(0, 0), at(0.2, 0)], 0)).toEqual([-1, 0]);
    expect(away([at(0, 0), at(0.2, 0)], 1)).toEqual([1, 0]);
    expect(away([at(0, 0), at(0.2, 0), at(0.1, 0.1)], 2)).toEqual([0, 1]);
    expect(away([at(0, 0)], 0)).toEqual([0, 1]);
  });

  it('stand clear of the arrow’s line and of each other, however short the arrow', () => {
    for (const [ex, ey] of [
      [60, 0],
      [-60, 0],
      [0, 60],
      [0, -60],
      [12, 0],
      [30, 30],
      [0, 0],
    ] as const) {
      const { M, E } = tagSpots([0, 0], [ex, ey], 18);
      const len = Math.hypot(ex, ey) || 1;
      for (const t of [M, E])
        expect(Math.abs((t[0] * ey - t[1] * ex) / len)).toBeCloseTo(ex || ey ? 18 : 0, 9);
      // Chips are about 28 px wide and 24 px high.
      if (ex || ey) expect(Math.abs(M[0] - E[0]) >= 28 || Math.abs(M[1] - E[1]) >= 24).toBe(true);
      // M below a level arrow, E over its tip, off the charge the arrow points to.
      if (ey === 0) expect(M[1]).toBeLessThan(0);
      if (ey === 0 && ex) expect(E).toEqual([ex, 18]);
    }
  });
});

describe('electric field 3D scene', () => {
  it('one arrowhead per line seen from the side, a ball per charge; frees all', () => {
    const { kit, track, start } = testKit();
    const model = field3d(base);
    const s = buildFieldScene(kit, { model, texts, read: () => null }).state();
    expect(s.lines).toBe(model.lines.length);
    // Two of the 51 run towards the viewer: a head on them would look like a ball.
    expect(s.bare).toBe(2);
    expect(s.arrowheads).toBe(model.lines.length - 2);
    expect(s.charges).toBe(2);
    expect(kit.scene.getObjectByName('field-E')).toBeDefined();
    // The ambient occlusion of the High tier would darken the thin lines, their faded ends too.
    expect(kit.scene.getObjectByName('field-lines')?.userData.layer).toBe(LAYER.FX);
    expectAllFreed(kit, track, start);
  });

  it('capacitor scene frees all', () => {
    const { kit, track, start } = testKit();
    const s = buildFieldScene(kit, {
      model: field3d({ ...base, mode: MODE.plates }),
      texts,
      read: () => null,
    }).state();
    expect(kit.scene.getObjectByName('field-uniform')).toBeDefined();
    expect(s.arrowheads).toBe(12);
    expectAllFreed(kit, track, start);
  });

  it('the uniform field runs straight from the + plate to the − plate; no lines without U', () => {
    const { plates } = field3d({ ...base, mode: MODE.plates, U: 100, d: 0.02 });
    for (const U of [100, -100]) {
      const lines = plateLines({ ...plates, U });
      expect(lines).toHaveLength(12);
      for (const l of lines) {
        const [a, b] = [l.points[0], l.points.at(-1)];
        expect(a?.[1]).toBeCloseTo((Math.sign(U) * plates.d) / 2, 15);
        expect(b?.[1]).toBeCloseTo((-Math.sign(U) * plates.d) / 2, 15);
        expect(l.points.every((p) => p[0] === a?.[0] && p[2] === a[2])).toBe(true);
        // M's way (x = z = 0) stays free.
        expect(Math.hypot(a?.[0] ?? 0, a?.[2] ?? 0)).toBeGreaterThan(0.05 * plates.w);
      }
    }
    expect(plateLines({ ...plates, U: 0 })).toEqual([]);
  });

  it('one plate is named +, the other −; neither without a voltage', () => {
    for (const U of [100, 0, -100]) {
      const { kit } = testKit();
      const model = field3d({ ...base, mode: MODE.plates, U });
      buildFieldScene(kit, { model, texts, read: () => null });
      const names = kit.scene.children.flatMap((o) =>
        o instanceof CSS2DObject && /^[+−]$/.test(o.element.textContent)
          ? [[o.element.textContent, Math.sign(o.position.y)]]
          : [],
      );
      expect(names, String(U)).toEqual(
        U === 0
          ? []
          : [
              [U > 0 ? '+' : '−', 1],
              [U > 0 ? '−' : '+', -1],
            ],
      );
      kit.dispose();
    }
  });

  it('an arrowhead stands where its line runs across the view, never pointing at the viewer', () => {
    const view = new THREE.Vector3(...POINTS_VIEW).normalize();
    const angle = (dir: THREE.Vector3) => (Math.acos(Math.abs(dir.dot(view))) * 180) / Math.PI;
    for (const p of [base, { ...base, n: 1 }, { ...base, q1: -5e-6, q2: -5e-6 }]) {
      const { lines } = field3d(p);
      let bare = 0;
      for (const l of lines) {
        const head = headSpot(l, view);
        if (head) {
          expect(angle(head.dir)).toBeGreaterThan(34);
          expect(l.points).toContain(head.at);
          continue;
        }
        bare++;
        // Its middle part, where the head would stand, points at the viewer.
        const k = Math.floor(l.points.length / 2);
        const [a, b] = [l.points[k], l.points[k + 1]];
        if (a && b)
          expect(
            angle(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()),
          ).toBeLessThan(34);
      }
      expect(bare).toBeLessThan(0.12 * lines.length);
    }
  });

  it('any charges and any plates: finite, within the budget, freed', () => {
    const cases: Params[] = [
      { ...base, n: 1 },
      { ...base, n: 3, x3: 0.4, y3: 0 },
      { ...base, n: 3, x3: 0.1, y3: 0.1 },
      { ...base, n: 3, q1: 1e-5, q2: -1e-7, q3: 1e-5, x2: 0.5, y2: -0.5, x3: -0.5, y3: 0.5 },
      { ...base, q1: 0, q2: 0 },
      { ...base, mode: MODE.plates, U: 1000, d: 0.005 },
      { ...base, mode: MODE.plates, U: 1, d: 0.1 },
      { ...base, mode: MODE.plates, U: 0, d: 0.1 },
    ];
    for (const p of cases) {
      const at = JSON.stringify(p);
      const { kit, track, start } = testKit();
      buildFieldScene(kit, { model: field3d(p), texts, read: () => null });
      kit.scene.updateMatrixWorld(true);
      kit.scene.traverse((o) => {
        expect(
          o.matrixWorld.elements.every((v) => Number.isFinite(v)),
          at,
        ).toBe(true);
      });
      const stats = drawStats(kit.scene);
      expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });
});
