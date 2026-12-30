import { describe, expect, it } from 'vitest';
import {
  BLOCK,
  BUILDINGS,
  cityPlan,
  FAR_RINGS,
  farPlan,
  groundFloors,
  lampPlan,
  lanePlan,
  PERIOD,
  STREET,
} from './layout';
import { farTown } from './street';

// The city under the hub: the same every time, an intersection under the glass, buildings only on
// blocks (never on a street), four per block, the inner rings in full detail.

describe('the city plan', () => {
  it('is the same every time', () => {
    expect(cityPlan(3, 1)).toEqual(cityPlan(3, 1));
  });

  it('has an intersection straight under the glass, and four buildings a block', () => {
    const plan = cityPlan(2, 1);
    expect(plan).toContainEqual({
      kind: 'Street_4WayIntersection',
      x: 0,
      z: 0,
      turn: 0,
      full: true,
    });
    const buildings = plan.filter((p) => (BUILDINGS as readonly string[]).includes(p.kind));
    expect(buildings).toHaveLength(4 * 4 * 4); // 2 rings: 4 × 4 blocks
    expect(buildings.filter((b) => b.full)).toHaveLength(4 * 4); // ring 0: the 2 × 2 blocks round the origin
    expect(new Set(buildings.map((b) => b.kind)).size).toBe(BUILDINGS.length);
  });

  it('stands every building on a block, its front on the sidewalk line', () => {
    for (const b of cityPlan(3, 1)) {
      if (!(BUILDINGS as readonly string[]).includes(b.kind)) continue;
      // Its front line: a block's north or south edge, half a street off a street's centre line.
      const off = ((b.z % PERIOD) + PERIOD) % PERIOD;
      expect([STREET / 2, PERIOD - STREET / 2].some((e) => Math.abs(off - e) < 1e-6)).toBe(true);
      // Along the street, inside the block (not on a cross street).
      const along = (((b.x % PERIOD) + PERIOD) % PERIOD) - PERIOD / 2;
      expect(Math.abs(along)).toBeLessThanOrEqual(BLOCK / 4 + 1e-6);
    }
  });
});

describe('the town beyond', () => {
  it('begins where the downloaded buildings end, on the same blocks, no house on a street', () => {
    const houses = farPlan(3);
    expect(houses).toEqual(farPlan(3));
    expect(houses).toHaveLength(4 * ((2 * FAR_RINGS) ** 2 - 6 ** 2));
    for (const { x, z, w, d } of houses) {
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(3 * PERIOD);
      for (const [at, half] of [
        [x, w / 2],
        [z, d / 2],
      ] as const) {
        const off = Math.abs(at - Math.round(at / PERIOD) * PERIOD); // from the nearest street's middle
        expect(off - half).toBeGreaterThanOrEqual(STREET / 2 - 1e-6);
      }
    }
  });

  it('stands every simple building on a ground floor, behind its own front', () => {
    const plan = cityPlan(3, 1);
    const simple = plan.filter((p) => p.kind.startsWith('Building') && !p.full);
    const floors = groundFloors(plan);
    expect(floors).toHaveLength(simple.length);
    floors.forEach(({ x, z, w, d, h }, i) => {
      const house = simple[i]!;
      expect(Math.abs(x - house.x) + w / 2).toBeLessThan(11);
      const back = house.turn === 0 ? -1 : 1; // away from its street
      expect(back * (z - house.z) - d / 2).toBeCloseTo(0.3, 1);
      expect(h).toBeGreaterThan(4);
    });
  });

  it('is one light geometry: ten triangles a house, its windows whole bays', () => {
    const [house] = farPlan(3);
    if (!house) throw new Error('no house');
    const town = farTown([house]);
    expect((town.index?.count ?? 0) / 3).toBe(10);
    const [uv, normal] = [town.getAttribute('uv'), town.getAttribute('normal')];
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(normal.getY(i)) > 0.5) expect(uv.getX(i)).toBeLessThan(0.01);
      else expect((uv.getX(i) * 4) % 1).toBeCloseTo(0, 6);
    }
  });
});

describe('street lights and lanes', () => {
  it('stands lamps on the sidewalks, never on a road or a block', () => {
    for (const lamp of lampPlan(2, 3)) {
      const [ax, az] = [lamp.x, lamp.z].map((v) => Math.abs(v - Math.round(v / PERIOD) * PERIOD));
      // One coordinate on a sidewalk (9 … 12.3 m off a street's centre line), along a block.
      const onWalk = (d: number) => d > 9 && d < STREET / 2;
      expect(onWalk(ax!) || onWalk(az!)).toBe(true);
    }
    expect(lampPlan(2, 3)).toHaveLength(5 * 4 * 3 * 2 * 2);
  });

  it('gives each street four lanes, two each way, inside the road', () => {
    const lanes = lanePlan(1);
    expect(lanes).toHaveLength(3 * 2 * 4);
    for (const lane of lanes) {
      const off = Math.abs(lane.offset - Math.round(lane.offset / PERIOD) * PERIOD);
      expect(off).toBeLessThan(9);
    }
    expect(lanes.filter((l) => l.direction > 0)).toHaveLength(lanes.length / 2);
  });
});
