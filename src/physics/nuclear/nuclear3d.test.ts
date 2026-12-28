import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { openingView, overlap } from '../gas/openingView';
import { TABLE_21_1 } from './data';
import { randomDecay, remaining } from './decayModel';
import { useDecayStore } from './decay/store';
import {
  HALF_LIVES,
  SAMPLE,
  STEPS,
  decayOrder,
  lawLeft,
  lawTimes,
  nucleus3d,
  randomRun,
  runTimes,
  stepAt,
  stepsTo,
} from './nuclear3d';
import { radius } from './nucleusModel';
import { drawStats } from '@/ui/three/drawStats';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { GAP, NUCLEUS, SIDE, buildDecayScene, siteOf } from './decay/scene3d';
import { TREMBLE_FOR, buildNucleusScene } from './scene3d';

describe('nucleus 3D binding', () => {
  it('every nucleus of Bảng 21.1: A nucleons, exactly Z protons, the model’s radius', () => {
    for (const row of TABLE_21_1) {
      const n = nucleus3d(row.Z, row.A);
      expect(n.at).toHaveLength(row.A);
      expect(n.proton.filter(Boolean)).toHaveLength(row.Z);
      expect(n.R).toBe(radius(row.A));
      // Every nucleon inside the ball.
      for (const p of n.at) expect(Math.hypot(...p) + n.r).toBeLessThanOrEqual(n.R * (1 + 1e-12));
    }
    // R ∝ A^(1/3) with nucleons of one size: the same density for every nucleus.
    const r = TABLE_21_1.map((row) => nucleus3d(row.Z, row.A).r);
    for (const x of r) expect(x).toBeCloseTo(r[0] ?? NaN, 25);
  });
});

it('the nucleus is a ball about its centre: no side is empty', () => {
  for (const row of TABLE_21_1.filter((r) => r.A >= 40)) {
    const n = nucleus3d(row.Z, row.A);
    for (const axis of [0, 1, 2]) {
      const v = n.at.map((p) => p[axis] ?? NaN);
      expect(Math.abs(v.reduce((a, x) => a + x, 0) / row.A), row.symbol).toBeLessThan(0.03 * n.R);
      expect(Math.max(...v) + n.r, row.symbol).toBeGreaterThan(0.8 * n.R);
      expect(n.r - Math.min(...v), row.symbol).toBeGreaterThan(0.8 * n.R);
    }
  }
});

describe('decay 3D binding', () => {
  it('the law: round(200·2^(−t/T)) left; the random run is the 2D picture’s', () => {
    expect(lawLeft(0, 55)).toBe(SAMPLE);
    expect(lawLeft(110, 55)).toBe(50);
    expect(lawLeft(37, 55)).toBe(Math.round(SAMPLE * remaining(37, 55)));
    expect(randomRun(55, 23)).toEqual(randomDecay(200, 55, (5 * 55) / 50, 50, 23));
    expect(new Set(decayOrder(23)).size).toBe(SAMPLE);
  });

  it('a time past the graph’s five half-lives: the same run goes on to it', () => {
    // The lesson's own F-18 question: a day at T = 6600 s.
    const [t, T] = [86_400, 6600];
    const run = randomRun(T, 6, stepsTo(t, T));
    expect(run.slice(0, STEPS + 1)).toEqual(randomRun(T, 6));
    expect(stepAt(t, T)).toBe(130);
    expect(run[stepAt(t, T)]).toBeLessThan(run[STEPS] ?? 0);
    expect(stepsTo(T, T)).toBe(STEPS);
  });

  it('the run the lesson opens on scatters about the law: within 2 σ at every step', () => {
    const { T, seed } = useDecayStore.getState();
    randomRun(T, seed).forEach((left, k) => {
      const q = remaining((k * HALF_LIVES) / STEPS, 1);
      expect(Math.abs(left - SAMPLE * q)).toBeLessThanOrEqual(2 * Math.sqrt(SAMPLE * q * (1 - q)));
    });
  });
});

describe('names at the opening view', () => {
  /** The highest and the lowest place on the stage where these points are drawn. */
  const span = (view: ReturnType<typeof openingView>, points: [number, number, number][]) => {
    const ys = points.map((p) => view.px(...p).y);
    return { top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const ball = (r: number, [cx, cy, cz]: [number, number, number] = [0, 0, 0]) =>
    Array.from({ length: 400 }, (_, i): [number, number, number] => {
      const a = (i % 20) * (Math.PI / 10);
      const b = (Math.floor(i / 20) / 19 - 0.5) * Math.PI;
      const c = Math.cos(b);
      return [cx + r * c * Math.cos(a), cy + r * Math.sin(b), cz + r * c * Math.sin(a)];
    });

  it('the nucleus: its lines above the largest ball, that ball’s name under it', () => {
    const { kit } = testKit();
    const R = radius(238);
    const texts = ['Vàng (Au): A = 197 · 79 proton, 118 neutron', 'R = 6,98·10⁻¹⁵ m'];
    const scene = buildNucleusScene(kit, {
      nucleus: nucleus3d(79, 197),
      reference: { R, text: 'U (A = 238)' },
      texts,
    });
    const view = openingView(scene, DEFAULT_VIEW);
    const drawn = span(view, ball(R * 1e15));
    const names = view.names();
    expect(names).toHaveLength(3);
    names.forEach(([text, r], i) => {
      if (texts.includes(text)) expect(r.bottom, text).toBeLessThan(drawn.top);
      else expect(r.top, text).toBeGreaterThan(drawn.bottom);
      for (const [other, q] of names.slice(i + 1)) expect(overlap(r, q), other).toBe(false);
    });
    expect(drawn.bottom - drawn.top).toBeGreaterThan(150);
    kit.dispose();
  });

  it('the block of nuclei: the count above every one of them', () => {
    const { kit } = testKit();
    const scene = buildDecayScene(kit, {
      seed: 23,
      place: null,
      leftAt: () => 200,
      times: lawTimes(55),
      flash: 10,
      text: (n) => `Còn ${String(n)}`,
    });
    const view = openingView(scene, [0.36, 0.3, 1]);
    const at = Array.from({ length: SAMPLE }, (_, i) => siteOf(i));
    const drawn = span(
      view,
      at.flatMap((p) => ball(NUCLEUS, p)),
    );
    const [name] = view.names();
    expect(name?.[1].bottom).toBeLessThan(drawn.top);
    expect(drawn.bottom - drawn.top).toBeGreaterThan(130);
    kit.dispose();
  });
});

describe('nuclear 3D scenes', () => {
  it('the nucleus: Z protons and A − Z neutrons drawn; frees all', () => {
    const { kit, track, start } = testKit();
    const s = buildNucleusScene(kit, {
      nucleus: nucleus3d(79, 197),
      reference: { R: radius(238), text: 'U' },
      texts: ['Au'],
    }).state();
    expect(s).toMatchObject({ protons: 79, neutrons: 118 });
    expectAllFreed(kit, track, start);
  });

  it('one scene goes through the lesson’s time, forwards and back, with the 2D picture’s counts; frees all', () => {
    const { kit, track, start } = testKit();
    const T = 55;
    const run = randomRun(T, 23, stepsTo(9 * T, T));
    const scene = buildDecayScene(kit, {
      seed: 23,
      place: null,
      times: runTimes(run, T),
      flash: 0.25 * T,
      leftAt: (t) => run[stepAt(t, T)] ?? 0,
      text: (n) => String(n),
    });
    expect(scene.state()).toMatchObject({ left: SAMPLE, flying: 0 });
    // A step of the run is a tenth of a half-life.
    for (const [t, k] of [
      [71.4, 12],
      [71.5, 13],
      [5 * T, STEPS],
      [9 * T, 90],
      [0, 0],
    ] as const) {
      scene.setTime?.(t);
      expect(scene.state(), String(t)).toMatchObject({ left: run[k] });
      // The counter's needle stands at H/H₀ = N/N₀.
      expect(scene.state().needle, String(t)).toBeCloseTo((run[k] ?? NaN) / SAMPLE, 12);
      const live = kit.scene.getObjectByName('decay-left') as THREE.InstancedMesh;
      const gone = kit.scene.getObjectByName('decay-gone') as THREE.InstancedMesh;
      expect([live.count, gone.count]).toEqual([run[k], SAMPLE - (run[k] ?? 0)]);
    }
    expectAllFreed(kit, track, start);
  });

  it('each nucleus has its own moment: as many have passed theirs as the count says', () => {
    for (const T of [1e-9, 55, 1e15]) {
      const law = lawTimes(T);
      const run = randomRun(T, 6, stepsTo(20 * T, T));
      const random = runTimes(run, T);
      for (const list of [law, random])
        list.slice(1).forEach((t, k) => {
          expect(t).toBeGreaterThanOrEqual(list[k] ?? NaN);
        });
      // Between two steps of the run, so that no rounding of t decides.
      for (let k = 0; k < 200; k++) {
        const t = ((k + 0.5) * T) / 10;
        const passed = (list: number[]) => list.filter((x) => x <= t).length;
        expect(passed(law)).toBe(SAMPLE - lawLeft(t, T));
        expect(passed(random)).toBe(SAMPLE - (run[stepAt(t, T)] ?? 0));
      }
    }
  });

  it('the flash belongs to the nuclei that have just decayed, and stays inside the lead', () => {
    const { kit } = testKit();
    const T = 55;
    const times = lawTimes(T);
    const flash = 0.25 * T;
    const scene = buildDecayScene(kit, {
      seed: 6,
      place: null,
      leftAt: (t) => lawLeft(t, T),
      times,
      flash,
      text: String,
    });
    const sent = kit.scene.getObjectByName('decay-sent') as THREE.InstancedMesh;
    const wall = ((SIDE - 1) / 2) * GAP + NUCLEUS + 0.014;
    for (const t of [0, 3, 40, 110, 275, 900, 40]) {
      scene.setTime?.(t);
      const just = times.filter((x) => x <= t && t - x < flash).length;
      expect(scene.state().flying, String(t)).toBe(just);
      expect(sent.count).toBe(just);
      for (let k = 0; k < just; k++) {
        const e = Array.from(sent.instanceMatrix.array.slice(16 * k, 16 * k + 16));
        expect(e.every(Number.isFinite)).toBe(true);
        expect(e[12] ?? NaN).toBeGreaterThan(-wall - 1e-6);
        expect(e[14] ?? NaN).toBeGreaterThan(-wall - 1e-6);
      }
    }
    kit.dispose();
  });

  it('on the bench: in view, inside the budget, for the shortest and the longest half-life', () => {
    for (const T of [1e-9, 1e15]) {
      const { kit, track, start } = testKit();
      const scene = buildDecayScene(kit, {
        seed: 6,
        place: testPlace('workshop'),
        leftAt: (t) => lawLeft(t, T),
        times: lawTimes(T),
        flash: 0.25 * T,
        text: String,
      });
      scene.setTime?.(0.8 * T);
      expect(scene.state().flying).toBeGreaterThan(0);
      expect(
        placeFrameMetrics(scene.bounds, [0.36, 0.3, 1], NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT)
          .fits,
      ).toBe(true);
      const cost = drawStats(kit.scene);
      expect(cost.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(cost.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      scene.setTime?.(1000 * T);
      expect(scene.state()).toMatchObject({ left: 0, flying: 0 });
      expectAllFreed(kit, track, start);
    }
  });

  it('the nucleons lie side by side: hardly any runs into another; trembling keeps them whole', () => {
    for (const row of TABLE_21_1.filter((r) => r.A > 4)) {
      const n = nucleus3d(row.Z, row.A);
      const near = n.at.map((a, i) =>
        Math.min(
          ...n.at.map((b, j) =>
            i === j ? Infinity : Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
          ),
        ),
      );
      expect(near.reduce((x, y) => x + y, 0) / row.A / (2 * n.r), row.symbol).toBeGreaterThan(0.8);
    }
    const { kit, track, start } = testKit();
    let rests = 0;
    const scene = buildNucleusScene(kit, {
      nucleus: nucleus3d(92, 238),
      reference: { R: radius(238), text: 'U' },
      texts: ['U'],
      onRest: () => rests++,
    });
    const mesh = kit.scene.getObjectByName('nuc-protons') as THREE.InstancedMesh;
    const still = Array.from(mesh.instanceMatrix.array);
    for (let i = 0; i < 30; i++) scene.tick?.(1 / 30);
    expect(scene.state()).toMatchObject({ protons: 92, neutrons: 146 });
    expect(Array.from(mesh.instanceMatrix.array).every(Number.isFinite)).toBe(true);
    expect(Array.from(mesh.instanceMatrix.array)).not.toEqual(still);
    expect(rests).toBe(0);
    // It ends where it began, once: the view then asks for no more frames.
    for (let i = 0; i < 60 * TREMBLE_FOR; i++) scene.tick?.(1 / 30);
    expect(rests).toBe(1);
    // A tap wakes it for as long again; one in the middle of it changes nothing.
    const tap = () => scene.pick?.(new THREE.Raycaster());
    expect(tap()).toBeNull();
    for (let i = 0; i < 30; i++) scene.tick?.(1 / 30);
    const awake = Array.from(mesh.instanceMatrix.array);
    expect(awake).not.toEqual(still);
    tap();
    scene.tick?.(0);
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(awake);
    for (let i = 0; i < 60 * TREMBLE_FOR; i++) scene.tick?.(1 / 30);
    expect(rests).toBe(2);
    Array.from(mesh.instanceMatrix.array).forEach((x, k) => {
      expect(x).toBeCloseTo(still[k] ?? NaN, 5);
    });
    const cost = drawStats(kit.scene);
    expect(cost.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
    expect(cost.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
    expectAllFreed(kit, track, start);
  });
});
