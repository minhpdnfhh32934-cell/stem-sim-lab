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
import {
  dumpInput,
  DUMP_BED_DEFAULTS,
  DUMP_BED_LENGTH,
  DUMP_CRATE,
  DUMP_TRUCK_LAYOUT,
} from './variants';

function bedPoint(theta: number, x: number, y: number) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return {
    x: DUMP_TRUCK_LAYOUT.hinge.x + x * c - y * s,
    y: DUMP_TRUCK_LAYOUT.hinge.y + x * s + y * c,
  };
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
  const hinge = DUMP_TRUCK_LAYOUT.hinge;
  const tail = bedPoint(theta, -0.15, 0);
  const front = bedPoint(theta, DUMP_BED_LENGTH - 0.15, 0);

  ground(ctx, cam, 0, c, -0.5, DUMP_TRUCK_LAYOUT.rails.endX + 0.4);
  for (const x of [DUMP_TRUCK_LAYOUT.rearAxleX, DUMP_TRUCK_LAYOUT.frontAxleX]) wheel(ctx, dc, x);
  line(
    ctx,
    cam,
    DUMP_TRUCK_LAYOUT.rails.startX,
    DUMP_TRUCK_LAYOUT.rails.top,
    DUMP_TRUCK_LAYOUT.rails.endX,
    DUMP_TRUCK_LAYOUT.rails.top,
    c.metal,
    8,
  );
  line(
    ctx,
    cam,
    DUMP_TRUCK_LAYOUT.rails.startX,
    DUMP_TRUCK_LAYOUT.rails.bottom,
    DUMP_TRUCK_LAYOUT.rails.endX,
    DUMP_TRUCK_LAYOUT.rails.bottom,
    c.paint,
    5,
  );
  for (const x of [DUMP_TRUCK_LAYOUT.rearAxleX, DUMP_TRUCK_LAYOUT.frontAxleX])
    line(ctx, cam, x, 0.38, x, DUMP_TRUCK_LAYOUT.rails.bottom, c.metal, 4);

  // The side of the 3D cab: windscreen leaning back, one window behind it.
  const cab = DUMP_TRUCK_LAYOUT.cab;
  const [back, nose, roof] = [cab.startX, cab.startX + cab.length, cab.bottom + cab.height];
  polygon(
    ctx,
    cam,
    [
      { x: back, y: cab.bottom },
      { x: nose, y: cab.bottom },
      { x: nose, y: 1.72 },
      { x: nose - 0.34, y: roof },
      { x: back + 0.1, y: roof },
      { x: back, y: roof - 0.12 },
    ],
    c.paint,
    c.text,
  );
  polygon(
    ctx,
    cam,
    [
      { x: back + 0.42, y: 1.77 },
      { x: nose - 0.16, y: 1.77 },
      { x: nose - 0.44, y: roof - 0.17 },
      { x: back + 0.42, y: roof - 0.17 },
    ],
    c.stage,
    c.text,
  );
  line(ctx, cam, back + 0.36, 0.98, back + 0.36, roof - 0.1, c.text, 1.2);
  line(ctx, cam, back + 0.47, 1.52, back + 0.63, 1.52, c.text, 2);
  line(ctx, cam, DUMP_TRUCK_LAYOUT.bumperX, 0.78, DUMP_TRUCK_LAYOUT.bumperX, 1.06, c.metal, 7);

  // Both boards start at the floor top; the lower near board leaves the crate visible.
  polygon(ctx, cam, rectangle(theta, 1.55, -0.02, DUMP_BED_LENGTH, 0.04), c.metal, c.text);
  polygon(ctx, cam, rectangle(theta, 1.55, 0.175, DUMP_BED_LENGTH, 0.35), c.metal, c.text);
  polygon(ctx, cam, rectangle(theta, 1.55, 0.06, DUMP_BED_LENGTH, 0.12), c.metal, c.text);
  line(ctx, cam, hinge.x, hinge.y - 0.18, front.x, front.y - 0.18, c.metal, 3);

  const cylinderFoot = { x: 1.65, y: DUMP_TRUCK_LAYOUT.rails.top - 0.04 };
  const cylinderHead = bedPoint(theta, 2.35, -0.04);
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
    arc.push({ x: hinge.x + 0.7 * Math.cos(a), y: hinge.y + 0.7 * Math.sin(a) });
  }
  polyline(ctx, cam, arc, c.muted, 1.3);
  // Under the frame, between the wheels: inside the angle, the bed and the ram would cross it.
  const angle = `θ = ${fmtQty(opts.locale, q.theta, 'deg', 3)}`;
  text(ctx, cam, 1.2, DUMP_TRUCK_LAYOUT.rails.bottom, angle, c.text, 'left', { x: 0, y: 18 });

  if (!opts.vectors) return;
  const forces = dumpInput(p);
  const n = forces.m * forces.g * Math.cos(theta);
  const friction = state[IS.friction] ?? 0;
  const ref = Math.max(forces.m * forces.g, 1);
  // The weight is 0.9 m long: three times the half of the crate that would hide a shorter one.
  const k = vectorScale(ref, 1, 0.9);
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
  // Along the bed from the crate's edge, on the floor where the crate rubs.
  const edge = bedPoint(theta, s + 0.15 + (Math.sign(friction) * DUMP_CRATE.length) / 2, 0.05);
  if (Math.abs(friction) > 1e-9)
    arrow(
      ctx,
      cam,
      edge.x,
      edge.y,
      Math.cos(theta) * friction * k,
      Math.sin(theta) * friction * k,
      c.acceleration,
      plain(symbols.friction),
    );
}

export function dumpCrateCenter(p: Params, state: Float64Array) {
  const theta = p.theta ?? DUMP_BED_DEFAULTS.theta;
  return bedPoint(theta, (state[IS.s] ?? p.d ?? 0) + 0.15, 0.3);
}
