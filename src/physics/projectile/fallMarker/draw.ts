import { fmtQty } from '@/physics/common/tex';
import { ground, line, polygon, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { PS } from '@/physics/projectile/engine';
import {
  FALL_MARKER_BAND_WIDTH,
  FALL_MARKER_DEFAULTS,
  FALL_MARKER_HEIGHT,
  fallMarkerDrawRadius,
} from './variants';

/** Draws a wood tower, a painted band and flag, and the moving steel shot. */
export function drawFallMarker({ ctx, cam, state, p, opts }: DrawContext): void {
  const { colors, locale } = opts;
  const mark = p.s ?? FALL_MARKER_DEFAULTS.s;
  const radius = fallMarkerDrawRadius(p.m ?? FALL_MARKER_DEFAULTS.m);
  const towerX = -0.65;
  const towerHalfWidth = 0.09;
  const markerY = FALL_MARKER_HEIGHT - mark;
  const ballY = Math.max(0, state[PS.y] ?? FALL_MARKER_HEIGHT) + radius;
  const released = opts.time > 0;
  const releaseBarY = FALL_MARKER_HEIGHT + 2 * radius + 0.38;

  ground(ctx, cam, 0, colors);
  line(ctx, cam, towerX - towerHalfWidth, 0, towerX - towerHalfWidth, releaseBarY, colors.wood, 5);
  line(ctx, cam, towerX + towerHalfWidth, 0, towerX + towerHalfWidth, releaseBarY, colors.wood, 5);
  for (let y = 0.5; y < releaseBarY; y += 1)
    line(ctx, cam, towerX - towerHalfWidth, y, towerX + towerHalfWidth, y, colors.wood, 2);

  // The mark of the 3D view: a yellow and white band round the tower, and a flag of both colours.
  const patch = (x0: number, x1: number, y0: number, y1: number, fill: string) => {
    polygon(
      ctx,
      cam,
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
      fill,
      colors.text,
    );
  };
  const band = Math.max(6 / cam.scale, FALL_MARKER_BAND_WIDTH) / 2;
  patch(towerX - 0.18, towerX, markerY - band, markerY + band, colors.body);
  patch(towerX, towerX + 0.18, markerY - band, markerY + band, colors.panel);
  // The 0.5 m arm reaches beside the path; the 0.5 m flag stays easy to see in the compact view.
  const flagX = towerX + towerHalfWidth + 0.5;
  if (markerY >= 0.25) {
    line(ctx, cam, towerX + 0.18, markerY, flagX, markerY, colors.text, 3);
    patch(flagX, flagX + 0.24, markerY, markerY + 0.25, colors.body);
    patch(flagX, flagX + 0.24, markerY - 0.25, markerY, colors.panel);
    line(ctx, cam, flagX, markerY - 0.25, flagX, markerY + 0.25, colors.text, 3);
  }

  // One top bar and clamp hold the shot until t > 0; the open jaw remains out of the way.
  line(ctx, cam, towerX + towerHalfWidth, releaseBarY, 0, releaseBarY, colors.metal, 5);
  const clampShift = released ? 0.14 : 0;
  line(ctx, cam, -0.1 + clampShift, releaseBarY, -0.02 + clampShift, releaseBarY, colors.paint, 4);
  line(ctx, cam, 0.02 + clampShift, releaseBarY, 0.1 + clampShift, releaseBarY, colors.paint, 4);
  if (!released)
    line(ctx, cam, 0, releaseBarY, 0, FALL_MARKER_HEIGHT + 2 * radius, colors.metal, 4);

  const center = cam.toScreen(0, ballY);
  const radiusPx = radius * cam.scale;
  ctx.save();
  const gradient = ctx.createRadialGradient(
    center.sx - radiusPx * 0.35,
    center.sy - radiusPx * 0.42,
    radiusPx * 0.1,
    center.sx,
    center.sy,
    radiusPx,
  );
  gradient.addColorStop(0, '#f4f7fa');
  gradient.addColorStop(0.42, colors.metal);
  gradient.addColorStop(1, '#273341');
  ctx.beginPath();
  ctx.arc(center.sx, center.sy, radiusPx, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = colors.wood;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  const distance = (y0: number, y1: number, x: number, label: string) => {
    line(ctx, cam, x, y0, x, y1, colors.accent, 1.5);
    line(ctx, cam, x - 0.05, y0, x + 0.05, y0, colors.accent, 1.5);
    line(ctx, cam, x - 0.05, y1, x + 0.05, y1, colors.accent, 1.5);
    const left = x < towerX;
    text(ctx, cam, x, (y0 + y1) / 2, label, colors.text, left ? 'right' : 'left', {
      x: left ? -10 : 10,
      y: 6,
    });
  };
  distance(0, FALL_MARKER_HEIGHT, -1.08, `H = ${fmtQty(locale, FALL_MARKER_HEIGHT, 'm')}`);
  if (mark > 0.7 && FALL_MARKER_HEIGHT - mark > 1.3)
    distance(markerY, FALL_MARKER_HEIGHT, 0.74, `s = ${fmtQty(locale, mark, 'm')}`);
  if (FALL_MARKER_HEIGHT - mark > 0.7 && mark > 1.3)
    distance(0, markerY, 1.38, `H − s = ${fmtQty(locale, FALL_MARKER_HEIGHT - mark, 'm')}`);
}
