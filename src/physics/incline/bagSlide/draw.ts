import { fmtQty } from '../../common/tex';
import { plain, sym } from '../../common/symbols';
import { arrow, ground, line, polygon, text } from '../../render/draw';
import type { DrawContext, Params } from '../../types';
import { IS } from '../engine';
import { BAG_COURT_LENGTH, BAG_SIZE, bagInput, bagPictureEnd, bagStopDistance } from './variants';

/** Length of a force arrow as large as the weight, as a share of the picture's width. */
const FORCE_ARROW = 0.1;
/** Height of the lines of the start, the target and the end of the court (m): paint on the ground. */
export const LINE_MARK = 0.2;

export function bagSlideView(p: Params) {
  const xMax = bagPictureEnd(p) + 0.2;
  // Room on the left for the friction arrow at the start and for its name.
  const rear = BAG_SIZE.length / 2;
  const share = FORCE_ARROW * bagInput(p).muK + 0.06;
  const wide = (xMax + rear) / (1 - share);
  // Under the ground the weight's arrow and its name, over the result line at the end of the run.
  return { xMin: Math.min(-0.5, -rear - share * wide), xMax, yMin: -0.6, yMax: 1.2 };
}

export function bagCourtLayout(p: Params) {
  const target = p.L ?? 3;
  return {
    end: BAG_COURT_LENGTH,
    start: 0,
    target,
    stop: bagStopDistance(p),
    // A stripe of tape on the floor, wide as the challenge allows: nothing the bag could hit.
    targetBox: { left: target - 0.1, right: target + 0.1, bottom: 0.015, top: 0.045 },
  };
}

export function bagDistanceLabels(locale: 'vi' | 'en', target: number) {
  return {
    start: fmtQty(locale, 0, 'm'),
    target: fmtQty(locale, target, 'm'),
  };
}

/** The name of the place where the bag has stopped, in 2D and 3D. */
export const bagStopLabel = (locale: 'vi' | 'en', stop: number) =>
  `${locale === 'vi' ? 'dừng sau' : 'stops after'} ${fmtQty(locale, stop, 'm')}`;

export function drawBagSlide({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = bagInput(p);
  const x = state[IS.s] ?? 0;
  const court = bagCourtLayout(p);
  const lineAt = court.target;
  const { xMin, xMax } = bagSlideView(p);
  ground(ctx, cam, 0, c, xMin, court.end);
  line(ctx, cam, xMin, 0.015, court.end, 0.015, c.muted, 2);

  for (let i = 0; i <= Math.ceil(court.end * 4); i++) {
    const at = i / 4;
    const height = i % 4 === 0 ? 0.18 : 0.09;
    line(ctx, cam, at, 0.015, at, height, c.muted, i % 4 === 0 ? 1.25 : 0.8);
  }
  polygon(
    ctx,
    cam,
    [
      { x: court.targetBox.left, y: court.targetBox.bottom },
      { x: court.targetBox.right, y: court.targetBox.bottom },
      { x: court.targetBox.right, y: court.targetBox.top },
      { x: court.targetBox.left, y: court.targetBox.top },
    ],
    c.velocity,
    c.velocity,
  );
  for (const at of [court.start, lineAt, court.end]) {
    line(ctx, cam, at, 0.01, at, LINE_MARK, c.muted, 2.2);
  }
  // Only once the bag has stopped: before that it would give the answer away. Under the ground, its
  // name ending before the weight's arrow.
  if (q.v0 > 0 && (state[IS.v] ?? 0) === 0 && x > 0) {
    const below = -14 / cam.scale;
    line(ctx, cam, 0, below, court.stop, below, c.accent, 2.2);
    for (const at of [0, court.stop]) line(ctx, cam, at, 0, at, 2 * below, c.accent, 2.2);
    const name = bagStopLabel(opts.locale, court.stop);
    text(ctx, cam, court.stop, below, name, c.accent, 'right', { x: -8, y: 18 });
  }
  const labels = bagDistanceLabels(opts.locale, lineAt);
  // Over the bag's velocity arrow.
  text(ctx, cam, court.start, 0.26, labels.start, c.text, 'left', { x: 6, y: -6 });
  // Beside its line: a bag that stops there has its N on the line. Above the start's name where the
  // two marks are near each other on a long court.
  const above = lineAt * cam.scale < 48 ? -20 : -6;
  text(ctx, cam, court.targetBox.right, 0.26, labels.target, c.text, 'left', { x: 5, y: above });
  text(ctx, cam, court.end, 0.26, fmtQty(opts.locale, court.end, 'm', 3), c.text, 'right');

  if (x > 0.01) line(ctx, cam, 0, 0.035, x, 0.035, c.velocity, 1.3, [4, 4]);
  const bagY = BAG_SIZE.height / 2;
  ctx.save();
  const center = cam.toScreen(x, bagY);
  const width = BAG_SIZE.length * cam.scale;
  const height = BAG_SIZE.height * cam.scale;
  ctx.translate(center.sx, center.sy);
  ctx.fillStyle = c.ball;
  ctx.strokeStyle = c.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-width / 2, -height / 2, width, height, Math.min(width / 4, 6));
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  line(ctx, cam, x - 0.065, 0.09, x + 0.065, 0.09, c.text, 1.1);

  if (!opts.vectors) return;
  const velocity = state[IS.v] ?? 0;
  const friction = state[IS.friction] ?? 0;
  // Each arrow follows its own quantity only, at one length on screen whatever the court shown; the
  // forces share one scale, and friction starts at the bag's rear edge, where the bag does not hide
  // it.
  const wide = xMax - xMin;
  const S = sym(opts.locale);
  const perNewton = (FORCE_ARROW * wide) / (q.m * q.g);
  arrow(ctx, cam, x, bagY, 0, -q.m * q.g * perNewton, c.force, plain(S.weight));
  arrow(ctx, cam, x, bagY, 0, (state[IS.N] ?? 0) * perNewton, c.force, 'N');
  if (velocity > 1e-9) arrow(ctx, cam, x, 0.16, velocity * 0.045 * wide, 0, c.velocity, 'v');
  if (Math.abs(friction) > 1e-9)
    arrow(
      ctx,
      cam,
      x - BAG_SIZE.length / 2,
      0.05,
      friction * perNewton,
      0,
      c.acceleration,
      plain(S.friction),
    );
}
