import { arrow, ground, line, text, vectorScale } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import { kiteBalanceInput, kiteForces, kiteLayout, kitePointer, kiteTail } from './model';
import { KITE_LENGTH, KITE_TAIL_LENGTH } from './variants';

function dashedArrow(
  ctx: CanvasRenderingContext2D,
  cam: DrawContext['cam'],
  x: number,
  y: number,
  dx: number,
  dy: number,
  color: string,
) {
  line(ctx, cam, x, y, x + dx, y + dy, color, 1.2, [5, 4]);
  const angle = Math.atan2(dy, dx);
  const head = Math.min(0.16, Math.hypot(dx, dy) * 0.25);
  line(
    ctx,
    cam,
    x + dx,
    y + dy,
    x + dx - head * Math.cos(angle - 0.48),
    y + dy - head * Math.sin(angle - 0.48),
    color,
    1.2,
  );
  line(
    ctx,
    cam,
    x + dx,
    y + dy,
    x + dx - head * Math.cos(angle + 0.48),
    y + dy - head * Math.sin(angle + 0.48),
    color,
    1.2,
  );
}

/** The same side view as in 3D: the wind blows to the right, the sail is seen on its edge. */
export function drawKiteBalance({ ctx, cam, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = kiteBalanceInput(p);
  const f = kiteForces(q);
  const { stake, balanceEnd, bridle, centre, tangent } = kiteLayout(q);
  const [sx, sy] = stake;
  const [kx, ky] = centre;
  const ux = Math.cos(q.theta);
  const uy = Math.sin(q.theta);

  ground(ctx, cam, 0, c, -1.1, Math.max(5, kx + KITE_TAIL_LENGTH + 0.6));
  // The stake and the spring balance hooked on it; its pointer moves with T.
  line(ctx, cam, sx, 0, sx, sy + 0.05, c.muted, 5);
  line(ctx, cam, sx, sy, balanceEnd[0], balanceEnd[1], c.muted, 7);
  const pointer = kitePointer(q.T);
  const px = sx + pointer * ux;
  const py = sy + pointer * uy;
  line(ctx, cam, px - 0.07 * uy, py + 0.07 * ux, px + 0.07 * uy, py - 0.07 * ux, c.paint, 3);
  text(ctx, cam, sx, sy / 2, `T = ${fmtQty(opts.locale, q.T, 'N')}`, c.text, 'left', {
    x: 12,
    y: 0,
  });
  // The taut string and the two legs of the bridle.
  line(ctx, cam, balanceEnd[0], balanceEnd[1], bridle[0], bridle[1], c.text, 1.8);
  const half = KITE_LENGTH / 2;
  const nose = { x: kx + half * tangent[0], y: ky + half * tangent[1] };
  const end = { x: kx - half * tangent[0], y: ky - half * tangent[1] };
  for (const to of [nose, end]) line(ctx, cam, bridle[0], bridle[1], to.x, to.y, c.text, 1.2);
  line(ctx, cam, nose.x, nose.y, kx, ky, c.paint, 6);
  line(ctx, cam, kx, ky, end.x, end.y, c.carton, 6);
  // The tail streams with the wind and sags a little.
  let last = kiteTail(q, 0);
  for (let i = 1; i <= 12; i += 1) {
    const at = kiteTail(q, i / 12);
    line(ctx, cam, last[0], last[1], at[0], at[1], c.text, 1.3);
    last = at;
  }
  for (let i = 1; i <= 5; i += 1) {
    const [x, y] = kiteTail(q, i / 5);
    line(ctx, cam, x - 0.05, y - 0.07, x + 0.05, y + 0.07, c.paint, 2.5);
    line(ctx, cam, x - 0.05, y + 0.07, x + 0.05, y - 0.07, c.paint, 2.5);
  }
  // Three streamers on a post show where the wind blows.
  line(ctx, cam, -0.65, 0, -0.65, 2.1, c.muted, 3);
  for (const y of [1.85, 1.98, 2.1]) line(ctx, cam, -0.65, y, -0.3, y - 0.07, c.paint, 2.3);

  const arc = (a: number) => [sx + 0.8 * Math.cos(a), sy + 0.8 * Math.sin(a)] as const;
  line(ctx, cam, sx, sy, sx + 0.95, sy, c.muted, 1, [4, 4]);
  for (let i = 0; i < 18; i += 1) {
    const [x0, y0] = arc((q.theta * i) / 18);
    const [x1, y1] = arc((q.theta * (i + 1)) / 18);
    line(ctx, cam, x0, y0, x1, y1, c.muted, 1.25);
  }
  const [ax, ay] = arc(q.theta / 2);
  text(ctx, cam, ax, ay, `θ = ${fmtQty(opts.locale, q.theta, 'deg')}`, c.text, 'left', {
    x: 8,
    y: 0,
  });

  if (opts.vectors) {
    const k = vectorScale(Math.max(f.weight, q.T, f.airForce), 9, 0.2);
    dashedArrow(ctx, cam, kx, ky, f.drag * k, f.lift * k, c.accent);
    // Each name keeps its own side of its tip: they stay apart where the tips are close together.
    const names = [
      [f.drag * k, f.lift * k, 'R', c.accent, 'left', 8, -8],
      [0, f.lift * k, 'F_L', c.acceleration, 'right', -8, -8],
      [f.drag * k, 0, 'F_D', c.acceleration, 'left', 14, 10],
      [0, -f.weight * k, plain(sym(opts.locale).weight), c.force, 'center', 0, 30],
      [-q.T * ux * k, -q.T * uy * k, 'T', c.force, 'right', -14, 10],
    ] as const;
    for (const [dx, dy, name, color, side, x, y] of names) {
      if (name !== 'R') arrow(ctx, cam, kx, ky, dx, dy, color); // R is the dashed one
      text(ctx, cam, kx + dx, ky + dy, name, color, side, { x, y });
    }
  }
}
