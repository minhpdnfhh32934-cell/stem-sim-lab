/**
 * How the inspect window's studio frames a model (Phase N9, owner's review 2026-12-12: on a phone
 * the inspected model was drawn far too small). Pure and tested, no allocation. The free area is
 * the model's rectangle less what covers its edges (the line of hints at its foot) and a small
 * margin; a model is framed to fill a share of it across and up, whichever is tighter, so a tall
 * narrow phone box and a wide short one each fit by their own tight side.
 */

/** What covers a rectangle's edges (CSS px): the window's own chrome over the 3D view. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The free area: its half width and height, its centre from the rectangle's (px; right, down). */
export interface FreeArea {
  halfW: number;
  halfH: number;
  dx: number;
  dy: number;
}

/** What a model keeps off the free area's edges (px). */
export const EDGE_PX = 10;
/** The least share of a rectangle's width and height the free area keeps, whatever covers it. */
const LEAST_SHARE = 0.3;

/**
 * The free area of a rectangle `width` × `height` px with `insets` covered, EDGE_PX inside that,
 * into `out`. It never shrinks below LEAST_SHARE of the rectangle (a chrome as large as the box).
 */
export function freeArea(
  width: number,
  height: number,
  insets: Insets | undefined,
  out: FreeArea,
): FreeArea {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  let left = (insets?.left ?? 0) + EDGE_PX;
  let right = (insets?.right ?? 0) + EDGE_PX;
  let top = (insets?.top ?? 0) + EDGE_PX;
  let bottom = (insets?.bottom ?? 0) + EDGE_PX;
  // Too much covered: each side's cover cut by the same factor, so the least share stays.
  const across = (1 - LEAST_SHARE) * w;
  if (left + right > across) {
    const k = across / (left + right);
    left *= k;
    right *= k;
  }
  const up = (1 - LEAST_SHARE) * h;
  if (top + bottom > up) {
    const k = up / (top + bottom);
    top *= k;
    bottom *= k;
  }
  out.halfW = (w - left - right) / 2;
  out.halfH = (h - top - bottom) / 2;
  out.dx = (left - right) / 2;
  out.dy = (top - bottom) / 2;
  return out;
}

/**
 * The distance from the eye to a model's centre at which the model, whose bounds' corners are
 * `corners` (x right, y up, z towards the eye, metres from its centre, as triples), fills `share`
 * of the free area `area` and no more, both across and up, under a vertical field of view `fovY`
 * (rad) in a rectangle `height` px tall (the view centred on the free area). Exact for each corner
 * under perspective: a corner nearer the eye needs more room.
 */
export function fitDistance(
  corners: ArrayLike<number>,
  fovY: number,
  height: number,
  area: Readonly<FreeArea>,
  share: number,
): number {
  const t = Math.tan(fovY / 2) / (Math.max(1, height) / 2);
  const tx = Math.max(1e-6, share * area.halfW * t);
  const ty = Math.max(1e-6, share * area.halfH * t);
  let d = 0;
  let nearest = -Infinity;
  for (let i = 0; i + 2 < corners.length; i += 3) {
    const x = Math.abs(corners[i] ?? 0);
    const y = Math.abs(corners[i + 1] ?? 0);
    const z = corners[i + 2] ?? 0;
    nearest = Math.max(nearest, z);
    d = Math.max(d, z + x / tx, z + y / ty);
  }
  return Number.isFinite(nearest) ? Math.max(d, nearest + 1e-6) : d;
}
