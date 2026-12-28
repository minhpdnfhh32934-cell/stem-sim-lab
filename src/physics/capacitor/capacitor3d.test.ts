import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { BENCH } from '../magnetic/apparatus';
import { METER } from '../view3d/electricBench';
import { standingView } from '../magnetic/standingView';
import { CHARGE_TIME, CP, CapacitorEngine } from './engine';
import {
  BOARD,
  DOTS_MAX,
  GAP,
  PITCH,
  RING,
  SIDE,
  TERMINAL,
  TURN,
  capLayout,
  circuit3d,
  dotsOn,
  terminals,
  type P2,
} from './capacitor3d';
import { MODE, bankInput, parts, type Bank } from './model';
import { capacitor, sourceU } from './scenes';
import { CAPACITOR_VIEW, buildCapacitorScene, type CapacitorTexts } from './scene3d';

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
    // The enlarged plates grow with √C: 2, 3, 4 µF from left to right.
    const caps = capLayout(b);
    expect(caps.map((c) => c.x)).toEqual([...caps.map((c) => c.x)].sort((x, y) => x - y));
    expect(caps.map((c) => c.side)).toEqual([...caps.map((c) => c.side)].sort((x, y) => x - y));
  });
});

describe('the enlarged plates', () => {
  it('always show an open gap between them, inside their ring', () => {
    const turn = Math.abs(TURN);
    // Seen from the front: how wide the larger plate looks, and how far apart the two stand.
    const [wide, apart] = [SIDE * Math.sin(turn), GAP * Math.cos(turn)];
    expect(apart - wide).toBeGreaterThan(0.2 * apart);
    expect(Math.hypot((apart + wide) / 2, SIDE / 2)).toBeLessThan(0.85 * RING);
    const sides = [MODE.single, MODE.parallel].flatMap((mode) =>
      capLayout(bankInput({ ...capacitor.defaults, mode })).map((c) => c.side),
    );
    expect(Math.max(...sides)).toBeCloseTo(SIDE, 12);
  });
});

describe('capacitor 3D circuit', () => {
  it('no wire crosses a gap, every plate has one, and the source closes the circuit', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const count of [2, 3]) {
        const b = bankInput({ ...capacitor.defaults, mode, count });
        const { wires, input } = circuit3d(b);
        const ends = terminals(b);
        const key = (p: P2) => p.map((v) => v.toFixed(6)).join();
        // Wires that share a point are one conductor.
        const nodes: Set<string>[] = [];
        for (const w of wires) {
          const node = new Set(w.points.map(key));
          for (const other of [...nodes])
            if ([...node].some((k) => other.has(k))) {
              other.forEach((k) => node.add(k));
              nodes.splice(nodes.indexOf(other), 1);
            }
          nodes.push(node);
        }
        const nodeOf = (p: P2) => nodes.findIndex((n) => n.has(key(p)));
        const left = ends.map(([l]) => nodeOf(l));
        const right = ends.map(([, r]) => nodeOf(r));
        const [plus, minus] = [nodeOf(input.plus), nodeOf(input.minus)];
        expect([plus, minus, ...left, ...right]).not.toContain(-1);
        expect(plus).not.toBe(minus);
        if (mode === MODE.parallel) {
          expect(new Set(left)).toEqual(new Set([plus]));
          expect(new Set(right)).toEqual(new Set([minus]));
          expect(nodes).toHaveLength(2);
        } else {
          // One way through: + → C₁ → C₂ → … → −, no two conductors the same.
          expect([plus, ...right]).toEqual([...left, minus]);
          expect(nodes).toHaveLength(ends.length + 1);
        }
        // No wire runs between the two terminals of a component, where the capacitor stands.
        for (const { points } of wires)
          for (let i = 1; i < points.length; i++) {
            const [a, z] = [points[i - 1], points[i]];
            if (!a || !z) continue;
            for (let f = 0; f <= 1; f += 0.01) {
              const [x, y] = [a[0] + f * (z[0] - a[0]), a[1] + f * (z[1] - a[1])];
              for (const c of capLayout(b))
                if (Math.abs(y - BOARD.part) < 0.03)
                  expect(Math.abs(x - c.x)).toBeGreaterThan(TERMINAL - 1e-9);
            }
          }
      }
  });
});

const textsOf = (bank: Bank): CapacitorTexts => ({
  names: ['C₁', 'C₂', 'C₃'],
  printed: bank.caps.map(() => ['2 µF', '200 V']),
  source: (s) => String(sourceU(s, bank)),
  meter: (i, U) => `U${String(i + 1)} = ${String(U)}`,
});

describe('capacitor 3D scene', () => {
  it('counts the dots from the engine’s state, frees all', () => {
    const { kit, track, start } = testKit();
    const p = { ...capacitor.defaults, mode: MODE.parallel };
    let state: Float64Array | null = null;
    const bank = bankInput(p);
    const scene = buildCapacitorScene(kit, {
      bank,
      texts: textsOf(bank),
      locale: 'vi',
      place: testPlace('workshop'),
      read: () => state,
    });
    expect(scene.state().dots).toEqual([0, 0, 0]);
    expect(scene.state().lines).toBe(0);
    // The supply's display has the present voltage, as in 2D: 0 V on empty plates, then U; every
    // voltmeter shows its own capacitor's.
    const names = () => tags.map((t) => t.element.textContent);
    const tags = kit.scene.children.filter((o) => o instanceof CSS2DObject);
    expect(scene.state().source).toBe('0');
    expect(names()).toContain('U1 = 0');
    state = charged(p);
    scene.tick?.(1 / 60);
    expect(scene.state().dots).toEqual([18, 27, 36]);
    // One field line for 9 signs: 2, 3 and 4 of them, as the charges.
    expect(scene.state().lines).toBe(2 + 3 + 4);
    expect(scene.state().source).toBe(String(bank.U));
    expect(scene.state().meters).toEqual([bank.U, bank.U, bank.U]);
    expect(names()).toContain(`U2 = ${String(bank.U)}`);
    expectAllFreed(kit, track, start);
  });

  it('a capacitance the lesson refuses (C ≤ 0) builds too, with nothing charged', () => {
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const C1 of [-1e-6, 0]) {
        const p = { ...capacitor.defaults, mode, C1 };
        const at = JSON.stringify(p);
        const bank = bankInput(p);
        for (const { side } of capLayout(bank)) expect(side, at).toBeGreaterThan(0);
        const { kit, track, start } = testKit();
        const scene = buildCapacitorScene(kit, {
          bank,
          texts: textsOf(bank),
          locale: 'vi',
          place: null,
          read: () => charged(p),
        });
        kit.scene.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const at3 = (o.geometry as THREE.BufferGeometry).getAttribute('position').array;
          expect(at3.every(Number.isFinite), at).toBe(true);
        });
        expect(scene.state().dots.every((n) => n === 0) && scene.state().lines === 0, at).toBe(
          true,
        );
        expectAllFreed(kit, track, start);
      }
  });

  it('every bank stands on the bench, in view, within the budget', () => {
    const extremes = [
      {},
      { C1: 1e-7, C2: 1e-4, C3: 1e-4, U: 500 },
      { C1: 1e-4, C2: 1e-7, C3: 1e-7, U: 1, Umax: 1000 },
    ];
    for (const mode of [MODE.single, MODE.series, MODE.parallel])
      for (const count of [2, 3])
        for (const extreme of extremes) {
          const p = { ...capacitor.defaults, ...extreme, mode, count };
          const at = JSON.stringify(p);
          const bank = bankInput(p);
          const state = charged(p);
          const { kit, track, start } = testKit();
          const scene = buildCapacitorScene(kit, {
            bank,
            texts: textsOf(bank),
            locale: 'en',
            place: count === 2 ? null : testPlace('workshop'),
            read: () => state,
          });
          kit.scene.updateMatrixWorld(true);
          kit.scene.traverse((o) => {
            expect(
              o.matrixWorld.elements.every((v) => Number.isFinite(v)),
              at,
            ).toBe(true);
          });
          // Each reading stands below its meter's terminals, each ring on the board, off the next.
          const view = standingView(scene, CAPACITOR_VIEW);
          capLayout(bank).forEach(({ x }, i) => {
            const reading = view
              .names()
              .find(([t]) => t === textsOf(bank).meter(i, state[CP.U1 + i] ?? 0));
            const socket = view.px(x, BENCH + BOARD.meter + 0.03, METER.d);
            expect(reading?.[1].top, at).toBeGreaterThan(socket.y + 6);
          });
          expect(2 * RING, at).toBeLessThan(PITCH);
          expect(BOARD.zoom + RING, at).toBeLessThan(BOARD.top);
          // The pointers read what the engine has.
          expect(scene.state().meters, at).toEqual(bank.caps.map((_, i) => state[CP.U1 + i]));
          expect(
            placeFrameMetrics(
              scene.bounds,
              CAPACITOR_VIEW,
              NEWTON_VIEW_INSETS,
              NEWTON_STAGE_VIEWPORT,
            ).fits,
            at,
          ).toBe(true);
          const stats = drawStats(kit.scene);
          expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
          expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
          expectAllFreed(kit, track, start);
        }
  });
});
