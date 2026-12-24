import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { fbm3 } from '../../view3d/noise';
import { testKit } from '../../view3d/testing';
import { islandGround } from './island';
import { coastAt, driftLayout, islandHeight, type IslandPlace } from './layout';

// The real noise, counted.
vi.mock('../../view3d/noise', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../view3d/noise')>();
  return { ...real, fbm3: vi.fn(real.fbm3) };
});

/** The Medium tier's rings (shares of the coast) and sides. */
const RINGS = [0.22, 0.42, 0.6, 0.74, 0.84, 0.92, 0.98, 1.04, 1.12, 1.32];
const SIDES = 36;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The ground written out one corner of one triangle after another, each computed by itself. */
function cornerByCorner(kit: { color(name: string): string }, islands: readonly IslandPlace[]) {
  const col = (name: string) => new THREE.Color(kit.color(name));
  const grass = col('--bio3d-island-grass');
  const grass2 = col('--bio3d-island-grass-2');
  const sand = col('--bio3d-sand');
  const wet = sand.clone().lerp(col('--bio3d-soil'), 0.35);
  const position: number[] = [];
  const color: number[] = [];
  const corner = (is: IslandPlace, ring: number, side: number) => {
    const a = ((side % SIDES) / SIDES) * Math.PI * 2;
    const r = ring < 0 ? 0 : (RINGS[ring] ?? 1) * coastAt(is, a);
    const x = is.x + Math.cos(a) * r;
    const z = is.z + Math.sin(a) * r;
    const h = islandHeight(is, x, z);
    const mix = 0.5 + 0.5 * fbm3(x * 0.45, 3, z * 0.45, is.seed + 2, 2);
    const c = grass.clone().lerp(grass2, Math.min(1, Math.max(0, mix)));
    c.lerp(sand, 1 - smooth(0.07, 0.2, h)).lerp(wet, smooth(-0.02, -0.25, h));
    position.push(x, h, z);
    color.push(c.r, c.g, c.b);
  };
  for (const is of islands)
    for (let s = 0; s < SIDES; s++) {
      corner(is, -1, 0);
      corner(is, 0, s + 1);
      corner(is, 0, s);
      for (let k = 1; k < RINGS.length; k++) {
        corner(is, k - 1, s);
        corner(is, k - 1, s + 1);
        corner(is, k, s);
        corner(is, k - 1, s + 1);
        corner(is, k, s + 1);
        corner(is, k, s);
      }
    }
  return { position: new Float32Array(position), color: new Float32Array(color) };
}

it('computes each point of an island’s ground once, and draws the same ground (#481)', () => {
  const tokens: Record<string, string> = {
    '--bio3d-island-grass': '#4e6640',
    '--bio3d-island-grass-2': '#7d9a55',
    '--bio3d-sand': '#dcd3c0',
    '--bio3d-soil': '#6b5a48',
  };
  const { kit } = testKit('medium', 4000, (n) => tokens[n] ?? '#808080');
  const L = driftLayout(3, 10);
  vi.mocked(fbm3).mockClear();
  const { mesh } = islandGround(kit, L);
  // Three noises for the centre and each point of the 10 rings (coast and bumps in its height,
  // the grass), one more for the coast on each of the 36 sides.
  const points = 1 + RINGS.length * SIDES;
  expect(vi.mocked(fbm3).mock.calls.length / L.islands.length).toBe(3 * points + SIDES);

  const want = cornerByCorner(kit, L.islands);
  const drawn = (name: string) => mesh.geometry.getAttribute(name).array;
  expect(drawn('position')).toEqual(want.position);
  expect(drawn('color')).toEqual(want.color);
  kit.dispose();
});
