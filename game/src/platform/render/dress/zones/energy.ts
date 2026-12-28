import type { ZoneColors } from '../../zones';
import { type WallFrame, type Pieces } from '../frame';
import { dashes, drawnOn, mixed, type Point, ribbon, toned } from './flat';

// Energy, drawn (2026-12-25): a roller coaster let go from its highest point, and the level of that
// point: without friction the car never climbs over it. The rail takes its colour from the speed
// there, v = √(2g(H − y)): slate where it is slow, the topic's orange where it is fast.

/** The start's height over the lowest rail (m): the dashed level. */
export const START = 2.75;
/** The loop: its radius of curvature goes from r0 + r1 at its foot to r0 − r1 at its top. */
const LOOP = { x: 4.05, r0: 0.86, r1: 0.3 } as const;
/** Half the length of the whole drawing (m) is its end's x. */
const LENGTH = 11;

/** A smooth way from (x0, y0) to (x1, y1), level at both ends. */
const slope = ([x0, y0]: Point, [x1, y1]: Point, n = 40): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [x0 + (x1 - x0) * t, y0 + ((y1 - y0) * (1 - Math.cos(Math.PI * t))) / 2];
  });

/** The loop from its foot round to its foot again, a little further on (φ: the rail's direction). */
function loop(n = 96): Point[] {
  const { x, r0, r1 } = LOOP;
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = (2 * Math.PI * i) / n;
    return [
      x + r0 * Math.sin(f) + r1 * (f / 2 + Math.sin(2 * f) / 4),
      r0 * (1 - Math.cos(f)) + (r1 * Math.sin(f) ** 2) / 2,
    ];
  });
}

/** The parts of the way, in order: [points, whether posts carry it]. */
function ways(): (readonly [Point[], boolean])[] {
  const { x, r1 } = LOOP;
  const out = x + Math.PI * r1;
  return [
    [
      [
        [0, START],
        [0.75, START],
      ],
      true,
    ],
    [slope([0.75, START], [3.35, 0]), true],
    [
      [
        [3.35, 0],
        [x, 0],
      ],
      false,
    ],
    [loop(), false],
    [
      [
        [out, 0],
        [out + 0.55, 0],
      ],
      false,
    ],
    [slope([out + 0.55, 0], [7.25, 1.85]), true],
    [slope([7.25, 1.85], [8.75, 0.35]), true],
    [slope([8.75, 0.35], [9.85, 1.05]), true],
    [slope([9.85, 1.05], [LENGTH, 0.5]), true],
  ];
}

/** The rail from its start to its end: x along the wall, y over its lowest point (m). */
export const track = (): Point[] =>
  ways().flatMap(([points], i) => (i === 0 ? points : points.slice(1)));

/** The rail's height where posts carry it, or null. */
function carried(x: number): number | null {
  for (const [points, posts] of ways()) {
    if (!posts) continue;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      if (a && b && x >= a[0] - 1e-9 && x <= b[0] + 1e-9 && b[0] > a[0]) {
        return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
      }
    }
  }
  return null;
}

/** The posts' spacing and the height of a storey of their bracing (m). */
const POST = 0.36;
const STOREY = 0.55;
/** The rail over the ground the posts stand on (m). */
const GROUND = -0.3;
const POSTS = '#c5ced6';

export function energyDrawing(
  out: Pieces,
  frame: WallFrame,
  along: readonly [number, number],
  up: number,
  d: number,
  { line, field }: ZoneColors,
): void {
  const place = drawnOn(frame, along, up - GROUND, d);
  const over = drawnOn(frame, along, up - GROUND, d + 0.0012);
  const speed = mixed(toned(field, 0.75), line);
  const fast = (y: number) => speed(Math.sqrt(Math.max(0, START - y) / START));
  // The timber under it: posts to the rail, rails across each storey, braces between.
  const posts = Array.from({ length: Math.floor(LENGTH / POST) + 1 }, (_, i) => i * POST);
  const thin = (a: Point, b: Point, w: number) => out.add('paint', place(ribbon([a, b], w, POSTS)));
  posts.forEach((x, i) => {
    const y = carried(x);
    if (y === null) return;
    thin([x, GROUND], [x, y - 0.05], 0.016);
    const next = posts[i + 1];
    const y1 = next === undefined ? null : carried(next);
    if (next === undefined || y1 === null) return;
    for (let s = GROUND; s + STOREY < Math.max(y, y1) + STOREY; s += STOREY) {
      const top = s + STOREY;
      if (s > GROUND && s < Math.min(y, y1) - 0.05) thin([x, s], [next, s], 0.009);
      if (top < y1 - 0.05) thin([x, s], [next, top], 0.007);
      if (top < y - 0.05) thin([x, top], [next, s], 0.007);
    }
  });
  const [x0, x1] = [0, LENGTH];
  out.add(
    'paint',
    place(
      ribbon(
        [
          [x0, GROUND],
          [x1, GROUND],
        ],
        0.02,
        field,
      ),
    ),
  );
  // The level it starts from.
  for (const dash of dashes([0.9, START], [LENGTH, START], 0.014, field, 0.11)) {
    out.add('paint', place(dash));
  }
  // The rail, its second rail outside it, and the ties between them.
  const rail = track();
  const side = rail.map(([x, y], i): Point => {
    const [a, b] = [
      rail[Math.max(0, i - 1)] ?? [x, y],
      rail[Math.min(rail.length - 1, i + 1)] ?? [x, y],
    ];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x + ((b[1] - a[1]) / l) * 0.07, y - ((b[0] - a[0]) / l) * 0.07];
  });
  let gone = 0;
  rail.forEach((p, i) => {
    const [q, s] = [rail[i - 1], side[i]];
    if (q) gone += Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (!s || (q && gone < 0.15)) return;
    gone = 0;
    out.add('paint', over(ribbon([p, s], 0.012, (_, __, y) => fast(y))));
  });
  out.add('paint', over(ribbon(side, 0.012, (_, __, y) => fast(y))));
  out.add('paint', over(ribbon(rail, 0.026, (_, __, y) => fast(y))));
  // The train, about to go.
  for (const x of [0.16, 0.41, 0.66]) {
    const hull: Point[] = [
      [x - 0.1, START + 0.05],
      [x + 0.1, START + 0.05],
    ];
    out.add('paint', over(ribbon(hull, 0.075, line)));
    out.add(
      'paint',
      over(
        ribbon(
          [
            [x - 0.09, START + 0.1],
            [x - 0.09, START + 0.15],
          ],
          0.02,
          line,
        ),
      ),
    );
  }
}
