import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RoomDefinition } from '../../../../world/definitions';
import { lamplit } from '../lamplight';
import { painted } from '../paint';
import { CHARGE, field, fieldLines } from './electricity';
import { START, track } from './energy';
import type { Point } from './flat';
import { ANGLES, flight, FURTHEST, landing } from './kinematics';
import { LEVEL, VESSELS, water } from './matter';
import { around } from './windows';

// The large drawings of the Physics rooms are the physics drawn right.

describe('kinematics: three throws of one speed', () => {
  const range = (degrees: number) => flight(degrees, landing(degrees))[0];

  it('come down on the line they left, 30° and 60° at the same place, 45° furthest', () => {
    for (const a of ANGLES) expect(flight(a, landing(a))[1]).toBeCloseTo(0, 9);
    expect(range(30)).toBeCloseTo(range(60), 9);
    expect(range(45)).toBeCloseTo(FURTHEST, 9);
    expect(range(30)).toBeLessThan(FURTHEST);
  });

  it('go equal steps along the wall in equal times and fall ½ g t² below their first line', () => {
    const [x1, y1] = flight(60, 0.1);
    for (const n of [2, 5, 9]) {
      const [x, y] = flight(60, n * 0.1);
      expect(x).toBeCloseTo(n * x1, 9);
      expect(n * (y1 + 4.905 * 0.01) - y).toBeCloseTo(4.905 * (n * 0.1) ** 2, 9);
    }
  });
});

describe('energy: a roller coaster let go from its highest point', () => {
  const rail = track();

  it('never climbs over the level it starts from, and begins on it', () => {
    expect(rail[0]?.[1]).toBe(START);
    expect(Math.max(...rail.map(([, y]) => y))).toBeLessThanOrEqual(START + 1e-9);
    expect(Math.min(...rail.map(([, y]) => y))).toBeCloseTo(0, 6);
  });

  it('is one smooth way without a kink', () => {
    const turns = rail.slice(2).map((c, i) => {
      const [a, b] = [rail[i], rail[i + 1]] as [Point, Point];
      const [p, q] = [
        [b[0] - a[0], b[1] - a[1]],
        [c[0] - b[0], c[1] - b[1]],
      ] as [Point, Point];
      expect(Math.hypot(...p)).toBeGreaterThan(0);
      return Math.abs(Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]));
    });
    expect(Math.max(...turns)).toBeLessThan(0.2);
  });

  it('is fast enough at the top of the loop to stay on the rail: v² ≥ g r', () => {
    // Upside down where the rail runs backwards; there, v² = 2 g (START − y) against g times the
    // radius of the bend, from three points.
    const at = rail.findIndex((p, i) => i > 0 && p[0] < (rail[i - 1]?.[0] ?? 0));
    expect(at).toBeGreaterThan(0);
    const top = rail.reduce(
      (m, p, i) => (i >= at && i < at + 60 && p[1] > (rail[m]?.[1] ?? 0) ? i : m),
      at,
    );
    const [a, b, c] = [rail[top - 1], rail[top], rail[top + 1]] as [Point, Point, Point];
    const side = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    const r = (side(a, b) * side(b, c) * side(a, c)) / (4 * area);
    expect(2 * (START - b[1])).toBeGreaterThan(r);
  });
});

describe('fluids: joined vessels', () => {
  it('hold water up to one level, in vessels of different shapes', () => {
    const bodies = water();
    const tops = bodies.slice(0, VESSELS.length).map((rows) => rows[rows.length - 1]?.[2]);
    expect(tops).toEqual(VESSELS.map(() => LEVEL));
    const widths = VESSELS.map(({ side }) => side(LEVEL)[1] - side(LEVEL)[0]);
    expect(new Set(widths.map((w) => w.toFixed(2))).size).toBe(VESSELS.length);
  });

  it('are joined at the foot: the tube reaches from the first to the last', () => {
    const bodies = water();
    const tube = bodies[bodies.length - 1]!;
    for (const { side } of VESSELS) {
      expect(tube[0]![0]).toBeLessThanOrEqual(side(0)[0]);
      expect(tube[0]![1]).toBeGreaterThanOrEqual(side(0)[1]);
    }
  });
});

describe('electricity: the field lines of two opposite charges', () => {
  const lines = fieldLines();
  const angle = ([ax, ay]: Point, [bx, by]: Point) =>
    Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * (180 / Math.PI);

  it('run along E, from the positive charge to the negative one', () => {
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]] as [Point, Point];
        const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        expect(angle([b[0] - a[0], b[1] - a[1]], field(middle))).toBeLessThan(2);
      }
    }
  });

  it('each begin on the positive charge or end on the negative one, as many on both', () => {
    const near = (p: Point | undefined, x: number) =>
      p !== undefined && Math.hypot(p[0] - x, p[1]) < CHARGE.r + 0.011;
    const from = lines.filter((l) => near(l[0], -CHARGE.x)).length;
    const to = lines.filter((l) => near(l[l.length - 1], CHARGE.x)).length;
    expect(lines.every((l) => near(l[0], -CHARGE.x) || near(l[l.length - 1], CHARGE.x))).toBe(true);
    expect([from, to]).toEqual([16, 16]);
  });

  it('never cross', () => {
    const coarse = lines.map((l) => l.filter((_, i) => i % 8 === 0 || i === l.length - 1));
    const side = (a: Point, b: Point, p: Point) =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let i = 0; i < coarse.length; i++) {
      for (let j = i + 1; j < coarse.length; j++) {
        const [p, q] = [coarse[i]!, coarse[j]!];
        for (let k = 1; k < p.length; k++) {
          for (let m = 1; m < q.length; m++) {
            const [a, b, c, d] = [p[k - 1]!, p[k]!, q[m - 1]!, q[m]!];
            const cross = side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
            expect(cross).toBe(false);
          }
        }
      }
    }
  });
});

describe('panels round a window', () => {
  const wall = { a0: 0, a1: 10, y0: 0, y1: 4 };
  const area = (p: typeof wall) => (p.a1 - p.a0) * (p.y1 - p.y0);

  it('cover the wall but for the window, without overlap', () => {
    const windows = [
      { a0: 1, a1: 3, y0: 1, y1: 2 },
      { a0: 6, a1: 12, y0: 3, y1: 5 },
    ];
    const left = around(wall, windows);
    expect(left.reduce((sum, p) => sum + area(p), 0)).toBeCloseTo(40 - 2 - 4, 9);
    for (const p of left) {
      for (const w of windows) {
        expect(p.a0 < w.a1 && w.a0 < p.a1 && p.y0 < w.y1 && w.y0 < p.y1).toBe(false);
      }
    }
  });

  it('leave a wall without windows whole', () => {
    expect(around(wall, [])).toEqual([wall]);
  });
});

describe('the light of the lamps that are no lights, in the walls’ paint', () => {
  const lamp = (id: string, x: number) => ({ id, item: 'lamp', position: [x, 5, 1], rotationY: 0 });
  const room = {
    lights: [{ fixture: 'lit' }],
    placements: [lamp('lit', -4), lamp('unlit', 4)],
  } as unknown as RoomDefinition;
  const sizeOf = () => [1, 0.1, 1];
  const wall = () => painted(new THREE.PlaneGeometry(10, 2).translate(0, 2, 0), '#808080');

  it('is most beside such a lamp, and none on the floor', () => {
    const plain = wall().getAttribute('color').getX(0);
    const floor = wall().rotateX(-Math.PI / 2);
    const shine = (geometry: THREE.BufferGeometry) => {
      const [part] = lamplit([{ finish: 'paint', geometry }], room, sizeOf);
      return [0, 1].map((i) => (part?.geometry.getAttribute('color').getX(i) ?? 0) / plain);
    };
    const [far = 0, near = 0] = shine(wall());
    expect(far).toBeGreaterThan(1);
    expect(near).toBeGreaterThan(far + 0.05);
    expect(near).toBeLessThan(1.55);
    expect(shine(floor)).toEqual([1, 1]);
  });
});
