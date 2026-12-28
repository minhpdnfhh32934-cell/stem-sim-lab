import { arrow, circle, line, polyline, text, vectorScale } from '../render/draw';
import { fmtQty } from '../common/tex';
import type { DrawContext, Params } from '../types';
import { discRadii, traceFieldLines, type FieldLines, type Frame } from './fieldLines';
import { MODE, fieldSetup, fieldView, type FieldSetup } from './model';
import { FE, probeNow, probePath } from './probe';

/** Field lines are traced over twice the view, so they run on past the edges of a wide stage. */
export function lineFrame(p: Params): Frame {
  const v = fieldView(p);
  const hx = v.xMax - v.xMin;
  const hy = v.yMax - v.yMin;
  return {
    xMin: v.xMin - hx / 2,
    xMax: v.xMax + hx / 2,
    yMin: v.yMin - hy / 2,
    yMax: v.yMax + hy / 2,
  };
}

/** Pick radius of point M: the largest disc a charge may have (`discRadii`). */
export function chargeRadius(p: Params): number {
  const f = lineFrame(p);
  return 0.02 * Math.max(f.xMax - f.xMin, f.yMax - f.yMin);
}

let cached: { key: string; lines: FieldLines } | undefined;

/** Field lines for these parameters: traced once per parameter change, never per frame. */
export function linesFor(p: Params): FieldLines {
  const s = fieldSetup(p);
  const key = JSON.stringify([s.charges, s.k, lineFrame(p)]);
  if (cached?.key !== key) cached = { key, lines: traceFieldLines(s.charges, s.k, lineFrame(p)) };
  return cached.lines;
}

const SUB = ['₁', '₂', '₃'];

function drawPlates({ ctx, cam, state, p, opts }: DrawContext, s: FieldSetup): void {
  const col = opts.colors;
  const { U, d, w } = s.plates;
  // + plate on top when U > 0 (E points from the + plate to the − plate); none without a voltage.
  const [top, bottom] =
    U === 0
      ? [col.muted, col.muted]
      : U > 0
        ? [col.acceleration, col.velocity]
        : [col.velocity, col.acceleration];
  line(ctx, cam, -w / 2, d / 2, w / 2, d / 2, top, 5);
  line(ctx, cam, -w / 2, -d / 2, w / 2, -d / 2, bottom, 5);
  if (U !== 0) {
    text(ctx, cam, w / 2, d / 2, U > 0 ? '+' : '−', top, 'left', { x: 8, y: 8 });
    text(ctx, cam, w / 2, -d / 2, U > 0 ? '−' : '+', bottom, 'left', { x: 8, y: 8 });
  }
  const e = U / d;
  if (e !== 0) {
    // An even number: the middle, where M and its arrow are, stays free.
    const lines = 8;
    for (let i = 0; i < lines; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / lines;
      line(ctx, cam, x, d / 2, x, -d / 2, col.muted, 1.2);
      arrow(ctx, cam, x, (Math.sign(e) * d) / 6, 0, (-Math.sign(e) * d) / 3, col.muted);
    }
  }
  const path = probePath(p);
  polyline(ctx, cam, [path.from, path.to], col.accent, 1.5, [2, 4]);
  const { y } = probeNow(path, state);
  if (opts.vectors && e !== 0) {
    // Named beside the arrow: past its tip the name would stand on a plate.
    arrow(ctx, cam, 0, y, 0, -Math.sign(e) * 0.35 * d, col.force);
    text(ctx, cam, 0, y - Math.sign(e) * 0.2 * d, 'E', col.force, 'left', { x: 8, y: 6 });
  }
  circle(ctx, cam, 0, y, 0.004 * w, opts.selected === 'probe' ? col.accent : col.text, col.text, 4);
  text(ctx, cam, 0, y, 'M', col.text, 'right', { x: -8, y: 5 });
  const v = cam.visible();
  text(
    ctx,
    cam,
    v.xMin,
    v.yMax,
    `U = ${fmtQty(opts.locale, U, 'V')}, d = ${fmtQty(opts.locale, d, 'cm')}, E = ${fmtQty(opts.locale, Math.abs(e), 'V/m')}`,
    col.muted,
    'left',
    { x: 60, y: 18 },
  );
}

function drawCharges({ ctx, cam, state, p, opts }: DrawContext, s: FieldSetup): void {
  const col = opts.colors;
  const radii = discRadii(s.charges, lineFrame(p));
  const { lines, nullPoints } = linesFor(p);
  const px = 24 / cam.scale;
  for (const l of lines) {
    const pts = [];
    for (let i = 0; i + 1 < l.points.length; i += 2) {
      pts.push({ x: l.points[i] ?? 0, y: l.points[i + 1] ?? 0 });
    }
    // A line cut by its step budget is dashed: it may not end where the true line ends.
    polyline(ctx, cam, pts, col.muted, 1.2, l.end === 'steps' ? [5, 4] : undefined);
    const mid = pts[Math.floor(pts.length / 2)];
    const next = pts[Math.floor(pts.length / 2) + 1];
    if (mid && next) {
      const len = Math.hypot(next.x - mid.x, next.y - mid.y);
      if (len > 0) {
        const ux = (l.dir * (next.x - mid.x)) / len;
        const uy = (l.dir * (next.y - mid.y)) / len;
        arrow(ctx, cam, mid.x - (ux * px) / 2, mid.y - (uy * px) / 2, ux * px, uy * px, col.muted);
      }
    }
  }
  s.charges.forEach((c, i) => {
    // A zero charge is drawn neutral: it makes no field.
    const color = c.q > 0 ? col.acceleration : c.q < 0 ? col.velocity : col.faint;
    const r = radii[i] ?? 0;
    circle(ctx, cam, c.x, c.y, r, color, col.text, 9);
    const sign = c.q > 0 ? '+' : c.q < 0 ? '−' : '0';
    text(ctx, cam, c.x, c.y, sign, col.panel, 'center', { x: 0, y: 7 }, false);
    const off = Math.max(9, r * cam.scale) + 3;
    text(ctx, cam, c.x, c.y, `q${SUB[i] ?? ''}`, col.text, 'left', { x: off, y: -off });
  });
  // After the discs: a point E = 0 close to a small charge stays visible.
  for (const [nx, ny] of nullPoints) {
    circle(ctx, cam, nx, ny, 0, col.panel, col.text, 4);
    text(ctx, cam, nx, ny, 'E = 0', col.text);
  }
  const path = probePath(p);
  polyline(ctx, cam, [path.from, path.to], col.accent, 1.5, [2, 4]);
  const { x, y } = probeNow(path, state);
  circle(ctx, cam, x, y, 0, opts.selected === 'probe' ? col.accent : col.text, undefined, 4);
  const e = state[FE.e] ?? 0;
  if (opts.vectors && e > 0) {
    const v = fieldView(p);
    // One scale for the whole path: the arrow shortens where the field is weaker.
    const k = vectorScale(path.eMax, v.yMax - v.yMin, 0.25);
    arrow(ctx, cam, x, y, (state[FE.ex] ?? 0) * k, (state[FE.ey] ?? 0) * k, col.force, 'E');
  }
  // After the arrow, so its head never covers the name.
  text(ctx, cam, x, y, 'M', col.text, 'left', { x: 6, y: 14 });
  const v = cam.visible();
  text(ctx, cam, v.xMin, v.yMax, `E(M) = ${fmtQty(opts.locale, e, 'V/m')}`, col.muted, 'left', {
    x: 60,
    y: 18,
  });
}

export function drawField(dc: DrawContext): void {
  const s = fieldSetup(dc.p);
  if (s.mode === MODE.plates) drawPlates(dc, s);
  else drawCharges(dc, s);
}
