import { fmtQty } from '@/physics/common/tex';
import { ground, line, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { TWIN_DROP_DEFAULTS, twinDropDrawRadius } from './variants';

/** Two grounded pads, two release clamps, and point-mass spheres for the 2D fallback. */
export function drawTwinDrop({ ctx, cam, state, p, opts }: DrawContext): void {
  const { colors, locale } = opts;
  const hA = p.hA ?? TWIN_DROP_DEFAULTS.hA;
  const hB = p.hB ?? TWIN_DROP_DEFAULTS.hB;
  const radius = twinDropDrawRadius(Math.max(hA, hB));
  const xA = -0.65;
  const xB = 0.65;
  const top = Math.max(hA, hB) + radius * 2 + 0.4;
  ground(ctx, cam, 0, colors);

  // The tower and its top release bar are apparatus; the differently coloured bars are clamps.
  line(ctx, cam, -1.75, 0, -1.75, top, colors.ground, 5);
  line(ctx, cam, -1.25, 0, -1.25, top, colors.ground, 5);
  for (let y = 1; y < top; y += Math.max(1, top / 12))
    line(ctx, cam, -1.75, y, -1.25, y, colors.ground, 2);
  line(ctx, cam, -1.75, top, xB + 0.2, top, colors.ground, 5);
  for (const [x, height] of [
    [xA, hA],
    [xB, hB],
  ] as const) {
    line(ctx, cam, x - 0.13, top, x + 0.13, top, colors.accent, 4);
    if (opts.time <= 0) line(ctx, cam, x, top, x, height + 2 * radius + 0.14, colors.ground, 2);
  }

  const yA = Math.max(0, state[0] ?? hA) + radius;
  const yB = Math.max(0, state[2] ?? hB) + radius;
  for (const [x, y, fill] of [[xA, yA, colors.body] as const, [xB, yB, colors.bodyAlt] as const]) {
    const point = cam.toScreen(x, y);
    const r = Math.max(15, radius * cam.scale);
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
    steel.addColorStop(0.35, fill);
    steel.addColorStop(1, '#26313a');
    ctx.beginPath();
    ctx.arc(point.sx, point.sy, r, 0, Math.PI * 2);
    ctx.fillStyle = steel;
    ctx.fill();
    ctx.strokeStyle = colors.ground;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Landing pads are painted on the ground and each height has its own clear annotation lane.
  for (const x of [xA, xB]) line(ctx, cam, x - 0.48, 0.02, x + 0.48, 0.02, colors.accent, 5);
  line(ctx, cam, -2.2, 0, -2.2, hA, colors.accent, 1.5);
  line(ctx, cam, 1.9, 0, 1.9, hB, colors.accent, 1.5);
  text(ctx, cam, -2.2, hA / 2, `h_A = ${fmtQty(locale, hA, 'm', 1)}`, colors.text, 'right');
  text(ctx, cam, 1.9, hB / 2, `h_B = ${fmtQty(locale, hB, 'm', 1)}`, colors.text, 'left');
}
