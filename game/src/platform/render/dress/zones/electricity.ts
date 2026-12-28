import * as THREE from 'three';
import type { ZoneColors } from '../../zones';
import type { Pieces, WallFrame } from '../frame';
import { disc, drawnOn, mixed, type Point, ribbon } from './flat';

// Electricity, drawn (2026-12-25): the field lines of two equal, opposite point charges, traced in
// small steps along E = Σ q r / r³. They leave the positive charge at equal angles and end on the
// negative one; those that go round far outside fade away at the drawing's edge and come back.

/** The drawing's half size, and each charge's place either side of its middle and radius (m). */
const HALF = [1.95, 1.3] as const;
export const CHARGE = { x: 0.72, r: 0.1 } as const;
/** Lines leaving a charge. */
const LINES = 16;
const STEP = 0.01;

/** The field at a point, but for a constant: the positive charge on the left. */
export function field([x, y]: Point): Point {
  const [dp, dn] = [x + CHARGE.x, x - CHARGE.x];
  const [p, n] = [Math.hypot(dp, y) ** 3, Math.hypot(dn, y) ** 3];
  return [dp / p - dn / n, y / p - y / n];
}

/** One line from the positive charge on, to the negative one or the drawing's edge. */
function trace(angle: number): Point[] {
  let [x, y] = [-CHARGE.x + CHARGE.r * Math.cos(angle), CHARGE.r * Math.sin(angle)];
  const points: Point[] = [[x, y]];
  const along = ([a, b]: Point): Point => {
    const [ex, ey] = field([a, b]);
    const e = Math.hypot(ex, ey);
    return [ex / e, ey / e];
  };
  for (let i = 0; i < 4000; i++) {
    // The midpoint rule: turned as the field is half a step on.
    const [ux, uy] = along([x, y]);
    const [vx, vy] = along([x + (ux * STEP) / 2, y + (uy * STEP) / 2]);
    [x, y] = [x + vx * STEP, y + vy * STEP];
    points.push([x, y]);
    if (Math.abs(x) > HALF[0] || Math.abs(y) > HALF[1]) break;
    if (Math.hypot(x - CHARGE.x, y) < CHARGE.r) break;
  }
  return points;
}

/** Every line, from the positive to the negative charge; the far ones in two halves. */
export function fieldLines(): Point[][] {
  const lines: Point[][] = [];
  for (let i = 0; i < LINES; i++) {
    const points = trace((2 * Math.PI * (i + 0.5)) / LINES);
    lines.push(points);
    // The other half of one that left the drawing: the same way, mirrored, into the other charge.
    const [x] = points[points.length - 1] ?? [0];
    if (Math.hypot(x - CHARGE.x, points[points.length - 1]?.[1] ?? 0) >= CHARGE.r) {
      lines.push([...points].reverse().map(([a, b]): Point => [-a, b]));
    }
  }
  return lines;
}

/** How far from the drawing's edge a line is at full strength (m). */
const FADE = 0.4;
/** An arrow head's way along the line from its charge, where the line leaves the drawing (m). */
const ARROW = 0.55;

export function electricityDrawing(
  out: Pieces,
  frame: WallFrame,
  along: readonly [number, number],
  up: number,
  d: number,
  { line, field: dark }: ZoneColors,
  wall: string,
): void {
  const back = drawnOn(frame, along, up + HALF[1], d);
  const front = drawnOn(frame, along, up + HALF[1], d + 0.0012);
  // From the drawing's middle to the viewer's left end of the wall's stretch.
  const shift = (g: THREE.BufferGeometry) => g.translate(HALF[0], 0, 0);
  const strength = mixed(line, dark);
  const gone = new THREE.Color(wall);
  const ink = (_: number, x: number, y: number) => {
    const [ex, ey] = field([x, y]);
    const color = strength(Math.log10(1 + Math.hypot(ex, ey)) / 1.4);
    const edge = Math.min(HALF[0] - Math.abs(x), HALF[1] - Math.abs(y)) / FADE;
    return color.lerp(gone, 1 - Math.min(1, Math.max(0, edge)));
  };
  for (const points of fieldLines()) {
    const thin = points.filter((_, i) => i % 3 === 0 || i === points.length - 1);
    out.add('paint', back(shift(ribbon(thin, 0.017, ink))));
    // An arrow head on it, from + to −: midway, or as far from its one charge as on its fellows.
    const whole = points.length - 1;
    const touches = (p: Point | undefined, x: number) =>
      p !== undefined && Math.hypot(p[0] - x, p[1]) < CHARGE.r + STEP;
    const [out0, in1] = [touches(points[0], -CHARGE.x), touches(points[whole], CHARGE.x)];
    const reach = Math.round(ARROW / STEP);
    const middle = points[out0 && in1 ? Math.round(whole / 2) : out0 ? reach : whole - reach];
    if (!middle) continue;
    const [x, y] = middle;
    const [ex, ey] = field(middle);
    const t = Math.atan2(ey, ex);
    const wing = (turn: number): Point => [
      x - 0.09 * Math.cos(t + turn),
      y - 0.09 * Math.sin(t + turn),
    ];
    out.add('paint', back(shift(ribbon([wing(0.5), middle, wing(-0.5)], 0.017, ink))));
  }
  for (const sign of [1, -1]) {
    const x = -sign * CHARGE.x;
    out.add('paint', front(shift(disc(x, 0, CHARGE.r + 0.03, dark, 32))));
    const mark = (a: Point, b: Point) =>
      out.add(
        'paint',
        drawnOn(frame, along, up + HALF[1], d + 0.002)(shift(ribbon([a, b], 0.024, '#ffffff'))),
      );
    mark([x - 0.06, 0], [x + 0.06, 0]);
    if (sign > 0) mark([x, -0.06], [x, 0.06]);
  }
}
