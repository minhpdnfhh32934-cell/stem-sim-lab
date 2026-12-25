import { fmtQty } from '@/physics/common/tex';
import { arrow, block, circle, ground, line, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { CARRIER_DIMENSIONS } from '@/physics/view3d/carrierDimensions';
import { goAndReturnInput } from './model';

/** `rise` lifts the end cone's name over the others': the cones may stand 10 cm apart. */
function cone(dc: DrawContext, x: number, label: string, color: string, rise = 0): void {
  const { ctx, cam } = dc;
  const h = 0.3;
  const r = 0.1;
  line(ctx, cam, x - r, 0, x, h, color, 2);
  line(ctx, cam, x, h, x + r, 0, color, 2);
  line(ctx, cam, x - r, 0, x + r, 0, color, 2);
  text(ctx, cam, x, h + 0.04, label, color, 'center', { x: 0, y: -6 - rise });
}

export function drawGoAndReturn(dc: DrawContext): void {
  const { ctx, cam, state, p, opts } = dc;
  const c = opts.colors;
  const model = goAndReturnInput(p);
  const x = state[0] ?? 0;
  ground(ctx, cam, 0, c);
  line(ctx, cam, 0, 0.025, model.L1, 0.025, c.muted, 2, [5, 4]);
  if (model.L2 > 0) line(ctx, cam, model.L1, 0.025, model.L1 - model.L2, 0.025, c.accent, 2);
  cone(dc, 0, '0', c.muted);
  cone(dc, model.L1, fmtQty(opts.locale, model.L1, 'm'), c.accent);
  const end = model.L1 - model.L2;
  // Back at the start, or never backed up: that cone already has its name.
  const named = Math.abs(end) >= 0.05 && model.L2 >= 0.05;
  cone(dc, end, named ? fmtQty(opts.locale, end, 'm') : '', c.bodyAlt, 18);

  const bodyBottom = CARRIER_DIMENSIONS.wheelRadius * 2;
  const bodyHeight = CARRIER_DIMENSIONS.height - bodyBottom;
  block(
    ctx,
    cam,
    x,
    bodyBottom + bodyHeight / 2,
    CARRIER_DIMENSIONS.length,
    bodyHeight,
    0,
    opts.selected === 'robot' ? c.accent : c.body,
    c.text,
  );
  for (const wheel of [-CARRIER_DIMENSIONS.wheelBase / 2, CARRIER_DIMENSIONS.wheelBase / 2])
    circle(
      ctx,
      cam,
      x + wheel,
      CARRIER_DIMENSIONS.wheelRadius,
      CARRIER_DIMENSIONS.wheelRadius,
      c.ground,
      c.text,
      2,
    );
  circle(ctx, cam, x, bodyBottom + bodyHeight * 0.48, 0.025, c.accent, c.text, 1);
  line(ctx, cam, x, 0, x, 0.05, c.accent, 1.5);
  if (x !== 0) arrow(ctx, cam, 0, -0.12, x, 0, c.velocity, 'd');
}
