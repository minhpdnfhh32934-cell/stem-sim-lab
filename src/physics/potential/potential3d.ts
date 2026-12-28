/**
 * What the 3D view of "Thế năng điện. Điện thế" draws (pure, no three.js; tested against the
 * model): the plates (V = 0 at y = 0, V = U at y = d; the + one is the one at the higher
 * potential), the equipotential planes through M and N with V = E·y (`potential`), the chosen path
 * (`pathPoints`) and the direction of the force qE on the charge. The charge itself is where the
 * engine puts it (`PT.x`, `PT.y`).
 */
import type { Params } from '../types';
import { PT } from './engine';
import {
  BALL,
  field,
  forceUp,
  isValid,
  pathPoints,
  platesInput,
  potential,
  rightEdge,
  type Plates,
} from './model';

export type Vec3 = [number, number, number];

export interface Potential3D {
  q: Plates;
  ok: boolean;
  /** The plates' extent along x (as in 2D) and their half depth along z (illustration). */
  x0: number;
  x1: number;
  depth: number;
  E: number;
  /** The upper plate is the + one; also without a voltage, when neither is charged. */
  topPlus: boolean;
  /** Empty, like the path, when M or N is not between the plates: no V = E·y out there. */
  planes: { name: 'M' | 'N'; y: number; V: number }[];
  path: Vec3[];
  /** Unit direction of F = qE (null when there is no force). */
  force: Vec3 | null;
}

export function potential3d(p: Params): Potential3D {
  const q = platesInput(p);
  const x0 = -0.45 * q.d;
  const x1 = rightEdge(q);
  const ok = isValid(q);
  const up = ok ? forceUp(q) : 0;
  return {
    q,
    ok,
    x0,
    x1,
    depth: 0.35 * (x1 - x0),
    E: field(q),
    topPlus: q.U >= 0,
    planes: ok
      ? [
          { name: 'M', y: q.M.y, V: potential(q, q.M.y) },
          { name: 'N', y: q.N.y, V: potential(q, q.N.y) },
        ]
      : [],
    path: ok ? pathPoints(q).map((pt) => [pt.x, pt.y, 0]) : [],
    force: up === 0 ? null : [0, up, 0],
  };
}

/** Where the engine has the charge now (M before it starts). */
export function chargeAt(state: Float64Array | null, m: Potential3D): Vec3 {
  return [state?.[PT.x] ?? m.q.M.x, state?.[PT.y] ?? m.q.M.y, 0];
}

/** The gap as it stands on the bench: at most this high and this wide, never lower than this (m). */
const GAP_MAX = 0.22;
const WIDTH_MAX = 0.62;
const GAP_MIN = 0.09;

export interface DrawnPlates {
  /** Metres on the bench for each metre of the lesson along the plates: an enlargement. */
  k: number;
  /**
   * The same from plate to plate: k, or more where a gap thin beside its plates would be a slit
   * that hides the charge. Heights keep their shares of the gap, so V = E·y is still to scale.
   */
  ky: number;
  gap: number;
  width: number;
  /** Half of the plates' depth: small beside the gap, so that one looks into it from the front. */
  depth: number;
  /** Radius of the drawn charge (m on the bench). */
  ball: number;
}

/** The size the plates are drawn at: any gap from 0,5 cm to 20 cm, any offset, on one bench. */
export function drawnPlates(m: Potential3D): DrawnPlates {
  const d = m.q.d > 0 ? m.q.d : 0.04;
  const w = m.x1 - m.x0;
  const k = Math.min(GAP_MAX / d, WIDTH_MAX / w);
  const gap = Math.max(GAP_MIN, k * d);
  return {
    k,
    ky: gap / d,
    gap,
    width: k * w,
    depth: Math.min(0.3 * k * w, 0.45 * gap + 0.03),
    // Larger than on the 2D picture: here it is one small thing on a whole bench.
    ball: Math.max(1.5 * BALL * gap, 0.0065),
  };
}
