import type { Params } from '../types';
import { MODE, fieldAtPoint, fieldSetup, fieldView, plateField } from './model';

/** State: field at point M (or between the plates) [Eₓ, E_y, |E|] and where M is now. */
export const FE = { ex: 0, ey: 1, e: 2, x: 3, y: 4 } as const;

/** A run carries M to the end of its path and back in this many seconds. */
export const TRIP_SECONDS = 10;
/** Share of the way from the middle of the picture to its edge that M goes. */
const REACH = 0.85;

interface Point {
  x: number;
  y: number;
}
export interface ProbePath {
  from: Point;
  to: Point;
  /** The strongest field on the path (V/m): the arrow E has one scale for the whole run. */
  eMax: number;
}
/** Samples of the path for `eMax`. */
const SAMPLES = 40;

/** The least distance from a point on the segment a–b to q. */
function clearance(a: Point, b: Point, q: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const s = Math.min(1, Math.max(0, t));
  return Math.hypot(a.x + s * dx - q.x, a.y + s * dy - q.y);
}

let cached: { key: string; path: ProbePath } | undefined;

/**
 * The straight path M takes from where the learner put it, inside the picture: to the right, up,
 * left or down, whichever keeps furthest from the charges (E has no value on one). Between the
 * plates: towards the + plate, where the field is as strong as in the middle.
 */
export function probePath(p: Params): ProbePath {
  const s = fieldSetup(p);
  const key = JSON.stringify([s.mode, s.charges, s.k, s.probe, s.plates]);
  if (cached?.key !== key) cached = { key, path: computePath(p) };
  return cached.path;
}

function computePath(p: Params): ProbePath {
  const s = fieldSetup(p);
  if (s.mode === MODE.plates)
    return {
      from: { x: 0, y: 0 },
      to: { x: 0, y: (s.plates.U < 0 ? -0.35 : 0.35) * s.plates.d },
      eMax: Math.hypot(...plateField(s.plates, 0, 0)),
    };
  const from = { x: s.probe.x, y: s.probe.y };
  const v = fieldView(p);
  const cx = (v.xMin + v.xMax) / 2;
  const cy = (v.yMin + v.yMax) / 2;
  const hx = REACH * (v.xMax - cx);
  const hy = REACH * (v.yMax - cy);
  const ends: Point[] = [
    { x: cx + hx, y: from.y },
    { x: from.x, y: cy + hy },
    { x: cx - hx, y: from.y },
    { x: from.x, y: cy - hy },
  ];
  const near = (to: Point) => Math.min(...s.charges.map((c) => clearance(from, to, c)));
  const to = ends.reduce((best, e) => (near(e) > near(best) ? e : best));
  let eMax = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    const [x, y] = [
      from.x + (i / SAMPLES) * (to.x - from.x),
      from.y + (i / SAMPLES) * (to.y - from.y),
    ];
    eMax = Math.max(eMax, Math.hypot(...fieldAtPoint(s.charges, s.k, x, y)));
  }
  return { from, to, eMax };
}

/** Where M is at time t of a run: out at a constant speed, then back to where it began. */
export function probeAt({ from, to }: ProbePath, t: number): Point {
  if (t <= 0 || t >= TRIP_SECONDS) return from;
  const s = 1 - Math.abs((2 * t) / TRIP_SECONDS - 1);
  return { x: from.x + s * (to.x - from.x), y: from.y + s * (to.y - from.y) };
}

/** Where M is in this engine state; before the first frame (all zeros), where the learner put it. */
export const probeNow = (path: ProbePath, state: Float64Array | null | undefined): Point =>
  state?.some((v) => v !== 0)
    ? { x: state[FE.x] ?? path.from.x, y: state[FE.y] ?? path.from.y }
    : path.from;
