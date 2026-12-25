/**
 * What the 3D view of "Con lắc đơn" draws (pure, no three.js; tested): the bob at angle θ from the
 * vertical (pivot at the origin, the swing in the x–y plane, y up), the swing arc between the
 * model's turning points, and the 2D picture's arrow scales.
 */
import type { PendulumInput } from './engine';
import { arrowScales, maxAngle } from './scenes';

export type Vec3 = [number, number, number];

export const bobAt = (q: PendulumInput, th: number): Vec3 => [
  q.L * Math.sin(th),
  -q.L * Math.cos(th),
  0,
];

export function pendulum3d(q: PendulumInput) {
  const tm = maxAngle(q);
  const arc: Vec3[] =
    tm === null ? [] : Array.from({ length: 41 }, (_, i) => bobAt(q, -tm + (2 * tm * i) / 40));
  return { arc, ...arrowScales(q) };
}
