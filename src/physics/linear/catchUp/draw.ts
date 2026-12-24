import { fmtQty } from '@/physics/common/tex';
import { arrow, block, circle, line, text } from '@/physics/render/draw';
import type { DrawContext, Params, WorldBounds } from '@/physics/types';
import { CARRIER_DIMENSIONS } from '@/physics/view3d/carrierDimensions';
import { catchUpInput, catchUpSpan, LANE_LENGTH, SPEED_ARROW } from './model';

const LANE_A = 0.43;
const LANE_B = -0.43;

export function catchUpBounds(params: Params): WorldBounds {
  // The room above keeps the name of the lane's end under the 3D / 2D switch.
  return { ...catchUpSpan(catchUpInput(params)), yMin: -1.2, yMax: 1.6 };
}

function robot(
  dc: DrawContext,
  frontX: number,
  laneY: number,
  name: 'A' | 'B',
  color: string,
): void {
  const { ctx, cam, opts } = dc;
  const dims = CARRIER_DIMENSIONS;
  const centerX = frontX - dims.length / 2;
  const bodyBottom = dims.wheelRadius * 2;
  const bodyHeight = dims.height - bodyBottom;
  block(
    ctx,
    cam,
    centerX,
    laneY + bodyBottom + bodyHeight / 2,
    dims.length,
    bodyHeight,
    0,
    opts.selected === `car${name}` ? opts.colors.accent : color,
    opts.colors.text,
    name,
  );
  for (const offset of [-dims.wheelBase / 2, dims.wheelBase / 2])
    circle(
      ctx,
      cam,
      centerX + offset,
      laneY + dims.wheelRadius,
      dims.wheelRadius,
      opts.colors.ground,
      opts.colors.text,
      1.5,
    );
  line(ctx, cam, frontX, laneY + 0.12, frontX, laneY + dims.height, opts.colors.accent, 2);
}

export function drawCatchUp(dc: DrawContext): void {
  const { ctx, cam, state, opts } = dc;
  const colors = opts.colors;
  const xA = state[0] ?? 0;
  const xB = state[4] ?? 0;
  for (const lane of [LANE_A, LANE_B])
    line(ctx, cam, 0, lane, LANE_LENGTH, lane, colors.muted, 1.5);
  line(ctx, cam, 0, LANE_B, 0, 0.9, colors.text, 1.5);
  line(ctx, cam, LANE_LENGTH, LANE_B, LANE_LENGTH, 0.9, colors.text, 1.5);
  text(ctx, cam, 0, 0.95, '0 m', colors.muted, 'center');
  text(ctx, cam, LANE_LENGTH, 0.95, `${LANE_LENGTH} m`, colors.muted, 'center');
  robot(dc, xA, LANE_A, 'A', colors.body);
  robot(dc, xB, LANE_B, 'B', colors.bodyAlt);
  if (opts.vectors)
    for (const [front, speed, lane] of [
      [xA, state[1] ?? 0, LANE_A],
      [xB, state[5] ?? 0, LANE_B],
    ] as const)
      if (speed !== 0)
        arrow(
          ctx,
          cam,
          front,
          lane + CARRIER_DIMENSIONS.height * 0.7,
          speed * SPEED_ARROW,
          0,
          colors.velocity,
          'v',
        );

  const left = Math.min(xA, xB);
  const right = Math.max(xA, xB);
  const bracketY = -0.78;
  line(ctx, cam, left, bracketY, right, bracketY, colors.accent, 2);
  line(ctx, cam, left, bracketY - 0.08, left, bracketY + 0.08, colors.accent, 2);
  line(ctx, cam, right, bracketY - 0.08, right, bracketY + 0.08, colors.accent, 2);
  text(
    ctx,
    cam,
    (left + right) / 2,
    bracketY,
    `Δx = ${fmtQty(opts.locale, right - left, 'm')}`,
    colors.accent,
    'center',
    { x: 0, y: 24 },
  );
}
