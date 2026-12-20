import { fmtQty } from '@/physics/common/tex';
import { ground, line, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { PS } from '@/physics/projectile/engine';
import { FALL_MARKER_DRAW_RADIUS, FALL_MARKER_HEIGHT } from './variants';

/** Draws the tower, its painted marker band, and the moving ball for the 2D fallback. */
export function drawFallMarker({ ctx, cam, state, p, opts }: DrawContext): void {
  const { colors, locale } = opts;
  const mark = p.s ?? FALL_MARKER_HEIGHT / 2;
  const towerX = -0.62;
  const towerHalfWidth = 0.09;
  const ballY = Math.max(0, state[PS.y] ?? FALL_MARKER_HEIGHT) + FALL_MARKER_DRAW_RADIUS;

  ground(ctx, cam, 0, colors);
  line(
    ctx,
    cam,
    towerX - towerHalfWidth,
    0,
    towerX - towerHalfWidth,
    FALL_MARKER_HEIGHT,
    colors.ground,
    4,
  );
  line(
    ctx,
    cam,
    towerX + towerHalfWidth,
    0,
    towerX + towerHalfWidth,
    FALL_MARKER_HEIGHT,
    colors.ground,
    4,
  );
  for (let y = 0.5; y < FALL_MARKER_HEIGHT; y += 1) {
    line(ctx, cam, towerX - towerHalfWidth, y, towerX + towerHalfWidth, y, colors.ground, 2);
  }

  const markerY = FALL_MARKER_HEIGHT - mark;
  line(ctx, cam, towerX - 0.16, markerY, towerX + 0.16, markerY, colors.accent, 5);
  line(ctx, cam, towerX + 0.16, markerY, towerX + 0.34, markerY + 0.12, colors.accent, 4);

  const start = cam.toScreen(0, ballY);
  const radiusPx = Math.max(15, FALL_MARKER_DRAW_RADIUS * cam.scale);
  ctx.save();
  const gradient = ctx.createRadialGradient(
    start.sx - radiusPx * 0.35,
    start.sy - radiusPx * 0.42,
    radiusPx * 0.1,
    start.sx,
    start.sy,
    radiusPx,
  );
  gradient.addColorStop(0, '#f4f7fa');
  gradient.addColorStop(0.28, colors.body);
  gradient.addColorStop(1, '#273341');
  ctx.beginPath();
  ctx.arc(start.sx, start.sy, radiusPx, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = colors.ground;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const distance = (y0: number, y1: number, x: number, label: string) => {
    line(ctx, cam, x, y0, x, y1, colors.accent, 1.5);
    line(ctx, cam, x - 0.05, y0, x + 0.05, y0, colors.accent, 1.5);
    line(ctx, cam, x - 0.05, y1, x + 0.05, y1, colors.accent, 1.5);
    text(ctx, cam, x, (y0 + y1) / 2, label, colors.text, x < towerX ? 'right' : 'left');
  };
  distance(0, FALL_MARKER_HEIGHT, -1.08, `H = ${fmtQty(locale, FALL_MARKER_HEIGHT, 'm', 1)}`);
  if (mark > 0.7 && FALL_MARKER_HEIGHT - mark > 1.3)
    distance(markerY, FALL_MARKER_HEIGHT, 0.74, `s = ${fmtQty(locale, mark, 'm', 1)}`);
  if (FALL_MARKER_HEIGHT - mark > 0.7 && mark > 1.3)
    distance(0, markerY, 1.38, `H − s = ${fmtQty(locale, FALL_MARKER_HEIGHT - mark, 'm', 1)}`);
}
