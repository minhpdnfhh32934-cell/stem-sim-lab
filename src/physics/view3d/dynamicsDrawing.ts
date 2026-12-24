/** Compact 2D outlines for the Newton equipment, including low-tier rendering. */
import { arrow, block, circle, forceArrow, ground, line, spring, text } from '../render/draw';
import { fmtQty } from '../common/tex';
import type { DrawContext } from '../types';
import {
  cartWidth,
  contactTime,
  stateAt,
  thirdLawInput,
  type ThirdLawInput,
} from '../thirdlaw/model';
import { cargoArrival } from '../incline/cargoTow/variants';
import { coastingArrival } from '../incline/coastingCart/variants';
import { TL, runLength } from '../thirdlaw/engine';
import { CART_VECTORS, cartLabels, cartVectors } from './cartArrows';
import { WINCH_AXIS_Y, springVisualState, timerReading, towRopeEndpoints } from './dynamicsProps';

const TROLLEY_LENGTH = 0.9;
const WHEEL_RADIUS = 0.065;

function course(dc: DrawContext, length: number): void {
  const { ctx, cam, opts } = dc;
  const c = opts.colors;
  ground(ctx, cam, 0, c);
  line(ctx, cam, 0, 0, length, 0, c.ground, 2);
  line(ctx, cam, 0, -0.02, 0, 0.18, c.muted, 2);
  line(ctx, cam, length, -0.02, length, 0.18, c.muted, 2);
  text(ctx, cam, 0, -0.3, '0 m', c.muted, 'center');
  text(ctx, cam, length, -0.3, fmtQty(opts.locale, length, 'm', 2), c.muted, 'center');
  // The stage's own axis numbers the metres between the two lines.
  for (let i = 1; i <= 3; i++) {
    const x = (length * i) / 4;
    line(ctx, cam, x, -0.1, x, 0.1, c.muted, 1.5);
  }
}

function wheel(
  dc: DrawContext,
  x: number,
  y: number,
  radius: number,
  angle: number,
  hubRadius: number,
): void {
  const { ctx, cam, opts } = dc;
  circle(ctx, cam, x, y, radius, opts.colors.text, opts.colors.text, 3);
  circle(ctx, cam, x, y, hubRadius, opts.colors.panel, opts.colors.text, 2);
  line(
    ctx,
    cam,
    x,
    y,
    x + hubRadius * Math.cos(angle),
    y + hubRadius * Math.sin(angle),
    opts.colors.text,
    1.4,
  );
}

function trolley(
  dc: DrawContext,
  o: { frontX: number; distance: number; load: 'basket' | 'boxes' },
): void {
  const { ctx, cam, opts } = dc;
  const c = opts.colors;
  const backX = o.frontX - TROLLEY_LENGTH;
  const center = backX + TROLLEY_LENGTH / 2;
  const deckTop = 0.2;
  const wheelAngle = -o.distance / WHEEL_RADIUS;
  block(ctx, cam, center, 0.1875, TROLLEY_LENGTH, 0.025, 0, c.wood, c.text);
  line(ctx, cam, backX + 0.02, 0.145, o.frontX - 0.02, 0.145, c.text, 3);
  const handleX = backX + 0.02;
  line(ctx, cam, handleX, deckTop, handleX, 0.95, c.muted, 5);
  line(ctx, cam, handleX - 0.035, 0.6, handleX + 0.035, 0.6, c.muted, 4);
  circle(ctx, cam, handleX, 0.95, 0.018, c.text, c.text, 2);
  for (const offset of [-0.34, 0.34])
    wheel(dc, center + offset, WHEEL_RADIUS, WHEEL_RADIUS, wheelAngle, 0.038);

  if (o.load === 'basket') {
    const left = backX + 0.05;
    const right = o.frontX - 0.05;
    const rim = deckTop + 0.38;
    for (const y of [deckTop + 0.004, deckTop + 0.19, rim - 0.004])
      line(ctx, cam, left, y, right, y, c.muted, 1.1);
    for (let i = 0; i <= 10; i++) {
      const x = left + ((right - left) * i) / 10;
      line(ctx, cam, x, deckTop, x, rim, c.muted, 1);
    }
    for (const [x, y] of [
      [center - 0.17, 0.32],
      [center + 0.17, 0.32],
      [center - 0.28, 0.533307],
      [center + 0.28, 0.533307],
    ] as const) {
      circle(ctx, cam, x, y, 0.12, c.ball, c.text, 2);
      line(ctx, cam, x - 0.065, y, x + 0.065, y, c.text, 1);
    }
  } else {
    const boxes = [
      { x: center - 0.22, y: 0.4, length: 0.42, height: 0.4 },
      { x: center + 0.19, y: 0.4, length: 0.36, height: 0.4 },
      { x: center - 0.22, y: 0.77, length: 0.34, height: 0.34 },
    ];
    for (const box of boxes) {
      block(ctx, cam, box.x, box.y, box.length, box.height, 0.03, c.carton, c.text);
      line(
        ctx,
        cam,
        box.x - box.length / 2,
        box.y + box.height / 2 + 0.004,
        box.x + box.length / 2,
        box.y + box.height / 2 + 0.004,
        c.panel,
        2,
      );
      line(
        ctx,
        cam,
        box.x - box.length / 2,
        box.y,
        box.x - box.length / 2,
        box.y + box.height / 2,
        c.panel,
        2,
      );
      line(
        ctx,
        cam,
        box.x + box.length / 2,
        box.y,
        box.x + box.length / 2,
        box.y + box.height / 2,
        c.panel,
        2,
      );
      block(ctx, cam, box.x, box.y + box.height * 0.18, 0.12, 0.065, 0, c.panel, c.text);
    }
  }
}

function timerStand(dc: DrawContext, x: number, arrival: number | null): void {
  const { ctx, cam, opts } = dc;
  block(ctx, cam, x, 0.15, 0.35, 0.3, 0, opts.colors.wood, opts.colors.text);
  const reading = timerReading(opts.time, arrival, (value) => fmtQty(opts.locale, value, 's', 2));
  block(ctx, cam, x, 0.36, 0.26, 0.11, 0, opts.colors.panel, opts.colors.text);
  text(ctx, cam, x, 0.36, reading, opts.colors.text, 'center', { x: 0, y: 7 }, false);
}

function timerOnBench(dc: DrawContext, x: number, arrival: number): void {
  const { ctx, cam, opts } = dc;
  const reading = timerReading(opts.time, arrival, (value) => fmtQty(opts.locale, value, 's', 2));
  block(ctx, cam, x, 0.855, 0.26, 0.11, 0, opts.colors.metal, opts.colors.text);
  block(ctx, cam, x, 0.855, 0.18, 0.06, 0, opts.colors.panel, opts.colors.text);
  text(ctx, cam, x, 0.855, reading, opts.colors.text, 'center', { x: 0, y: 7 }, false);
}

function winch(dc: DrawContext, length: number, frontX: number): void {
  const { ctx, cam, opts } = dc;
  const x = length + 0.65;
  const ends = towRopeEndpoints(frontX, x);
  line(ctx, cam, ends.hook[0], ends.hook[1], ends.drum[0], ends.drum[1], opts.colors.text, 3);
  block(ctx, cam, x, 0.0075, 0.5, 0.015, 0, opts.colors.metal, opts.colors.text);
  block(ctx, cam, x - 0.28, 0.1, 0.17, 0.17, 0, opts.colors.metal, opts.colors.text);
  for (let i = 0; i < 5; i++)
    line(ctx, cam, x - 0.35 + i * 0.035, 0.035, x - 0.35 + i * 0.035, 0.165, opts.colors.text, 1);
  line(ctx, cam, x - 0.12, 0.12, x - 0.12, 0.24, opts.colors.text, 3);
  line(ctx, cam, x + 0.12, 0.12, x + 0.12, 0.24, opts.colors.text, 3);
  circle(ctx, cam, x, WINCH_AXIS_Y, 0.1, opts.colors.metal, opts.colors.text, 3);
  circle(ctx, cam, x, WINCH_AXIS_Y, 0.06, opts.colors.panel, opts.colors.text, 2);
  line(ctx, cam, x - 0.04, WINCH_AXIS_Y, x + 0.04, WINCH_AXIS_Y, opts.colors.text, 1);
}

export function drawCoastingCart(dc: DrawContext): void {
  const length = dc.p.length ?? 6;
  const distance = dc.state[0] ?? 0;
  course(dc, length);
  trolley(dc, {
    frontX: distance,
    distance,
    load: 'basket',
  });
  timerStand(dc, length + 0.2, coastingArrival(dc.p));
  drawCartVectors(dc, distance, false);
}

export function drawCargoTow(dc: DrawContext): void {
  const length = dc.p.length ?? 4;
  const distance = dc.state[0] ?? 0;
  course(dc, length);
  trolley(dc, {
    frontX: distance,
    distance,
    load: 'boxes',
  });
  timerStand(dc, length + 0.2, cargoArrival(dc.p));
  winch(dc, length, distance);
  drawCartVectors(dc, distance, true);
}

function drawCartVectors(dc: DrawContext, frontX: number, cargo: boolean): void {
  const { ctx, cam, opts, p, state } = dc;
  if (!opts.vectors) return;
  const vectors = cartVectors(p, cargo)(state, frontX);
  const labels = cartLabels(opts.locale);
  for (const id of CART_VECTORS) {
    const { x, y, dx, dy } = vectors[id];
    const color = id === 'velocity' ? opts.colors.velocity : opts.colors.force;
    if (dx === 0 && dy === 0) continue;
    // A force too small for an arrow keeps its name: 20 N on 100 kg is what moves the cart.
    // Up or down from the cart as the force acts: P and N start at the same point.
    if (id !== 'velocity')
      forceArrow(ctx, cam, x, y, dx, dy, color, labels[id], { x: 8, y: dy > 0 ? -8 : 16 });
    else arrow(ctx, cam, x, y, dx, dy, color, labels[id]);
  }
}

function springCart(
  dc: DrawContext,
  o: { center: number; width: number; mass: number; color: string; distance: number },
): void {
  const { ctx, cam, opts } = dc;
  const trackTop = 0.82;
  const wheelY = trackTop + 0.016;
  for (const x of [-0.32 * o.width, 0.32 * o.width])
    wheel(dc, o.center + x, wheelY, 0.016, -o.distance / 0.016, 0.008);
  block(ctx, cam, o.center, trackTop + 0.0495, o.width, 0.035, 0, o.color, opts.colors.text);
  block(
    ctx,
    cam,
    o.center,
    trackTop + 0.069,
    o.width + 0.004,
    0.004,
    0,
    opts.colors.metal,
    opts.colors.text,
  );
  const count = Math.min(6, Math.max(0, Math.floor((o.mass - 0.5) / 0.5)));
  for (let i = 0; i < count; i++)
    circle(
      ctx,
      cam,
      o.center,
      trackTop + 0.071 + (i + 0.5) * 0.012,
      0.04,
      opts.colors.panel,
      opts.colors.text,
      2,
    );
}

export function drawSpringLauncher(dc: DrawContext, input: ThirdLawInput): void {
  const { ctx, cam, opts, state } = dc;
  const q = thirdLawInput({ ...input, mu: 0 });
  const x1 = state[TL.x1] ?? 0;
  const x2 = state[TL.x2] ?? 0;
  const width1 = cartWidth(q.m1);
  const width2 = cartWidth(q.m2);
  const start = stateAt(q, 0);
  const end = stateAt(q, runLength(q));
  const rawMin = Math.min(start.x1 - width1 / 2, end.x1 - width1 / 2) - 0.25;
  const rawMax = Math.max(start.x2 + width2 / 2, end.x2 + width2 / 2) + 0.25;
  const benchWidth = Math.max(1.8, rawMax - rawMin);
  const middle = (rawMin + rawMax) / 2;
  const left = middle - benchWidth / 2;
  const right = middle + benchWidth / 2;
  block(ctx, cam, middle, 0.775, benchWidth, 0.05, 0, opts.colors.wood, opts.colors.text);
  for (const legX of [left + 0.12, right - 0.12])
    block(ctx, cam, legX, 0.375, 0.07, 0.75, 0, opts.colors.text, opts.colors.text);
  line(ctx, cam, left, 0.8, right, 0.8, opts.colors.text, 2);
  block(ctx, cam, middle, 0.81, benchWidth, 0.02, 0, opts.colors.panel, opts.colors.text);
  line(ctx, cam, left, 0.828, right, 0.828, opts.colors.muted, 3);
  line(ctx, cam, left, 0.82, right, 0.82, opts.colors.muted, 2);
  for (const endX of [left + 0.035, right - 0.035]) {
    block(ctx, cam, endX, 0.857, 0.025, 0.035, 0, opts.colors.metal, opts.colors.text);
    line(
      ctx,
      cam,
      endX + (endX < middle ? 0.017 : -0.017),
      0.844,
      endX + (endX < middle ? 0.017 : -0.017),
      0.87,
      opts.colors.text,
      2,
    );
  }
  for (let x = left; x <= right + 1e-9; x += 0.1) {
    const tickHeight =
      Math.abs((x - left) * 10 - Math.round((x - left) * 10)) < 1e-6 ? 0.014 : 0.008;
    line(ctx, cam, x, 0.8, x, 0.8 - tickHeight, opts.colors.muted, 1);
  }
  timerOnBench(dc, left + 0.22, contactTime(q));

  const from = x1 + width1 / 2;
  const gapToToy = x2 - width2 / 2;
  const sampledLength = Math.min(Math.max(0, gapToToy - from), q.l0);
  const visual = springVisualState(
    opts.time,
    contactTime(q),
    q.l0,
    sampledLength,
    state[TL.F12] ?? 0,
  );
  const force = visual.force;
  const springLength = visual.springLength;
  const springEnd = from + springLength;
  const springY = 0.82 + 0.0495;
  spring(ctx, cam, from, springY, springEnd, springY, opts.colors.spring, 9, 5);
  springCart(dc, {
    center: x1,
    width: width1,
    mass: q.m1,
    color: opts.colors.paint,
    distance: x1 - start.x1,
  });
  springCart(dc, {
    center: x2,
    width: width2,
    mass: q.m2,
    color: opts.colors.metal,
    distance: x2 - start.x2,
  });
  const latchOpen = Math.abs(state[TL.v1] ?? 0) > 1e-9 || Math.abs(state[TL.v2] ?? 0) > 1e-9;
  line(
    ctx,
    cam,
    from - 0.015,
    springY - 0.02,
    from + (latchOpen ? 0.012 : 0.025),
    springY - 0.005,
    opts.colors.muted,
    2,
  );
  if (opts.vectors && force > 1e-9) {
    const forceLength = force * (0.22 / Math.max(q.k * q.d, 1e-9));
    const room = springLength >= 0.08 && forceLength >= 0.035;
    arrow(ctx, cam, from, springY, -forceLength, 0, opts.colors.force, room ? 'F_1' : undefined);
    arrow(
      ctx,
      cam,
      springEnd,
      springY,
      forceLength,
      0,
      opts.colors.force,
      room ? 'F_2' : undefined,
    );
  }
}
