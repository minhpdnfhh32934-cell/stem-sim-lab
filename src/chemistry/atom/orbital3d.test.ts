import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { orbitalById, psi, radiusContaining, REAL_ORBITALS } from './hydrogen';
import { inPlane, sampleCloud, sampleSlice } from './orbital3d';
import { measured, orbitalClock } from './orbitalClock';
import { buildOrbitalScene } from './orbitalScene3d';
import { showOrbital, useOrbitalStore } from './orbitalStore';
import { orbitals } from './modules';

const r = (c: ReturnType<typeof sampleCloud>, i: number) =>
  Math.hypot(c.points[3 * i] ?? 0, c.points[3 * i + 1] ?? 0, c.points[3 * i + 2] ?? 0);

describe('orbital 3D cloud', () => {
  it('follows |ψ|²: about 90 % of the points inside the radius holding 90 % (1s, 2p_z, 3d_z²)', () => {
    for (const [n, id] of [
      [1, 's'],
      [2, 'pz'],
      [3, 'dz2'],
    ] as const) {
      const o = orbitalById(id);
      const c = sampleCloud(n, o, 4000);
      expect(c.count).toBe(4000);
      const r90 = radiusContaining(n, o.l, 0.9);
      let inside = 0;
      for (let i = 0; i < c.count; i++) if (r(c, i) <= r90) inside++;
      // 4000 draws: the share's standard error is 0,005; the cube holds 99 % of the probability.
      expect(Math.abs(inside / c.count - 0.9 / 0.99)).toBeLessThan(0.025);
    }
  });

  it('2p_z: a nodal plane z = 0, ψ > 0 above it and < 0 below; each point keeps the sign of ψ', () => {
    const o = orbitalById('pz');
    const c = sampleCloud(2, o, 4000);
    let near = 0;
    for (let i = 0; i < c.count; i++) {
      const [x, y, z] = [c.points[3 * i] ?? 0, c.points[3 * i + 1] ?? 0, c.points[3 * i + 2] ?? 0];
      expect(c.signs[i]).toBe(psi(2, o, x, y, z) >= 0 ? 1 : -1);
      expect(c.signs[i]).toBe(z >= 0 ? 1 : -1);
      if (Math.abs(z) < 0.02 * c.extent) near++;
    }
    expect(near / c.count).toBeLessThan(0.01);
  });

  it('the same orbital always gives the same picture', () => {
    const o = orbitalById('dxy');
    expect(sampleCloud(3, o, 500).points).toEqual(sampleCloud(3, o, 500).points);
  });
});

describe('the story of the measurements (#495)', () => {
  it('the dots of the 2D slice follow |ψ|² in its plane and keep the sign of ψ', () => {
    for (const [n, id] of [
      [1, 's'],
      [2, 'pz'],
      [3, 'dxy'],
    ] as const) {
      const o = orbitalById(id);
      const extent = radiusContaining(n, o.l, 0.99) * 1.05;
      const c = sampleSlice(n, o, 3000, extent);
      expect(c.count).toBe(3000);
      // The share inside a square, against the integral of |ψ|² over the same squares.
      const integral = (side: number) => {
        let sum = 0;
        const g = 200;
        for (let i = 0; i < g; i++)
          for (let j = 0; j < g; j++)
            sum +=
              psi(
                n,
                o,
                ...inPlane(o, ((2 * i + 1) / g - 1) * side, ((2 * j + 1) / g - 1) * side),
              ) ** 2;
        return sum * ((2 * side) / g) ** 2;
      };
      let inside = 0;
      for (let k = 0; k < c.count; k++) {
        const [u, v] = [c.u[k] ?? 0, c.v[k] ?? 0];
        if (Math.max(Math.abs(u), Math.abs(v)) <= 0.4 * extent) inside++;
        expect(c.signs[k]).toBe(psi(n, o, ...inPlane(o, u, v)) >= 0 ? 1 : -1);
      }
      expect(
        Math.abs(inside / c.count - integral(0.4 * extent) / integral(extent)),
        id,
      ).toBeLessThan(0.035);
    }
  });

  it('every orbital of the lesson gives all the points asked for, in space and in its slice', () => {
    for (const o of REAL_ORBITALS)
      for (const n of [o.l + 1, 6]) {
        const extent = radiusContaining(n, o.l, 0.99) * 1.05;
        expect(sampleSlice(n, o, 300, extent).count, `${String(n)} ${o.id}`).toBe(300);
        expect(sampleCloud(n, o, 300).count, `${String(n)} ${o.id}`).toBe(300);
      }
  });

  it('counts from none to all, and the learner’s orbital is shown whole', () => {
    expect([0, 0.5, 1, 2].map((c) => measured(c, 4000))).toEqual([0, 20, 40, 4000]);
    expect(measured(null, 4000)).toBe(4000);
    orbitalClock.seek(0.5);
    expect(useOrbitalStore.getState().course).toBe(0.5);
    expect(orbitals.state?.get()).toEqual({ n: 2, orbital: 'pz', mode: 'psi' });
    showOrbital({ orbital: 'px' });
    expect(useOrbitalStore.getState()).toMatchObject({ orbital: 'px', course: null });
    showOrbital({ orbital: 'pz' });
  });
});

describe('orbital 3D scene', () => {
  it('one draw call for the cloud; frees all', () => {
    const { kit, track, start } = testKit();
    const scene = buildOrbitalScene(kit, {
      cloud: sampleCloud(2, orbitalById('pz'), 2000),
      mode: 'psi',
    });
    scene.setTime?.(120.6);
    expect(scene.state().shown).toBe(120);
    const s = scene.state();
    expect(s.points).toBe(2000);
    expect(s.positive).toBeGreaterThan(900);
    expect(s.positive).toBeLessThan(1100);
    expect(kit.scene.getObjectByName('orbital-cloud')).toBeDefined();
    expectAllFreed(kit, track, start);
  });
});
