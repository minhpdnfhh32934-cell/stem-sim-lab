import { fmtQty } from '../../common/tex';
import { plain, sym } from '../../common/symbols';
import {
  arrow,
  circle,
  ground,
  line,
  polygon,
  polyline,
  text,
  vectorScale,
} from '../../render/draw';
import type { DrawContext, Params } from '../../types';
import { IS } from '../engine';
import { dumpInput, DUMP_BED_LENGTH, DUMP_CRATE } from './variants';

const hingeX = 0.15;
const hingeY = 0.85;

function bedPoint(theta: number, x: number, y: number) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return { x: hingeX + x * c - y * s, y: hingeY + x * s + y * c };
}

function rectangle(theta: number, x: number, y: number, w: number, h: number) {
  return [
    bedPoint(theta, x - w / 2, y - h / 2),
    bedPoint(theta, x + w / 2, y - h / 2),
    bedPoint(theta, x + w / 2, y + h / 2),
    bedPoint(theta, x - w / 2, y + h / 2),
  ];
}

function wheel(ctx: CanvasRenderingContext2D, dc: DrawContext, x: number) {
  const c = dc.opts.colors;
  circle(ctx, dc.cam, x, 0.38, 0.38, c.text, c.metal, 7);
  circle(ctx, dc.cam, x, 0.38, 0.16, c.metal, c.text, 5);
  for (let i = 0; i < 5; i++) {
    const angle = (2 * Math.PI * i) / 5;
    circle(ctx, dc.cam, x + 0.105 * Math.cos(angle), 0.38 + 0.105 * Math.sin(angle), 0.018, c.text);
  }
}

export function drawDumpBed(dc: DrawContext): void {
  const { ctx, cam, p, state, opts } = dc;
  const c = opts.colors;
  const q = dumpInput(p);
  const theta = q.theta;
  const s = state[IS.s] ?? p.d ?? 0;
  const hinge = { x: hingeX, y: hingeY };
  const tail = bedPoint(theta, -0.15, 0);
  const front = bedPoint(theta, 3.25, 0);

  ground(ctx, cam, 0, c, -0.5, 5.3);
  for (const x of [0.7, 2.7]) wheel(ctx, dc, x);
  line(ctx, cam, 0.1, 0.62, 3.3, 0.62, c.metal, 8);
  line(ctx, cam, 0.15, 0.52, 3.2, 0.52, c.paint, 5);

  polygon(
    ctx,
    cam,
    [
      { x: 3.45, y: 0.62 },
      { x: 4.95, y: 0.62 },
      { x: 4.95, y: 1.95 },
      { x: 4.65, y: 2.12 },
      { x: 3.45, y: 2.12 },
    ],
    c.paint,
    c.text,
  );
  polygon(
    ctx,
    cam,
    [
      { x: 3.58, y: 1.62 },
      { x: 4.54, y: 1.62 },
      { x: 4.6, y: 1.96 },
      { x: 3.58, y: 1.96 },
    ],
    c.stage,
    c.text,
  );
  line(ctx, cam, 4.13, 0.68, 4.13, 1.56, c.metal, 1.2);
  line(ctx, cam, 4.15, 1.14, 4.25, 1.14, c.metal, 1.2);
  circle(ctx, cam, 4.86, 0.95, 0.055, c.carton, c.text);
  circle(ctx, cam, 4.86, 1.14, 0.035, c.ball, c.text);

  // Both boards start at the floor top; the lower near board leaves the crate visible.
  polygon(ctx, cam, rectangle(theta, 1.55, -0.02, DUMP_BED_LENGTH, 0.04), c.metal, c.text);
  polygon(ctx, cam, rectangle(theta, 1.55, 0.175, DUMP_BED_LENGTH, 0.35), c.metal, c.text);
  polygon(ctx, cam, rectangle(theta, 1.55, 0.06, DUMP_BED_LENGTH, 0.12), c.metal, c.text);
  line(ctx, cam, hinge.x, hinge.y - 0.18, front.x, front.y - 0.18, c.metal, 3);

  const cylinderFoot = { x: 1.0, y: 0.62 };
  const cylinderHead = bedPoint(theta, 2.5, 0);
  line(ctx, cam, cylinderFoot.x, cylinderFoot.y, cylinderHead.x, cylinderHead.y, c.metal, 8);
  line(ctx, cam, cylinderFoot.x, cylinderFoot.y, cylinderHead.x, cylinderHead.y, c.text, 1.3);
  circle(ctx, cam, hinge.x, hinge.y, 0.07, c.metal, c.text);

  const tailgateBottom = { x: tail.x, y: tail.y - 0.34 };
  line(ctx, cam, tail.x, tail.y, tailgateBottom.x, tailgateBottom.y, c.metal, 7);

  const lower = bedPoint(theta, s - 0.15, 0);
  line(ctx, cam, tail.x, tail.y, lower.x, lower.y, c.velocity, 1.5, [5, 4]);
  const crateCenter = bedPoint(theta, s + 0.15, 0.3);
  polygon(
    ctx,
    cam,
    rectangle(theta, s + 0.15, 0.3, DUMP_CRATE.length, DUMP_CRATE.height),
    c.wood,
    c.text,
  );
  for (const offset of [-0.1, 0.1]) {
    const a = bedPoint(theta, s + 0.15 + offset, 0.03);
    const b = bedPoint(theta, s + 0.15 + offset, 0.57);
    line(ctx, cam, a.x, a.y, b.x, b.y, c.text, 1.1);
  }
  for (const offset of [-0.25, 0.25]) {
    const a = bedPoint(theta, s + 0.15 + offset, 0.02);
    const b = bedPoint(theta, s + 0.15 + offset, 0.58);
    line(ctx, cam, a.x, a.y, b.x, b.y, c.metal, 2.2);
  }
  for (const plankY of [0.15, 0.3, 0.45]) {
    const a = bedPoint(theta, s - 0.15, plankY);
    const b = bedPoint(theta, s + 0.45, plankY);
    line(ctx, cam, a.x, a.y, b.x, b.y, c.text, 1.1);
  }

  const arc: { x: number; y: number }[] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (theta * i) / 18;
    arc.push({ x: hingeX + 0.7 * Math.cos(a), y: hingeY + 0.7 * Math.sin(a) });
  }
  polyline(ctx, cam, arc, c.muted, 1.3);
  const angleAt = bedPoint(theta / 2, 0.75, 0);
  text(
    ctx,
    cam,
    angleAt.x,
    angleAt.y,
    `θ = ${fmtQty(opts.locale, p.theta ?? 25, 'deg', 2)}`,
    c.text,
  );

  if (!opts.vectors) return;
  const forces = dumpInput(p);
  const n = forces.m * forces.g * Math.cos(theta);
  const friction = state[IS.friction] ?? 0;
  const ref = Math.max(forces.m * forces.g, 1);
  const k = vectorScale(ref, 1.6, 0.32);
  const symbols = sym(opts.locale);
  arrow(
    ctx,
    cam,
    crateCenter.x,
    crateCenter.y,
    0,
    -forces.m * forces.g * k,
    c.force,
    plain(symbols.weight),
  );
  if (n > 1e-9)
    arrow(
      ctx,
      cam,
      crateCenter.x,
      crateCenter.y,
      -Math.sin(theta) * n * k,
      Math.cos(theta) * n * k,
      c.force,
      'N',
    );
  if (Math.abs(friction) > 1e-9)
    arrow(
      ctx,
      cam,
      crateCenter.x,
      crateCenter.y,
      Math.cos(theta) * friction * k,
      Math.sin(theta) * friction * k,
      c.acceleration,
      plain(symbols.friction),
    );
}

export function dumpCrateCenter(p: Params, state: Float64Array) {
  const theta = ((p.theta ?? 25) * Math.PI) / 180;
  return bedPoint(theta, (state[IS.s] ?? p.d ?? 0) + 0.15, 0.3);
}
