/** Compact 2D drawings for the Newton equipment scenes, including low-tier rendering. */
import { block, circle, ground, line, spring, text } from '../render/draw';
import { fmtQty } from '../common/tex';
import type { DrawContext } from '../types';
import { cartWidth, type ThirdLawInput } from '../thirdlaw/model';

function trackAndMarks(dc: DrawContext, o: { length: number; finishLabel?: string }): void {
  const { ctx, cam, opts } = dc;
  const c = opts.colors;
  ground(ctx, cam, 0, c);
  line(ctx, cam, 0, 0, o.length, 0, c.ground, 3);
  line(ctx, cam, 0, 0.025, o.length, 0.025, c.muted, 1);
  for (let i = 1; i <= 3; i++) {
    const x = (o.length * i) / 4;
    line(ctx, cam, x, -0.07, x, 0.07, c.muted, 1);
    text(ctx, cam, x, -0.12, fmtQty(opts.locale, x, 'm', 2), c.muted, 'center', { x: 0, y: -6 });
  }
  line(ctx, cam, o.length, -0.35, o.length, 1.3, c.accent, 2);
  if (o.finishLabel) text(ctx, cam, o.length, 1.4, o.finishLabel, c.accent, 'center');
}

function cart(
  dc: DrawContext,
  o: { x: number; width?: number; selected?: boolean; cargo?: boolean; label?: string },
): void {
  const { ctx, cam, opts } = dc;
  const bodyLength = o.width ?? 1.2;
  const bodyHeight = bodyLength * 0.25;
  const radius = bodyLength * 0.13;
  const x = o.x + bodyLength / 2;
  block(
    ctx,
    cam,
    x,
    radius * 2 + bodyHeight / 2,
    bodyLength * 0.78,
    bodyHeight,
    0,
    o.selected ? opts.colors.accent : opts.colors.body,
    opts.colors.text,
    o.label ?? '',
  );
  for (const dx of [-bodyLength * 0.3, bodyLength * 0.3])
    circle(ctx, cam, x + dx, radius, radius, opts.colors.bodyAlt, opts.colors.text, 2);
  if (o.cargo)
    block(
      ctx,
      cam,
      x,
      radius * 2 + bodyHeight + bodyLength * 0.13,
      bodyLength * 0.45,
      bodyLength * 0.26,
      0,
      opts.colors.spring,
      opts.colors.text,
      '',
    );
}

export function drawCoastingCart(dc: DrawContext): void {
  const p = dc.p;
  const length = p.length ?? 20;
  trackAndMarks(dc, { length });
  cart(dc, { x: dc.state[0] ?? 0, selected: dc.opts.selected === 'cart' });
  if (dc.opts.vectors) {
    const speed = dc.state[1] ?? 0;
    line(
      dc.ctx,
      dc.cam,
      (dc.state[0] ?? 0) + 0.6,
      0.9,
      (dc.state[0] ?? 0) + 0.6 + Math.sign(speed) * Math.min(Math.abs(speed) * 0.12, 2),
      0.9,
      dc.opts.colors.velocity,
      2,
    );
    text(dc.ctx, dc.cam, (dc.state[0] ?? 0) + 0.65, 1.05, 'v', dc.opts.colors.velocity, 'left');
  }
}

export function drawCargoTow(dc: DrawContext): void {
  const length = dc.p.length ?? 20;
  trackAndMarks(dc, { length });
  cart(dc, { x: dc.state[0] ?? 0, cargo: true, selected: dc.opts.selected === 'cart' });
  const x = (dc.state[0] ?? 0) + 1.2;
  line(dc.ctx, dc.cam, x, 0.55, length + 0.8, 0.55, dc.opts.colors.force, 2);
  if (dc.opts.vectors) text(dc.ctx, dc.cam, x + 0.5, 0.72, 'F', dc.opts.colors.force, 'center');
}

export function drawSpringLauncher(dc: DrawContext, q: ThirdLawInput): void {
  const { ctx, cam, opts, state } = dc;
  const visible = cam.visible();
  const x1 = state[0] ?? 0;
  const x2 = state[2] ?? 0;
  const w1 = cartWidth(q.m1);
  const w2 = cartWidth(q.m2);
  ground(ctx, cam, 0, opts.colors);
  line(ctx, cam, visible.xMin, 0, visible.xMax, 0, opts.colors.ground, 3);
  spring(ctx, cam, x1 + w1 / 2, 0.2, x2 - w2 / 2, 0.2, opts.colors.spring, 8, 6);
  cart(dc, { x: x1 - w1 / 2, width: w1, label: '', selected: opts.selected === 'platform' });
  cart(dc, { x: x2 - w2 / 2, width: w2, label: '', selected: opts.selected === 'toy' });
  if (opts.vectors) {
    const f = state[4] ?? 0;
    const scale = Math.min(0.15, 0.08 / Math.max(q.k * q.d, 1e-9));
    line(ctx, cam, x1 + w1 / 2, 0.32, x1 + w1 / 2 - f * scale, 0.32, opts.colors.force, 2);
    line(ctx, cam, x2 - w2 / 2, 0.32, x2 - w2 / 2 + f * scale, 0.32, opts.colors.force, 2);
  }
}
