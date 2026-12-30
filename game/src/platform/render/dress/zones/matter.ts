import type { ZoneColors } from '../../zones';
import type { Pieces, WallFrame } from '../frame';
import { band, dashes, drawnOn, mixed, type Point, ribbon, toned } from './flat';

// Fluids, drawn (2026-12-25): three vessels of different shapes, joined at the foot. Water at rest
// stands at one level in all of them, and is painted by its depth: the same depth, the same colour,
// as the pressure p = ρgh is the same.

/** The drawing's place on the room's east wall, from its low end and up from the floor (m). */
export const PLACE = { along: [8.75, 13.65], up: 1.15 } as const;
/** The vessels' tops, the water's level, the joining tube's top and bottom (m). */
export const TOP = 2.35;
export const LEVEL = 1.6;
export const TUBE = [0, 0.2] as const;

/** One vessel: its left and right side at a height. */
export interface Vessel {
  readonly side: (y: number) => readonly [number, number];
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
/** A vessel about `x` whose half width follows `half`. */
const vessel = (x: number, half: (y: number) => number): Vessel => ({
  side: (y) => [x - half(y), x + half(y)],
});

export const VESSELS: readonly Vessel[] = [
  // A straight cylinder, a flask with a narrow neck, a tube that opens like a funnel.
  vessel(0.62, () => 0.4),
  vessel(2.35, (y) => 0.82 - 0.62 * smooth((y - 0.35) / 1)),
  vessel(4.02, (y) => 0.17 + 0.55 * smooth((y - 0.35) / 1.6)),
];

/** Heights from `y0` to `y1`, close enough for the vessels' curves. */
const steps = (y0: number, y1: number, n = 28) =>
  Array.from({ length: n + 1 }, (_, i) => y0 + ((y1 - y0) * i) / n);

/** The glass: one line round all of them, open at the tops. */
function glass(): Point[][] {
  const heights = steps(TUBE[1], TOP);
  const lines: Point[][] = [];
  const first = VESSELS[0];
  const last = VESSELS[VESSELS.length - 1];
  if (!first || !last) return lines;
  lines.push([
    ...steps(TUBE[0], TOP)
      .reverse()
      .map((y): Point => [first.side(y)[0], y]),
    ...steps(TUBE[0], TOP).map((y): Point => [last.side(y)[1], y]),
  ]);
  VESSELS.slice(1).forEach((next, i) => {
    const before = VESSELS[i];
    if (!before) return;
    lines.push([
      ...[...heights].reverse().map((y): Point => [before.side(y)[1], y]),
      ...heights.map((y): Point => [next.side(y)[0], y]),
    ]);
  });
  return lines;
}

/** The water: a band in each vessel and one in the tube, from the bottom to the one level. */
export function water(): (readonly [number, number, number])[][] {
  const bodies = VESSELS.map(({ side }) =>
    steps(TUBE[1], LEVEL).map((y) => [...side(y), y] as const),
  );
  const [left, right] = [VESSELS[0]?.side(0)[0] ?? 0, VESSELS[VESSELS.length - 1]?.side(0)[1] ?? 0];
  bodies.push(steps(TUBE[0], TUBE[1], 2).map((y) => [left, right, y] as const));
  return bodies;
}

/** The deepest water's paint: this many times the topic's line colour. */
export const DEEP = 1.7;

export function matterDrawing(
  out: Pieces,
  frame: WallFrame,
  along: readonly [number, number],
  up: number,
  d: number,
  { line, field, pale }: ZoneColors,
): void {
  const back = drawnOn(frame, along, up, d);
  const front = drawnOn(frame, along, up, d + 0.0012);
  const deep = mixed(toned(line, DEEP), pale);
  for (const rows of water()) {
    out.add('paint', back(band(rows, (_, __, y) => deep(y / LEVEL))));
  }
  for (const dash of dashes([-0.05, LEVEL], [4.95, LEVEL], 0.012, field, 0.09)) {
    out.add('paint', back(dash));
  }
  for (const { side } of VESSELS) {
    const [l, r] = side(LEVEL);
    out.add(
      'paint',
      front(
        ribbon(
          [
            [l, LEVEL],
            [r, LEVEL],
          ],
          0.024,
          line,
        ),
      ),
    );
  }
  for (const wall of glass()) out.add('paint', front(ribbon(wall, 0.024, field)));
}
