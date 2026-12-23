import type { BodyDef, Params } from '@/physics/types';

/** A body is part of the scene unless its `active` predicate says otherwise. */
export const bodyActive = (b: BodyDef, p: Params): boolean => b.active?.(p) ?? true;

/** Added to every pick radius for a finger (px): at least a 44 px circle (#402 step 47). */
export const TOUCH_SLACK = 8;

export interface PickHit {
  id: string;
  index: number;
  d: number;
  /** A body in the same place that cannot be dragged: a click without a move selects it. */
  under?: string;
}

/**
 * The active body nearest to the screen point (sx, sy) within its pick radius, or null.
 * Inactive bodies (e.g. body B in one-body mode) cannot be picked. `slack` widens every radius
 * (px), for a pointer less exact than a mouse; `only` leaves out the other bodies.
 */
export function pickBody(
  bodies: readonly BodyDef[],
  state: Float64Array,
  p: Params,
  toScreen: (x: number, y: number) => { sx: number; sy: number },
  scale: number,
  sx: number,
  sy: number,
  slack = 0,
  only: (b: BodyDef) => boolean = () => true,
): PickHit | null {
  let best: PickHit | null = null;
  bodies.forEach((b, index) => {
    if (!bodyActive(b, p) || !only(b)) return;
    const pos = b.position(state, p);
    const s = toScreen(pos.x, pos.y);
    const d = Math.hypot(s.sx - sx, s.sy - sy);
    const r = Math.max(14, b.radius(p) * scale + 6) + slack;
    // Two bodies in the same place (a charge starting at M): the one that can be dragged.
    const over = best && d === best.d && b.draggable && !bodies[best.index]?.draggable;
    // Not `d > r`: a place that is no number is near nothing.
    if (!(d <= r)) return;
    if (best && over) best = { id: b.id, index, d, under: best.id };
    else if (!best || d < best.d) best = { id: b.id, index, d };
  });
  return best;
}
