import { fmtQty } from '../../common/tex';
import { plain, sym } from '../../common/symbols';
import { arrow, ground, line, text, vectorScale } from '../../render/draw';
import type { DrawContext, Params } from '../../types';
import { IS } from '../engine';
import { BAG_COURT_LENGTH, BAG_SIZE, bagInput, bagPictureEnd } from './variants';

export { bagPictureEnd } from './variants';

export function bagSlideView(p: Params) {
  const end = bagPictureEnd(p);
  return { xMin: -0.5, xMax: end + 0.2, yMin: -0.35, yMax: 1.45 };
}

export function drawBagSlide({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = bagInput(p);
  const x = state[IS.s] ?? 0;
  const lineAt = p.L ?? 3;
  ground(ctx, cam, 0, c, -0.5, BAG_COURT_LENGTH);
  line(ctx, cam, 0, 0.015, BAG_COURT_LENGTH, 0.015, c.metal, 2);

  for (let i = 0; i <= BAG_COURT_LENGTH * 4; i++) {
    const at = i / 4;
    const height = i % 4 === 0 ? 0.18 : 0.09;
    line(ctx, cam, at, 0.015, at, height, c.metal, i % 4 === 0 ? 1.25 : 0.8);
  }
  for (const at of [0, lineAt, BAG_COURT_LENGTH]) {
    line(ctx, cam, at, 0.01, at, 1.2, c.metal, 2.2);
  }
  text(ctx, cam, -0.42, 0.26, fmtQty(opts.locale, 0, 'm', 1), c.text);
  text(ctx, cam, lineAt, 0.26, `${fmtQty(opts.locale, lineAt, 'm', 2)} m`, c.text, 'center');
  text(
    ctx,
    cam,
    BAG_COURT_LENGTH,
    0.26,
    fmtQty(opts.locale, BAG_COURT_LENGTH, 'm', 1),
    c.text,
    'right',
  );

  if (x > 0.01) line(ctx, cam, 0, 0.035, x, 0.035, c.velocity, 1.3, [4, 4]);
  const bagY = BAG_SIZE.height / 2;
  ctx.save();
  const center = cam.toScreen(x, bagY);
  const width = Math.max(6, BAG_SIZE.length * cam.scale);
  const height = Math.max(6, BAG_SIZE.height * cam.scale);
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
  const ref = Math.max(q.v0, q.muK * q.m * q.g, 1e-9);
  const k = vectorScale(ref, 1.4, 0.3);
  if (velocity > 1e-9) arrow(ctx, cam, x, 0.16, velocity * k, 0, c.velocity, 'v');
  if (Math.abs(friction) > 1e-9)
    arrow(ctx, cam, x, 0.04, friction * k, 0, c.acceleration, plain(sym(opts.locale).friction));
}
