/**
 * What the 3D view of the throw lessons draws (pure, no three.js; tested against `analytic.ts`):
 * the predicted path from the closed form, the size of the scene (the 2D picture's), the ground
 * span and the arrow scales. The ball itself is where the lesson's engine puts it.
 */
import { niceStep } from '@/biology/fmt';
import { vectorScale } from '../render/draw';
import { projectile, projectileAt, type ProjectileInput, type ProjectileResult } from './analytic';

/** Points of the predicted path (the 2D picture's 80 segments). */
export const PATH_SEGMENTS = 80;

export interface Throw3D {
  r: ProjectileResult;
  /** The scene's size (the 2D picture's): max(|L|, H, 1 m). */
  s: number;
  /** Ground span along x and its half depth along z (m). */
  xMin: number;
  xMax: number;
  zHalf: number;
  /** Predicted positions (x, y), launch to landing. */
  path: [number, number][];
  /** Arrow lengths per m/s and per m/s² (the 2D picture's scales). */
  kv: number;
  ka: number;
  /** Ground marks: every `tick` metres from `ticks[0]`. */
  tick: number;
  ticks: number[];
  /** No sideways motion (cos 90° is not exactly 0 in floating point). */
  vertical: boolean;
  /** Height marks on the tower below h₀: every `heightTick` metres. */
  heightTick: number;
  heights: number[];
}

/** Marks on a tower of height `h`: its paint changes every `band` metres, a text at each height. */
export function heightMarks(h: number): { band: number; heights: number[] } {
  const band = niceStep(Math.max(h, 0.1), 4);
  const heights: number[] = [];
  // The last mark stays clear of the label of h itself.
  for (let k = 1; k * band < h - 0.4 * band; k++) heights.push(k * band);
  return { band, heights };
}

/** At most three positive in-range labels, spaced across the throw; optionally retain the origin. */
export function visibleDistanceMarks(
  ticks: readonly number[],
  range: number,
  limit = 3,
  includeLaunch = false,
): number[] {
  const count = Math.max(0, Math.floor(limit));
  const launch = includeLaunch && ticks.includes(0) ? [0] : [];
  if (count === 0) return launch;
  const marks = ticks.filter((x) => x > 0 && x < range);
  if (marks.length <= count) return [...launch, ...marks];
  if (count === 1) return [...launch, marks[Math.floor((marks.length - 1) / 2)] ?? 0];
  return [
    ...launch,
    ...Array.from({ length: count }, (_, i) => {
      const index = Math.round((i * (marks.length - 1)) / (count - 1));
      return marks[index] ?? 0;
    }),
  ];
}

export function throw3d(inp: ProjectileInput): Throw3D {
  const r = projectile(inp);
  const s = Math.max(Math.abs(r.range), r.maxHeight, 1);
  // The ground runs 12 % of the scene past the launch and landing points, and is at least 60 %
  // of the scene wide: under a vertical drop it is a stage, not a strip.
  const pad = Math.max(0.12 * s, (0.6 * s - Math.abs(r.range)) / 2);
  const xMin = Math.min(0, r.range) - pad;
  const xMax = Math.max(0, r.range) + pad;
  const path = Array.from({ length: PATH_SEGMENTS + 1 }, (_, i): [number, number] => {
    const p = projectileAt(inp, (r.flightTime * i) / PATH_SEGMENTS);
    return [p.x, p.y];
  });
  const kv = vectorScale(
    Math.max(inp.v0, Math.sqrt(2 * inp.g * Math.max(r.maxHeight, 0.1))),
    s,
    0.22,
  );
  const ka = vectorScale(inp.g, s, 0.1);
  // Three or four marks: seen from the front, the ground is narrow on screen.
  const tick = niceStep(xMax - xMin, 3);
  const ticks: number[] = [];
  for (let k = Math.ceil(xMin / tick); k * tick <= xMax + 1e-9; k++) ticks.push(k * tick);
  const { band: heightTick, heights } = heightMarks(inp.h0);
  return {
    r,
    s,
    xMin,
    xMax,
    zHalf: 0.1 * s,
    path,
    kv,
    ka,
    tick,
    ticks,
    vertical: Math.abs(r.vx0) <= 1e-9 * Math.max(1, inp.v0),
    heightTick,
    heights,
  };
}
