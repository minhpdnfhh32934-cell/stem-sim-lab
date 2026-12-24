import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { CHARGE_TIME, CapacitorEngine } from './engine';
import { DOTS_MAX, GAP, SOURCE_GAP, capLayout, circuit3d, dotsOn } from './capacitor3d';
import { MODE, bankInput, parts } from './model';
import { capacitor, sourceU } from './scenes';
import { buildCapacitorScene } from './scene3d';

const charged = (p: Record<string, number>) => {
  const e = new CapacitorEngine();
  e.reset(p);
  for (let i = 0; i < Math.ceil(CHARGE_TIME * 60) + 1; i++) e.step();
  const s = new Float64Array(e.stateSize);
  e.readState(s);
  return s;
};

describe('capacitor 3D binding', () => {
  it('series (p. 86): the same charge on 2, 3, 4 µF, so the same dots on each', () => {
    const p = { ...capacitor.defaults };
    const b = bankInput(p);
    expect(b.mode).toBe(MODE.series);
    expect(dotsOn(b, charged(p))).toEqual([DOTS_MAX, DOTS_MAX, DOTS_MAX]);
    expect(dotsOn(b, null)).toEqual([0, 0, 0]);
  });

  it('parallel: q = CU, dots in the ratio 2 : 3 : 4 of the model’s charges', () => {
    const p = { ...capacitor.defaults, mode: MODE.parallel };
    const b = bankInput(p);
    const Q = parts(b).map((x) => x.Q);
    const qMax = Math.max(...Q);
    expect(dotsOn(b, charged(p))).toEqual(Q.map((q) => Math.round((DOTS_MAX * q) / qMax)));
    expect(dotsOn(b, charged(p))).toEqual([18, 27, 36]);
    // Side by side along z; a series chain lies along x.
    expect(capLayout(b).map((c) => c.center[0])).toEqual([0, 0, 0]);
  });
});

describe('capacitor 3D circuit', () => {
  it('no wire crosses a gap, every plate has one, and the source closes the circuit', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const count of [2, 3]) {
        const b = bankInput({ ...capacitor.defaults, mode, count });
        const caps = capLayout(b);
        const { wires, source } = circuit3d(b);
        const gaps = [
          ...caps.map((c) => ({ at: c.center, half: GAP / 2 })),
          { at: source, half: SOURCE_GAP / 2 },
        ];
        const ends = wires.flat().map((v) => v.map((x) => x.toFixed(6)).join());
        for (const { at, half } of gaps) {
          for (const w of wires)
            for (let i = 1; i < w.length; i++) {
              const [a, z] = [w[i - 1] ?? at, w[i] ?? at];
              // Sample the piece: never inside the gap, on its axis.
              for (let f = 0; f <= 1; f += 0.01) {
                const v = a.map((x, k) => x + f * ((z[k] ?? 0) - x));
                const off = Math.hypot((v[1] ?? 0) - at[1], (v[2] ?? 0) - at[2]);
                if (off < 0.3) expect(Math.abs((v[0] ?? 0) - at[0])).toBeGreaterThan(half - 1e-9);
              }
            }
          // A wire ends on the outer face of both plates.
          for (const side of [-1, 1])
            expect(ends).toContain(
              [at[0] + side * half, at[1], at[2]].map((x) => x.toFixed(6)).join(),
            );
        }
      }
  });
});

describe('capacitor 3D scene', () => {
  it('counts the dots from the engine’s state, frees all', () => {
    const { kit, track, start } = testKit();
    const p = { ...capacitor.defaults, mode: MODE.parallel };
    let state: Float64Array | null = null;
    const scene = buildCapacitorScene(kit, {
      bank: bankInput(p),
      names: ['C₁', 'C₂', 'C₃'],
      source: (s) => String(sourceU(s, bankInput(p))),
      read: () => state,
    });
    expect(scene.state().dots).toEqual([0, 0, 0]);
    // The source is named with its present voltage, as in 2D: 0 V on empty plates, then U.
    const names = () => tags.map((t) => t.element.textContent);
    const tags = kit.scene.children.filter((o) => o instanceof CSS2DObject);
    expect(names()).toContain('0');
    state = charged(p);
    scene.tick?.(1 / 60);
    expect(scene.state().dots).toEqual([18, 27, 36]);
    expect(names()).toContain(String(bankInput(p).U));
    expectAllFreed(kit, track, start);
  });
});
