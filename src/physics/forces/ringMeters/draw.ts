import { fmtAnswer, fmtQty } from '@/physics/common/tex';
import { arrow, block, circle, line, polygon, polyline, text } from '@/physics/render/draw';
import type { DrawContext } from '@/physics/types';
import { ringNow } from './engine';
import {
  meterDirection,
  meterLine,
  metersOnBoard,
  readingDecimals,
  readings,
  ringInput,
} from './model';
import { RING_SIZE } from './variants';

/** The board from the front, as in 3D: O at the origin, the cord below it, the meters above. */
export function drawRingMeters({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = ringNow(state, ringInput(p));
  const read = readings(q);
  const decimals = readingDecimals(q.div);
  const { ring, cord, protractor, board, arrowPerNewton: k } = RING_SIZE;
  const arc = (from: number, to: number, r: number) =>
    Array.from({ length: 33 }, (_, i) => {
      const a = from + ((to - from) * i) / 32;
      return { x: r * Math.sin(a), y: r * Math.cos(a) };
    });

  // The board and the protractor printed round O.
  const [x, y0, y1] = [board.width / 2, -board.belowO, board.height - board.belowO];
  polygon(
    ctx,
    cam,
    [
      { x: -x, y: y0 },
      { x, y: y0 },
      { x, y: y1 },
      { x: -x, y: y1 },
    ],
    'transparent',
    c.faint,
  );
  polyline(ctx, cam, arc(-Math.PI, Math.PI, protractor), c.faint, 1);
  for (let deg = 0; deg < 360; deg += 15) {
    const [sin, cos] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
    const inner = protractor - 0.012;
    line(ctx, cam, inner * sin, inner * cos, protractor * sin, protractor * cos, c.faint, 1);
  }

  // The cord down to its magnet.
  line(ctx, cam, 0, -ring, 0, -cord, c.paint, 3.5);
  block(ctx, cam, 0, -cord, 0.05, 0.05, 0, c.muted, c.text);
  text(ctx, cam, 0, -cord, `F_c = ${fmtQty(opts.locale, q.Fc, 'N')}`, c.text, 'left', {
    x: 14,
    y: 8,
  });

  for (const meter of metersOnBoard(q)) {
    const [ux, uy] = meterDirection(meter.side, meter.a);
    const at = meterLine(meter.F);
    const seg = (from: number, to: number, color: string, width: number) => {
      line(ctx, cam, from * ux, from * uy, to * ux, to * uy, color, width);
    };
    seg(at.string[0], at.string[1], c.text, 1.6);
    seg(at.string[1], at.inner, c.muted, 2.5);
    seg(at.inner, at.outer, c.muted, 9);
    block(ctx, cam, at.foot * ux, at.foot * uy, 0.05, 0.05, 0, c.muted, c.text);
    // The pointer, across the tube.
    const [px, py, w] = [at.pointer * ux, at.pointer * uy, 0.03];
    line(ctx, cam, px - w * uy, py + w * ux, px + w * uy, py - w * ux, c.paint, 3);
    // Its reading, on the side away from the other meter.
    const [nx, ny] = [meter.side * uy, -meter.side * ux];
    const mid = (at.inner + at.outer) / 2;
    const label = `${meter.symbol} = ${fmtAnswer(opts.locale, { value: meter.reading, unit: 'N', decimals })}`;
    text(
      ctx,
      cam,
      mid * ux + 0.035 * nx,
      mid * uy + 0.035 * ny,
      label,
      c.text,
      nx < -0.5 ? 'right' : nx > 0.5 ? 'left' : 'center',
      { x: 8 * nx, y: 8 - 10 * ny },
    );
  }
  circle(ctx, cam, 0, 0, ring, 'transparent', opts.selected === 'ring' ? c.accent : c.text, 4);

  // Two angles from the line opposite to the cord.
  line(ctx, cam, 0, 0, 0, protractor + 0.1, c.muted, 1, [4, 4]);
  if (q.two) {
    polyline(ctx, cam, arc(-q.a1, q.a2, 0.085), c.accent, 1.4);
    const angle = (n: 1 | 2, a: number) => {
      const side = n === 1 ? -1 : 1;
      const label = `α_${String(n)} = ${fmtQty(opts.locale, a, 'deg')}`;
      const align = n === 1 ? 'right' : 'left';
      text(ctx, cam, side * protractor, -protractor / 2, label, c.text, align, {
        x: side * 8,
        y: 8,
      });
    };
    angle(1, q.a1);
    angle(2, q.a2);
  }

  if (opts.vectors) {
    const [s1, s2] = [meterDirection(-1, q.a1), meterDirection(1, q.a2)];
    const t1 = { x: read.r1 * s1[0] * k, y: read.r1 * s1[1] * k };
    const t2 = { x: read.r2 * s2[0] * k, y: read.r2 * s2[1] * k };
    const sum = { x: read.x * k, y: read.y * k };
    const O = { x: 0, y: 0 };
    // The parallelogram of the two readings stays on the board while one meter pulls.
    const sides = q.two ? [t1, sum, t2] : [O, t1, sum, t2, O];
    polyline(ctx, cam, sides, c.muted, 1.3, [6, 4]);
    if (q.two) {
      arrow(ctx, cam, 0, 0, t1.x, t1.y, c.force);
      arrow(ctx, cam, 0, 0, t2.x, t2.y, c.force);
      arrow(ctx, cam, 0, 0, sum.x, sum.y, c.accent);
    } else arrow(ctx, cam, 0, 0, 0, read.r * k, c.force);
  }

  const vis = cam.visible();
  const R = fmtAnswer(opts.locale, { value: read.R, unit: 'N', decimals });
  const one = fmtAnswer(opts.locale, { value: read.r, unit: 'N', decimals });
  const head =
    opts.locale === 'vi'
      ? `Hợp lực dựng từ r₁ và r₂: R′ = ${R}   Một lực kế: r = ${one}`
      : `Resultant built from r₁ and r₂: R′ = ${R}   One meter: r = ${one}`;
  text(ctx, cam, vis.xMin, vis.yMax, head, c.muted, 'left', { x: 60, y: 20 });
}
