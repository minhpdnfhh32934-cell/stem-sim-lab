import { fmtQty } from '@/physics/common/tex';
import { fontPx, ground, line, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import {
  TWIN_DROP_2D_PAD_WIDTH,
  TWIN_DROP_DEFAULTS,
  twinDropDrawRadius,
  twinDropSeparation,
} from './variants';

/** Two steel shots, each held by a clamp on its own tower bracket. */
export function drawTwinDrop({ ctx, cam, state, p, opts }: DrawContext): void {
  const { colors, locale } = opts;
  const h1 = p.h1 ?? TWIN_DROP_DEFAULTS.h1;
  const h2 = p.h2 ?? TWIN_DROP_DEFAULTS.h2;
  const r1 = twinDropDrawRadius(p.m1 ?? TWIN_DROP_DEFAULTS.m1);
  const r2 = twinDropDrawRadius(p.m2 ?? TWIN_DROP_DEFAULTS.m2);
  const separation = twinDropSeparation(r1, r2, TWIN_DROP_2D_PAD_WIDTH);
  const x1 = -separation / 2;
  const x2 = separation / 2;
  const bar1 = h1 + 2 * r1 + 0.24;
  const bar2 = h2 + 2 * r2 + 0.24;
  const top = Math.max(bar1, bar2) + 0.3;
  // Each mass stands on the outer side of its shot (as in 3D): the tower and the lines of h₁ and h₂
  // leave that much room whatever the scale.
  const name = parseFloat(fontPx(56)) / cam.scale;
  const towerRight = Math.min(-1.25, x1 - r1 - name);
  const towerLeft = towerRight - 0.5;
  const h1Line = towerLeft - 0.45;
  const h2Line = Math.max(1.9, x2 + r2 + name);
  const released = opts.time > 0;

  ground(ctx, cam, 0, colors);
  line(ctx, cam, towerLeft, 0, towerLeft, top, colors.wood, 5);
  line(ctx, cam, towerRight, 0, towerRight, top, colors.wood, 5);
  for (let y = 1; y < top; y += Math.max(1, top / 12))
    line(ctx, cam, towerLeft, y, towerRight, y, colors.wood, 2);

  for (const [x, height, radius] of [
    [x1, h1, r1],
    [x2, h2, r2],
  ] as const) {
    const barY = height + 2 * radius + 0.24;
    line(ctx, cam, towerRight, barY, x + 0.18, barY, colors.metal, 5);
    const spread = released ? 0.16 : 0;
    line(ctx, cam, x - 0.12 - spread, barY - 0.05, x - 0.12 - spread, barY + 0.05, colors.paint, 4);
    line(ctx, cam, x + 0.12 + spread, barY - 0.05, x + 0.12 + spread, barY + 0.05, colors.paint, 4);
    if (!released) line(ctx, cam, x, barY, x, height + 2 * radius, colors.metal, 4);
  }

  // Each shot has its colour on its pad, its outline and its height, as its curve in the graphs.
  for (const [x, color] of [
    [x1, colors.body],
    [x2, colors.bodyAlt],
  ] as const)
    line(
      ctx,
      cam,
      x - TWIN_DROP_2D_PAD_WIDTH / 2,
      0.02,
      x + TWIN_DROP_2D_PAD_WIDTH / 2,
      0.02,
      color,
      5,
    );

  const y1 = Math.max(0, state[0] ?? h1) + r1;
  const y2 = Math.max(0, state[2] ?? h2) + r2;
  for (const [x, y, radius, color] of [
    [x1, y1, r1, colors.body],
    [x2, y2, r2, colors.bodyAlt],
  ] as const) {
    const point = cam.toScreen(x, y);
    const r = radius * cam.scale;
    ctx.save();
    const steel = ctx.createRadialGradient(
      point.sx - r * 0.35,
      point.sy - r * 0.4,
      r * 0.08,
      point.sx,
      point.sy,
      r,
    );
    steel.addColorStop(0, '#f5f7f8');
    steel.addColorStop(0.35, colors.metal);
    steel.addColorStop(1, '#26313a');
    ctx.beginPath();
    ctx.arc(point.sx, point.sy, r, 0, Math.PI * 2);
    ctx.fillStyle = steel;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Which shot is the heavier one: its mass goes with it, under the clamp's bar and above the ground.
  for (const [x, y, radius, bar, mass, side] of [
    [x1, y1, r1, bar1, p.m1 ?? TWIN_DROP_DEFAULTS.m1, -1],
    [x2, y2, r2, bar2, p.m2 ?? TWIN_DROP_DEFAULTS.m2, 1],
  ] as const)
    text(ctx, cam, x, y, fmtQty(locale, mass, 'kg', 3), colors.text, side < 0 ? 'right' : 'left', {
      x: side * (radius * cam.scale + 5),
      y: Math.min(Math.max(7, 18 - (bar - y) * cam.scale), y * cam.scale - 2),
    });

  line(ctx, cam, h1Line, 0, h1Line, h1, colors.body, 2);
  line(ctx, cam, h2Line, 0, h2Line, h2, colors.bodyAlt, 2);
  text(ctx, cam, h1Line, h1 / 2, `h₁ = ${fmtQty(locale, h1, 'm')}`, colors.text, 'right', {
    x: -10,
    y: 6,
  });
  text(ctx, cam, h2Line, h2 / 2, `h₂ = ${fmtQty(locale, h2, 'm')}`, colors.text, 'left', {
    x: 10,
    y: 6,
  });
}
