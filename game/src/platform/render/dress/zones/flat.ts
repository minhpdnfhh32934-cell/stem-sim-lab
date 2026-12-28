import * as THREE from 'three';
import { type Zone, ZONE_COLORS } from '../../zones';
import { alongSign, onWall, type WallFrame } from '../frame';

// Flat drawings on a wall, in the finish `paint`: lines and filled bands 0 mm thick, modelled in the
// wall's plane (x to the viewer's right, y up, metres), coloured vertex by vertex.

export type Point = readonly [number, number];
/** A colour for a point of a drawing: its place along the line (0–1), x, y. */
export type Ink = string | ((t: number, x: number, y: number) => THREE.Color);

/** A colour times `k`: the same paint reflecting that share of the light. */
export const toned = (hex: string, k: number): string =>
  `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** How far a topic's wall goes from its `field` to its `line`: a greyed orange is a brown, not an orange. */
const TOWARDS_LINE: Partial<Record<Zone, number>> = { energy: 0.5 };

/**
 * A topic's wall colour as it is painted on: twice the light of the zone's `field`. The picture's
 * tone curve takes dark paints down a long way, and the plain field comes out nearly black.
 */
export function wallTone(zone: Zone): string {
  const { field, line } = ZONE_COLORS[zone];
  return `#${mixed(toned(field, 2), line)(TOWARDS_LINE[zone] ?? 0).getHexString()}`;
}

/** A positive charge in the field booth, moving on one wall and drawn on another. */
export const PLUS = '#D94848';

/** The base band's grey. */
export const BAND = '#a9b5c0';

/**
 * A topic's colour on the floor before its wall and its door. Magnetism's is grey: red on a floor
 * marks a danger there (its radiation notice, a north pole), never a decoration.
 */
export const floorTone = (zone: Zone): string =>
  zone === 'magnetism' ? BAND : toned(wallTone(zone), 0.9);

/** Between two paints: `a` at 0, `b` at 1. */
export function mixed(a: string, b: string): (k: number) => THREE.Color {
  const [from, to] = [new THREE.Color(a), new THREE.Color(b)];
  return (k) => from.clone().lerp(to, Math.min(1, Math.max(0, k)));
}

const inked = (ink: Ink) => {
  if (typeof ink !== 'string') return ink;
  const color = new THREE.Color(ink);
  return () => color;
};

/** A strip through pairs of points (left, right of the way), facing +z. */
function strip(
  pairs: readonly (readonly [Point, Point])[],
  colors: readonly THREE.Color[],
): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  pairs.forEach(([l, r], i) => {
    position.push(l[0], l[1], 0, r[0], r[1], 0);
    const { r: red, g, b } = colors[i] ?? new THREE.Color();
    color.push(red, g, b, red, g, b);
    if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  const normal = new Float32Array(position.length);
  for (let i = 2; i < normal.length; i += 3) normal[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A line of a width (m) through `points`, its corners mitred. */
export function ribbon(points: readonly Point[], width: number, ink: Ink): THREE.BufferGeometry {
  const n = points.length;
  const turn = (i: number): Point => {
    const [a, b] = [points[Math.max(0, i)], points[Math.min(n - 1, i + 1)]];
    if (!a || !b) return [1, 0];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  };
  const color = inked(ink);
  return strip(
    points.map(([x, y], i) => {
      const [before, after] = [turn(i === 0 ? 0 : i - 1), turn(i === n - 1 ? n - 2 : i)];
      const [nx, ny] = [-(before[1] + after[1]), before[0] + after[0]];
      const m = Math.hypot(nx, ny) || 1;
      // Out to where the two sides meet, no further than twice the width at a sharp corner.
      const half = (width / 2) * Math.min(2, 2 / m);
      const [ox, oy] = [(nx / m) * half, (ny / m) * half];
      return [
        [x + ox, y + oy],
        [x - ox, y - oy],
      ];
    }),
    points.map(([x, y], i) => color(i / Math.max(1, n - 1), x, y)),
  );
}

/** Dashes of `dash` m, as long gaps between, along a straight line. */
export function dashes(
  [x0, y0]: Point,
  [x1, y1]: Point,
  width: number,
  ink: Ink,
  dash = 0.12,
): THREE.BufferGeometry[] {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.round((length / dash + 1) / 2));
  const at = (k: number): Point => {
    const t = k / (2 * n - 1);
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  return Array.from({ length: n }, (_, i) => ribbon([at(2 * i), at(2 * i + 1)], width, ink));
}

/** The band between two sides given at each height, bottom to top. */
export const band = (
  rows: readonly (readonly [left: number, right: number, y: number])[],
  ink: Ink,
): THREE.BufferGeometry =>
  strip(
    rows.map(([left, right, y]) => [
      [left, y],
      [right, y],
    ]),
    rows.map(([left, , y], i) => inked(ink)(i / Math.max(1, rows.length - 1), left, y)),
  );

/** A filled circle. */
export const disc = (x: number, y: number, r: number, ink: Ink, n = 24): THREE.BufferGeometry =>
  band(
    Array.from({ length: n + 1 }, (_, i) => {
      const t = -Math.PI / 2 + (Math.PI * i) / n;
      return [x - r * Math.cos(t), x + r * Math.cos(t), y + r * Math.sin(t)] as const;
    }),
    ink,
  );

/** Places drawings on a wall: their x = 0 at the viewer's left end of a0…a1, their y = 0 at `y`. */
export function drawnOn(
  frame: WallFrame,
  [a0, a1]: readonly [number, number],
  y: number,
  d: number,
): (geometry: THREE.BufferGeometry) => THREE.BufferGeometry {
  const matrix = onWall(frame, alongSign(frame) > 0 ? a0 : a1, y, d);
  return (geometry) => geometry.applyMatrix4(matrix);
}
