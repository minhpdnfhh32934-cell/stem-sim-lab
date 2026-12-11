export interface Point {
  x: number;
  y: number;
}

export interface PinchStep {
  /** Zoom factor: the new distance between the fingers over the old one. */
  factor: number;
  /** Where to zoom: the fingers' new midpoint (screen px). */
  at: Point;
  /** How far the midpoint moved (screen px), panned before zooming. */
  pan: Point;
}

/**
 * One move of a two-finger pinch (fingers a, b from 0 to 1, screen px) as a view change: pan by
 * the midpoint's move, then zoom about the new midpoint, so the world point that was between the
 * fingers stays between them. View only: it never touches the run (#402 step 46).
 */
export function pinchStep(a0: Point, b0: Point, a1: Point, b1: Point): PinchStep {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y);
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y);
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  return {
    // Two fingers on one spot give no distance to compare: no zoom then.
    factor: d0 > 0 && d1 > 0 ? d1 / d0 : 1,
    at: m1,
    pan: { x: m1.x - m0.x, y: m1.y - m0.y },
  };
}
