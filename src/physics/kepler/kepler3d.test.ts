import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { drawStats } from '@/ui/three/drawStats';
import { PLACE_BUDGET } from '../view3d/placeTesting';
import { drawn, meet } from '../field/testing';
import { crosses, openingView, overlap } from '../gas/openingView';
import { KE } from './engine';
import { slices, sliceAt, sliceShare, toWorld, velocityScale } from './kepler3d';
import { arc, orbit, perihelion, sectorArea, stateAt } from './model';
import { buildKeplerScene } from './scene3d';
import { keplerOrbit } from './scenes';

const texts = { sun: 'Mặt Trời', planet: 'Hành tinh' };

function buffer(o: ReturnType<typeof orbit>, t: number) {
  const s = stateAt(o, t);
  const b = new Float64Array(7);
  b[KE.x] = s.x;
  b[KE.y] = s.y;
  b[KE.vx] = s.vx;
  b[KE.vy] = s.vy;
  return b;
}

describe('Kepler 3D', () => {
  it('N slices of equal area, each the model’s arc over T/N', () => {
    for (const p of [
      { e: 0.5, T: 12, N: 6 },
      { e: 0.9, T: 5, N: 8 },
      { e: 0, T: 3, N: 4 },
    ]) {
      const o = orbit(p);
      const sl = slices(o);
      expect(sl).toHaveLength(o.N);
      sl.forEach((pts, k) => {
        const first = pts[0];
        const s0 = stateAt(o, (k * o.T) / o.N);
        expect(first?.x).toBeCloseTo(s0.x, 12);
        expect(first?.y).toBeCloseTo(s0.y, 12);
      });
      const areas = sl.map((_, k) => sectorArea(o, (k * o.T) / o.N, ((k + 1) * o.T) / o.N, 400));
      for (const a of areas) expect(a).toBeCloseTo(areas[0] ?? 0, 6);
    }
  });

  it('the slice being swept, and again one period later', () => {
    const o = orbit({ e: 0.5, T: 12, N: 6 });
    expect(sliceAt(o, 0)).toBe(0);
    expect(sliceAt(o, 1.99)).toBe(0);
    expect(sliceAt(o, 2.01)).toBe(1);
    expect(sliceAt(o, 11.99)).toBe(5);
    expect(sliceAt(o, 12 + 5)).toBe(2);
  });

  it('the share of the present slice swept at time t', () => {
    const o = orbit({ e: 0.5, T: 12, N: 6 });
    expect(sliceShare(o, 0)).toBe(0);
    expect(sliceShare(o, 3)).toBeCloseTo(0.5, 12);
    expect(sliceShare(o, 12 + 9.5)).toBeCloseTo(0.75, 12);
  });

  it('the planet where the engine is; the filled part ends at it; frees all', () => {
    const o = orbit({ e: 0.6, T: 10, N: 5 });
    const { kit, track, start } = testKit();
    let t = 0.5;
    const sc = buildKeplerScene(kit, { o, texts, read: () => buffer(o, t) });
    for (t of [0, 0.5, 3.3, 7.9, 9.99, 13.3]) {
      sc.setTime?.(t);
      const m = stateAt(o, t);
      expect(sc.state().at).toEqual(toWorld(m.x, m.y));
      expect(sc.state().slice).toBe(sliceAt(o, t));
      // Swept so far: the share of the time, of one slice's area (Kepler II), nothing ahead of it.
      const k = Math.floor((t * o.N) / o.T);
      const area = sectorArea(o, (k * o.T) / o.N, t, 400);
      expect(sc.state().swept, `t = ${String(t)}`).toBeCloseTo(area, 3);
      const marked = (i: number) => {
        const fan = kit.scene.getObjectByName(`kepler-slice-${String(i)}`) as THREE.Mesh;
        return (fan.material as THREE.Material).opacity > 0.2;
      };
      for (let i = 0; i < o.N; i++) expect(marked(i)).toBe(i < k % o.N);
      expect(sc.state().arrow).toEqual(toWorld(m.vx * velocityScale(o), m.vy * velocityScale(o)));
    }
    expectAllFreed(kit, track, start);
  });

  it('the planet turns about its own tilted pole, which keeps pointing the same way', () => {
    const o = orbit({ e: 0.5, T: 4, N: 12 });
    const { kit } = testKit();
    let t = 0;
    const sc = buildKeplerScene(kit, { o, texts, read: () => buffer(o, t), readTime: () => t });
    const planet = kit.scene.getObjectByName('kepler-planet') as THREE.Object3D;
    const pole = () => new THREE.Vector3(0, 1, 0).applyQuaternion(planet.quaternion);
    const first = pole();
    expect(first.y).toBeLessThan(0.95);
    for (t = 0.1; t < 4; t += 0.37) {
      sc.tick?.(1 / 60);
      expect(pole().distanceTo(first), `t = ${String(t)}`).toBeLessThan(1e-9);
    }
    kit.dispose();
  });

  it('the sector, the trail and the spin go by the time of the planet’s own frame', () => {
    const o = orbit({ e: 0.5, T: 4, N: 12 });
    const { kit } = testKit();
    let t = 0.35;
    const sc = buildKeplerScene(kit, {
      o,
      texts,
      read: () => buffer(o, t),
      readTime: () => t,
    });
    const orbitLine = kit.scene.getObjectByName('kepler-orbit') as THREE.Mesh;
    const trail = (orbitLine.material as THREE.ShaderMaterial).uniforms.now;
    const spin = () => kit.scene.getObjectByName('kepler-planet')?.rotation.y ?? NaN;
    const check = () => {
      expect(sc.state().slice).toBe(sliceAt(o, t));
      const from = (sliceAt(o, t) * o.T) / o.N;
      expect(sc.state().swept, `t = ${String(t)}`).toBeCloseTo(sectorArea(o, from, t, 400), 3);
      expect(trail?.value).toBeCloseTo(t / o.T, 12);
      expect(spin()).toBeCloseTo((2 * Math.PI * 9 * t) / o.T, 9);
    };
    // The page's clock is up to 0.1 s behind the picture.
    sc.setTime?.(0.25);
    check();
    for (t of [0.4, 0.66, 0.68]) {
      sc.tick?.(1 / 60);
      check();
    }
    kit.dispose();
  });

  it('hangs in its own dark space; the Sun and the planet never touch; in budget', () => {
    for (const p of [
      { e: 0, T: 4, N: 2 },
      { e: 0.5, T: 12, N: 6 },
      { e: 0.9, T: 60, N: 12 },
    ]) {
      const o = orbit(p);
      const { kit, track, start } = testKit();
      const sc = buildKeplerScene(kit, { o, texts, read: () => buffer(o, 0) });
      expect(kit.scene.userData.customBackdrop).toBe(true);
      sc.setTime?.(0);
      const radius = (name: string) => kit.scene.getObjectByName(name)?.scale.x ?? NaN;
      expect(radius('kepler-sun') + radius('kepler-planet')).toBeLessThan(perihelion(o));
      const stats = drawStats(kit.scene);
      expect(stats.calls).toBeLessThanOrEqual(PLACE_BUDGET.calls);
      expect(stats.triangles).toBeLessThanOrEqual(PLACE_BUDGET.triangles);
      expectAllFreed(kit, track, start);
    }
  });

  it('names the Sun, the planet and v⃗, clear of each other and of the arrow', () => {
    for (const e of [0, 0.5, 0.8]) {
      const o = orbit({ e, T: 12, N: 6 });
      const { kit } = testKit();
      let t = 0;
      const sc = buildKeplerScene(kit, { o, texts, read: () => buffer(o, t) });
      const view = openingView(sc, [0.15, 1, 1]);
      const arrow = kit.scene.getObjectByName('kepler-velocity')?.position ?? { x: NaN, z: NaN };
      const planet = kit.scene.getObjectByName('kepler-planet')?.scale.x ?? NaN;
      for (t = 0; t < 12; t += 0.5) {
        sc.setTime?.(t);
        const at = `e = ${String(e)}, t = ${String(t)}`;
        const { at: p, arrow: v } = sc.state();
        // The arrow is drawn at its length from the edge of the globe on.
        const tail: typeof p = [arrow.x, 0, arrow.z];
        expect(Math.hypot(tail[0] - p[0], tail[2] - p[2]), at).toBeCloseTo(planet, 9);
        expect((tail[0] - p[0]) * v[2] - (tail[2] - p[2]) * v[0], at).toBeCloseTo(0, 9);
        const names = view.names();
        expect(names.map(([n]) => n)).toEqual(['Mặt Trời', 'Hành tinh', 'v']);
        for (const [i, [text, r]] of names.entries()) {
          const [from, to] = [view.px(...p), view.px(tail[0] + v[0], 0, tail[2] + v[2])];
          expect(crosses(from, to, r), `${text} on the arrow, ${at}`).toBe(false);
          expect(
            r.top > 60 && r.bottom < 370 && r.left > 0 && r.right < 808,
            `${text}, ${at}`,
          ).toBe(true);
          for (const [other, q] of names.slice(i + 1))
            expect(overlap(r, q), `${text} on ${other}, ${at}`).toBe(false);
        }
      }
      kit.dispose();
    }
  });
});

describe('Kepler in 2D', () => {
  const p = { e: 0.5, N: 6, T: 12 };
  const o = orbit(p);

  it('fills the present sector up to the planet only; the Sun and the planet have their names', () => {
    for (let t = 0; t < 12; t += 0.7) {
      const { marks, texts: written, cam } = drawn(keplerOrbit, p, buffer(o, t), { time: t });
      const s = stateAt(o, t);
      const planet = cam.toScreen(s.x, s.y);
      const sun = cam.toScreen(0, 0);
      const filled = marks.filter((m) => m.op === 'fill' && m.color === 'accent');
      expect(filled).toHaveLength(1);
      const swept = arc(o, Math.floor(t / 2) * 2, t, 48).map((q) => cam.toScreen(q.x, q.y));
      const xs = [sun.sx, planet.sx, ...swept.map((q) => q.sx)];
      expect(filled[0]?.x0, `t = ${String(t)}`).toBeCloseTo(Math.min(...xs), 6);
      expect(filled[0]?.x1, `t = ${String(t)}`).toBeCloseTo(Math.max(...xs), 6);
      const name = (text: string) => written.find((m) => m.text === text);
      const [a, b] = [name('Mặt Trời'), name('Hành tinh')];
      if (!a || !b) throw new Error('a name is missing');
      expect(meet(a, b)).toBe(false);
      for (const v of marks.filter((m) => m.op === 'stroke' && m.color === 'velocity'))
        expect(meet(v, b)).toBe(false);
    }
    expect(keplerOrbit.axisUnit).toBe('a');
  });

  it('draws v⃗ three times as long at perihelion as at aphelion, only when it is switched on', () => {
    const length = (t: number, vectors = true) => {
      const { marks } = drawn(keplerOrbit, p, buffer(o, t), { time: t, vectors });
      const v = marks.filter((m) => m.color === 'velocity' && m.op !== 'text' && m.x1 - m.x0 < 20);
      return Math.max(0, ...v.map((m) => m.y1)) - Math.min(...v.map((m) => m.y0), Infinity);
    };
    expect(length(0) / length(6)).toBeCloseTo(3, 1);
    expect(length(0, false)).toBe(-Infinity);
  });
});
