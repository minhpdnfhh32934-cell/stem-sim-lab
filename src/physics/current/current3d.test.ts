import * as THREE from 'three';
import { jitter } from '../common/jitter';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { withReducedMotion } from '@/ui/three/testing';
import {
  NEWTON_STAGE_VIEWPORT,
  NEWTON_VIEW_INSETS,
  PLACE_BUDGET,
  placeFrameMetrics,
  testPlace,
} from '../view3d/placeTesting';
import { CurrentEngine, WR } from './engine';
import {
  ELECTRONS,
  MODEL_D,
  electronX,
  electronYZ,
  enlargement,
  ionSpots,
  slowdown,
  trailLength,
  trailed,
  wireLength,
} from './current3d';
import { WIRE_DEFAULTS, driftSpeed, wireInput } from './model';
import { electricCurrent } from './scenes';
import { BENCH, CURRENT_VIEW, THINNEST, buildCurrentScene } from './scene3d';

const d = WIRE_DEFAULTS.d;
const Lw = wireLength(d);
const texts = { I: 'I', v: 'v', S: 'S', scale: '80', reading: '5 A' };

describe('electric current 3D binding', () => {
  it('the electrons move back by the drift distance s (the 2D rule), inside the wire', () => {
    for (const s of [0, 1e-4, 0.0123, 7.9 * d]) {
      for (let k = 0; k < ELECTRONS; k++) {
        const x = electronX(k, s, Lw);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(Lw);
        const back = (((jitter(k, 1) * Lw - x - s) % Lw) + Lw) % Lw;
        expect(Math.min(back, Lw - back)).toBeLessThan(1e-12);
        expect(Math.hypot(...electronYZ(k, d / 2))).toBeLessThanOrEqual(0.76 * (d / 2) + 1e-15);
      }
    }
  });
});

describe('the enlarged piece', () => {
  it('keeps its ions inside the wire, apart from each other', () => {
    const spots = ionSpots(Lw, d / 2);
    expect(spots).toHaveLength(98);
    spots.forEach(([x, y, z], i) => {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(Lw);
      expect(Math.hypot(y, z)).toBeLessThan(0.7 * (d / 2));
      for (const q of spots.slice(i + 1))
        expect(Math.hypot(x - q[0], y - q[1], z - q[2])).toBeGreaterThan(0.25 * (d / 2));
    });
  });

  it('is drawn at the real drift speed, slower only when nobody could follow it', () => {
    expect(slowdown(driftSpeed(WIRE_DEFAULTS), Lw)).toBe(1);
    for (const I of [0.1, 5, 20])
      for (const dia of [1e-4, 2e-3, 5e-3])
        for (const n of [1e27, 8.45e28, 2e29]) {
          const v = driftSpeed({ I, d: dia, n, dt: 1 });
          const slow = slowdown(v, wireLength(dia));
          expect(Number.isInteger(Math.log10(slow))).toBe(true);
          expect(v / wireLength(dia) / slow).toBeLessThanOrEqual(0.4 * (1 + 1e-6));
          // Never slower than it has to be.
          if (slow > 1) expect(v / wireLength(dia) / slow).toBeGreaterThan(0.04 * (1 - 1e-6));
        }
  });
});

describe('the trails', () => {
  it('lie on the way the electron came, inside the piece, none before it has moved', () => {
    for (const j of trailed(d / 2))
      for (const s of [0, 1e-5, 1e-3, 7.9 * d]) {
        const x = electronX(j, s, Lw);
        const long = trailLength(x, s, 1e-3, Lw);
        expect(long).toBeGreaterThanOrEqual(0);
        expect(long).toBeLessThanOrEqual(Math.min(s, 5e-3));
        expect(x + long).toBeLessThanOrEqual(Lw);
        // Its far end is where the electron was: the same rule, that much earlier.
        if (long > 0 && x + long < Lw) expect(electronX(j, s - long, Lw)).toBeCloseTo(x + long, 12);
      }
  });
});

describe('electric current 3D scene', () => {
  it('reads the engine’s s (v·t), moves without rebuilding, frees all', () => {
    const { kit, track, start } = testKit();
    const p = { ...electricCurrent.defaults };
    const engine = new CurrentEngine();
    engine.reset(p);
    const state = new Float64Array(engine.stateSize);
    const scene = buildCurrentScene(kit, {
      d,
      I: WIRE_DEFAULTS.I,
      v: driftSpeed(wireInput(p)),
      slow: 1,
      texts,
      locale: 'vi',
      place: testPlace('workshop'),
      read: () => state,
    });
    for (let i = 0; i < 600; i++) engine.step();
    engine.readState(state);
    scene.tick?.(1 / 60);
    const s = scene.state();
    expect(s.s).toBe(state[WR.s]);
    expect(s.s).toBeCloseTo(driftSpeed(wireInput(p)) * engine.time(), 15);
    expect(s.firstX).toBe(electronX(0, s.s, Lw));
    expect(s.electrons).toBe(ELECTRONS);
    // The trails: the way of the last 5 s, no longer.
    expect(s.trail).toBeCloseTo(5 * driftSpeed(wireInput(p)), 12);
    // The pointer of the ammeter stands at the current of the lesson.
    expect(s.ammeter).toBe(WIRE_DEFAULTS.I);
    expectAllFreed(kit, track, start);
  });

  /** The scene of a wire of diameter `dia`, its electrons where the drift `s` has brought them. */
  const open = (dia: number, s = () => 0) => {
    const t = testKit();
    const scene = buildCurrentScene(t.kit, {
      d: dia,
      I: 5,
      v: 1e-4,
      slow: 1,
      texts,
      locale: 'vi',
      place: null,
      read: () => new Float64Array([s(), 0, 0]),
    });
    t.kit.scene.updateMatrixWorld(true);
    return { ...t, scene };
  };

  it('S is the whole cross-section of the copper: its diameter is the enlarged d', () => {
    const { kit } = open(d);
    const section = new THREE.Box3().setFromObject(
      kit.scene.getObjectByName('cur-section') ?? kit.scene,
    );
    expect(section.max.y - section.min.y).toBeCloseTo(MODEL_D, 9);
    kit.dispose();
  });

  it('the zoom lines start at the two ends of the piece that is enlarged', () => {
    for (const dia of [1e-4, 2e-3, 5e-3]) {
      const { kit } = open(dia);
      const ends: number[] = [];
      const at = new THREE.Vector3();
      kit.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
        const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          at.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
          // Just above the wire between the posts, away from them.
          if (Math.hypot(at.y - BENCH - 0.0452, at.z - 0.17) < 0.0012 && Math.abs(at.x) < 0.1)
            ends.push(at.x);
        }
      });
      // Four diameters of the wire as it is drawn: never thinner than one can see.
      const half = 2 * Math.max(dia, THINNEST);
      expect(ends.length, String(dia)).toBeGreaterThan(0);
      for (const x of ends) expect(Math.abs(Math.abs(x) - half), String(dia)).toBeLessThan(0.001);
      kit.dispose();
    }
  });

  it('less motion asked for while the picture is open: the trembling stops, the drift goes on', () => {
    let s = 0;
    const { kit, scene } = open(d, () => s);
    const matrices = (name: string) =>
      Array.from((kit.scene.getObjectByName(name) as THREE.InstancedMesh).instanceMatrix.array);
    const rest = matrices('cur-ions');
    scene.tick?.(0.4);
    const trembling = matrices('cur-ions');
    expect(trembling).not.toEqual(rest);
    const restore = withReducedMotion();
    try {
      scene.tick?.(0.4);
      const [ions, electrons] = [matrices('cur-ions'), matrices('cur-electrons')];
      scene.tick?.(0.4);
      expect(matrices('cur-ions')).toEqual(ions);
      expect(ions).not.toEqual(trembling);
      expect(matrices('cur-electrons')).toEqual(electrons);
      s = 1e-3;
      scene.tick?.(0.4);
      expect(matrices('cur-electrons')).not.toEqual(electrons);
    } finally {
      restore();
    }
    scene.tick?.(0.4);
    expect(matrices('cur-ions')).not.toEqual(rest);
    kit.dispose();
  });

  it('any wire stands on the bench, in view, within the budget', () => {
    for (const dia of [1e-4, 2e-3, 5e-3])
      for (const I of [0.1, 20]) {
        const at = `${String(dia)} ${String(I)}`;
        const { kit, track, start } = testKit();
        const scene = buildCurrentScene(kit, {
          d: dia,
          I,
          v: 0.02,
          slow: 1000,
          texts,
          locale: 'en',
          place: I === 20 ? testPlace('workshop') : null,
          read: () => new Float64Array([1.2345, 1, 1]),
        });
        scene.tick?.(1 / 60);
        expect(enlargement(dia) * dia, at).toBeCloseTo(MODEL_D, 12);
        kit.scene.updateMatrixWorld(true);
        kit.scene.traverse((o) => {
          expect(
            o.matrixWorld.elements.every((v) => Number.isFinite(v)),
            at,
          ).toBe(true);
        });
        expect(
          placeFrameMetrics(scene.bounds, CURRENT_VIEW, NEWTON_VIEW_INSETS, NEWTON_STAGE_VIEWPORT)
            .fits,
          at,
        ).toBe(true);
        const stats = drawStats(kit.scene);
        expect(stats.calls, at).toBeLessThanOrEqual(PLACE_BUDGET.calls);
        expect(stats.triangles, at).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
        expectAllFreed(kit, track, start);
      }
  });
});
