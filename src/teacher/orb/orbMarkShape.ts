/**
 * The small AI Teacher mark (round button, bubble header, Low-tier page): the orb's own points
 * and lines (same seed, same neighbour rule), seen as the 3D scene sees it at rest (tilt, no turn,
 * same camera) and projected once into a 0–100 SVG box. Pure and without three.js: the round
 * button loads with the app shell, so three.js must stay out of it.
 */
import { meanSpacing, orbPairs } from './neighbors';
import { ORB_VIEW, orbPoints } from './points';

/** 24 points still read as the network sphere at 24–34 px and stay clean. */
export const MARK_POINTS = 24;
/** Box margin (viewBox units) around the outermost dot. */
const MARGIN = 4;
/** Dot radius (viewBox units) at the sphere's centre depth; nearer dots are bigger. */
const DOT_R = 3.4;

export interface OrbMarkShape {
  /** Every line as one SVG path (`M…L…` per pair). */
  lines: string;
  dots: { x: number; y: number; r: number }[];
}

const round = (v: number) => Math.round(v * 100) / 100;

export function orbMark(): OrbMarkShape {
  const points = orbPoints(MARK_POINTS, 1);
  const pairs = orbPairs(points, 3, 2 * meanSpacing(MARK_POINTS), Infinity);
  const cos = Math.cos(ORB_VIEW.tiltX);
  const sin = Math.sin(ORB_VIEW.tiltX);
  const focal = 1 / Math.tan((ORB_VIEW.fovDeg * Math.PI) / 360);
  // Projected (screen y up) and dot radius per point.
  const raw = Array.from({ length: MARK_POINTS }, (_, i) => {
    const x = points[3 * i] ?? 0;
    const y = points[3 * i + 1] ?? 0;
    const z = points[3 * i + 2] ?? 0;
    // Rotation about x, as three.js applies `group.rotation.x`.
    const ry = y * cos - z * sin;
    const rz = y * sin + z * cos;
    const w = ORB_VIEW.cameraZ - rz;
    return { x: (focal * x) / w, y: (focal * ry) / w, r: (DOT_R * ORB_VIEW.cameraZ) / w };
  });
  const xs = raw.map((p) => p.x);
  const ys = raw.map((p) => p.y);
  const rMax = Math.max(...raw.map((p) => p.r));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (100 - 2 * (MARGIN + rMax)) / Math.max(x1 - x0, y1 - y0);
  const dots = raw.map((p) => ({
    x: round(50 + (p.x - (x0 + x1) / 2) * scale),
    y: round(50 - (p.y - (y0 + y1) / 2) * scale),
    r: round(p.r),
  }));
  let lines = '';
  for (let p = 0; p < pairs.length; p += 2) {
    const a = dots[pairs[p] ?? 0];
    const b = dots[pairs[p + 1] ?? 0];
    if (a && b) lines += `M${a.x} ${a.y}L${b.x} ${b.y}`;
  }
  return { lines, dots };
}

/** Computed once: the mark never changes. */
export const ORB_MARK = orbMark();
