/**
 * Keeps a 3D view's scene labels (CSS2D name tags and ruler ticks) from covering each other.
 * After each label render the boxes are measured; a label that overlaps one already placed moves
 * up or down by the least amount that frees it, and a muted tag that overlaps another muted tag
 * (the marks of a ruler) is hidden: marks are evenly spaced, so the next one still reads. A number
 * the app computed or the name of a part (`three-tag--value`: H, L, h₀, "Không khí") is placed
 * with the names and never hidden; a mark that lands on it yields. A mark on an upright scale
 * (`three-tag--scale`) is never moved, only hidden: higher or lower it would be a wrong height.
 */
import type { Rect } from './labels';

export interface LabelBox {
  rect: Rect;
  /** Placed first: 0 (titles), 1 (names and computed values), 2 (ticks). */
  rank: number;
  /** A muted tag: a tick (rank 2) is hidden when it covers another muted tag; a value never is. */
  tick: boolean;
  /** Its height is what it says: hidden rather than moved. */
  fixed?: boolean;
  /** Explicit screen priority; a lower-priority overlapping label yields. */
  priority?: number;
}

export interface LabelFix {
  dy: number;
  hidden: boolean;
}

const GAP = 2;

const hits = (a: Rect, b: Rect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const shifted = (r: Rect, dy: number): Rect => ({ ...r, top: r.top + dy, bottom: r.bottom + dy });

/**
 * Where each label goes (same order as `boxes`): titles first, then names, then ticks, each in
 * the given order. A tag moves at most `maxShift` × its height; when nothing that close is free
 * it stays where it is.
 */
export function declutter(boxes: readonly LabelBox[], maxShift = 3): LabelFix[] {
  const order = boxes
    .map((b, i) => ({ b, i }))
    .sort((x, y) => {
      const xPriority = x.b.priority ?? 3 - x.b.rank;
      const yPriority = y.b.priority ?? 3 - y.b.rank;
      return yPriority - xPriority || x.b.rank - y.b.rank || x.i - y.i;
    });
  const placed: { r: Rect; tick: boolean; priority?: number }[] = [];
  const out: LabelFix[] = boxes.map(() => ({ dy: 0, hidden: false }));
  for (const {
    b: { rect, rank, tick, fixed, priority },
    i,
  } of order) {
    const free = (dy: number) => !placed.some((p) => hits(shifted(rect, dy), p.r));
    if (free(0)) {
      placed.push({ r: rect, tick, ...(priority === undefined ? {} : { priority }) });
      continue;
    }
    if (priority !== undefined || placed.some((p) => p.priority !== undefined && hits(rect, p.r))) {
      out[i] = { dy: 0, hidden: true };
      continue;
    }
    if (fixed || (tick && rank > 1 && placed.some((p) => p.tick && hits(rect, p.r)))) {
      out[i] = { dy: 0, hidden: true };
      continue;
    }
    const limit = maxShift * (rect.bottom - rect.top);
    // Candidate moves: just above or just below each label it could collide with.
    const tries = placed
      .filter(({ r: p }) => rect.left < p.right && p.left < rect.right)
      .flatMap(({ r: p }) => [p.top - GAP - rect.bottom, p.bottom + GAP - rect.top])
      .filter((dy) => Math.abs(dy) <= limit)
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    const dy = tries.find(free) ?? 0;
    out[i] = { dy, hidden: false };
    placed.push({ r: shifted(rect, dy), tick });
  }
  return out;
}

/** Above this many labels the pass is skipped (each frame compares every pair). */
const MAX_LABELS = 80;

const fixes = new WeakMap<HTMLElement, LabelFix>();

/**
 * Applies `declutter` to the labels a `CSS2DRenderer` just drew in `layer`. Each label's own box
 * is measured without the shift it got last time, so a label returns home once there is room.
 */
export function declutterLayer(layer: HTMLElement, obstacle?: HTMLElement): void {
  const els = Array.from(layer.children).filter(
    (e): e is HTMLElement => e instanceof HTMLElement && e.style.display !== 'none',
  );
  const visibleObstacle = obstacle && obstacle.style.display !== 'none' ? obstacle : undefined;
  if (els.length > MAX_LABELS) return;
  const all = visibleObstacle ? [...els, visibleObstacle] : els;
  const boxes = all.map((el): LabelBox => {
    const r = el.getBoundingClientRect();
    const dy = fixes.get(el)?.dy ?? 0;
    const tick = el.classList.contains('three-tag--tick');
    const value = el.classList.contains('three-tag--value');
    const priority = Number(el.dataset.labelPriority);
    return {
      rect: { left: r.left, right: r.right, top: r.top - dy, bottom: r.bottom - dy },
      rank: tick && !value ? 2 : el.classList.contains('three-label--title') ? 0 : 1,
      tick,
      fixed: el.classList.contains('three-tag--scale'),
      ...(Number.isFinite(priority) && el.dataset.labelPriority !== undefined ? { priority } : {}),
    };
  });
  const fix = declutter(boxes);
  all.forEach((el, k) => {
    const f = fix[k] ?? { dy: 0, hidden: false };
    const was = fixes.get(el);
    if (was?.dy === f.dy && was.hidden === f.hidden) return;
    fixes.set(el, f);
    el.style.translate = f.dy ? `0 ${String(f.dy)}px` : '';
    el.style.visibility = f.hidden ? 'hidden' : '';
  });
}
