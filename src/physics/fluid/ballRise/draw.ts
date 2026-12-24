import { translate } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import {
  block,
  circle,
  forceArrow,
  ground,
  line,
  polygon,
  text,
  vectorScale,
} from '@/physics/render/draw';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import type { DrawContext } from '@/physics/types';
import { FL } from '@/physics/fluid/engine';
import { volume, type FallInput } from '@/physics/fluid/model';
import { ballRiseInput } from './model';
import { travelTime } from '@/physics/fluid/model';
import { BALL_RISE_RADIUS } from './variants';

const TANK_HALF_WIDTH = 0.3;
const WATER_FLOOR = 0.05;
const START_CENTRE = 0.1;

/** Metres of arrow per newton, one scale for the three forces (2D, its view, and 3D). */
export function ballForceScale(q: FallInput): number {
  return vectorScale(Math.max(q.m, q.fluid.rho * volume(q)) * q.g, q.H + 0.3, 0.24);
}

/** What is written in place of the weight's arrow when that is too short to see beside the ball. */
export function smallWeightNote(q: FallInput, locale: Locale): string | null {
  const weight = q.m * q.g;
  if (weight * ballForceScale(q) >= BALL_RISE_RADIUS) return null;
  return `${plain(sym(locale).weight)} = ${fmtQty(locale, weight, 'N', 3)} ${locale === 'vi' ? '(rất nhỏ)' : '(very small)'}`;
}

export function drawBallRise({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = ballRiseInput(p);
  const surface = q.H + 0.15;
  const rim = surface + 0.08;
  const cx = 0;
  const cy = START_CENTRE + (state[FL.y] ?? 0);
  const r = BALL_RISE_RADIUS;
  const release = opts.time > 0;

  ground(ctx, cam, 0, c, -0.9, 0.9);
  // The water, the clear walls between steel posts, and the base plate.
  ctx.save();
  ctx.globalAlpha = 0.14;
  polygon(
    ctx,
    cam,
    [
      { x: -TANK_HALF_WIDTH, y: WATER_FLOOR },
      { x: TANK_HALF_WIDTH, y: WATER_FLOOR },
      { x: TANK_HALF_WIDTH, y: surface },
      { x: -TANK_HALF_WIDTH, y: surface },
    ],
    c.velocity,
  );
  ctx.restore();
  line(ctx, cam, -TANK_HALF_WIDTH, surface, TANK_HALF_WIDTH, surface, c.velocity, 2);
  for (const x of [-TANK_HALF_WIDTH, TANK_HALF_WIDTH]) line(ctx, cam, x, 0.04, x, rim, c.muted, 3);
  line(ctx, cam, -0.34, 0.03, 0.34, 0.03, c.muted, 6);

  // The two keeper arms support the ball only at release, then swing clear of its path.
  const armL = release ? [-0.15, 0.07] : [-0.04, 0.09];
  const armR = release ? [0.15, 0.07] : [0.04, 0.09];
  line(ctx, cam, -0.13, 0.04, armL[0] ?? 0, armL[1] ?? 0, c.muted, 3);
  line(ctx, cam, 0.13, 0.04, armR[0] ?? 0, armR[1] ?? 0, c.muted, 3);

  // The way H, from the top of the held ball to the surface.
  const rulerX = 0.37;
  line(ctx, cam, rulerX, surface - q.H, rulerX, surface, c.wood, 5);
  for (const y of [surface - q.H, surface])
    line(ctx, cam, rulerX - 0.04, y, rulerX + 0.04, y, c.text, 1.2);
  text(
    ctx,
    cam,
    rulerX + 0.06,
    surface - q.H / 2,
    `H = ${fmtQty(opts.locale, q.H, 'm')}`,
    c.text,
    'left',
    {
      x: 5,
      y: 0,
    },
  );

  // The timer beside the tank, its size in px. Its readout appears only at the surface event.
  const px = 1 / cam.scale;
  const surfaceTime = travelTime(q);
  const timer = opts.time >= surfaceTime - 1e-9 ? fmtQty(opts.locale, surfaceTime, 's', 3) : '–';
  const timerX = -0.42 - 42 * px;
  line(ctx, cam, timerX, 0, timerX, 20 * px, c.muted, 2.5);
  block(ctx, cam, timerX, 23 * px, 84 * px, 26 * px, 0, c.panel, c.text);
  text(ctx, cam, timerX, 23 * px, timer, c.text, 'center', { x: 0, y: 7 }, false);
  text(
    ctx,
    cam,
    timerX,
    36 * px,
    translate(opts.locale, 'sim3d.placeCaption.surfaceTime'),
    c.text,
    // Ends with its box: centred, the caption would run into the tank.
    'right',
    { x: 42, y: -6 },
  );

  // Coloured plastic ball with its seam, drawn at its exact 0.05 m radius.
  circle(ctx, cam, cx, cy, r, c.paint, c.text, 1.5);
  line(ctx, cam, cx - r * 0.62, cy + r * 0.45, cx + r * 0.62, cy - r * 0.45, c.text, 1);
  if (opts.vectors) {
    const weight = q.m * q.g;
    const upthrust = q.fluid.rho * volume(q) * q.g;
    const drag = -(state[FL.Fd] ?? 0);
    const scale = ballForceScale(q);
    // Two columns beside the ball, further apart in a tall tank (drawn smaller).
    const aside = 0.055 * Math.max(1, q.H);
    const weightName = plain(sym(opts.locale).weight);
    forceArrow(ctx, cam, cx - aside, cy, 0, upthrust * scale, c.force, 'F_A');
    const note = smallWeightNote(q, opts.locale);
    if (note) text(ctx, cam, rulerX + 0.06, surface - q.H, note, c.force, 'left', { x: 5, y: 0 });
    else forceArrow(ctx, cam, cx - aside, cy, 0, -weight * scale, c.force, weightName);
    forceArrow(ctx, cam, cx + aside, cy, 0, -drag * scale, c.acceleration, 'F_D', { x: 4, y: 6 });
  }
}
