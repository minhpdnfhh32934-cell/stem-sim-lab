import { fmtQty } from '../../common/tex';
import { plain, sym } from '../../common/symbols';
import { arrow, block, circle, ground, line, polygon, text } from '../../render/draw';
import type { DrawContext, Params, WorldBounds } from '../../types';
import { DRUM_RADIUS } from '../../view3d/dynamicsDimensions';
import { IS } from '../engine';
import {
  FORCE_ARROW,
  RAMP_CRATE,
  RAMP_LIFT,
  WORK_BAR,
  drumAxis,
  rampInput,
  rampLayout,
  rampWorks,
} from './model';

/** Right edge of the deck (m). */
export const DECK_END = 0.9;

export function rampView(p: Params): WorldBounds {
  const { foot } = rampLayout(rampInput(p));
  return { xMin: foot - 0.45, xMax: DECK_END + 0.35, yMin: -0.2, yMax: 2.1 };
}

export function drawRampWinch({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = rampInput(p);
  const { foot, deck, crate } = rampLayout(q);
  const s = state[IS.s] ?? 0;
  const at = crate(s);
  const S = sym(opts.locale);

  ground(ctx, cam, 0, c);
  for (const x of [0.06, DECK_END - 0.06]) line(ctx, cam, x, 0, x, deck, c.metal, 4);
  line(ctx, cam, 0, deck, DECK_END, deck, c.wood, 5);
  const thick = 0.04 / q.cos;
  polygon(
    ctx,
    cam,
    [
      { x: foot, y: 0 },
      { x: 0, y: deck },
      { x: 0, y: deck - thick },
      { x: foot + thick / (q.sin / q.cos), y: 0 },
    ],
    c.wood,
  );

  // The height gained by the centre of the crate, from its first to its last place.
  const first = crate(0);
  const last = crate(q.L);
  const mark = foot - 0.12;
  line(ctx, cam, mark, first.y, mark, last.y, c.muted, 1.5);
  line(ctx, cam, mark - 0.05, first.y, first.x, first.y, c.muted, 1, [4, 4]);
  line(ctx, cam, mark - 0.05, last.y, last.x, last.y, c.muted, 1, [4, 4]);
  text(ctx, cam, mark, (first.y + last.y) / 2, fmtQty(opts.locale, RAMP_LIFT, 'm', 2), c.text);

  const axis = drumAxis(q, DRUM_RADIUS);
  line(ctx, cam, axis.x, deck, axis.x, axis.y, c.metal, 6);
  circle(ctx, cam, axis.x, axis.y, DRUM_RADIUS, c.metal, c.text, 3);
  const hook = { x: at.x + (RAMP_CRATE / 2) * q.cos, y: at.y + (RAMP_CRATE / 2) * q.sin };
  line(
    ctx,
    cam,
    hook.x,
    hook.y,
    axis.x - DRUM_RADIUS * q.sin,
    axis.y + DRUM_RADIUS * q.cos,
    c.text,
    1.5,
  );
  block(ctx, cam, at.x, at.y, RAMP_CRATE, RAMP_CRATE, q.theta, c.wood, c.text);

  const done = rampWorks(q, s);
  const perJoule = WORK_BAR / (q.m * q.g * RAMP_LIFT);
  const top = deck - 0.06;
  for (const bar of WORK_BARS) {
    const height = Math.abs(done[bar.work]) * perJoule;
    if (height > 0)
      polygon(
        ctx,
        cam,
        [
          { x: bar.x - 0.04, y: top },
          { x: bar.x + 0.04, y: top },
          { x: bar.x + 0.04, y: top - height },
          { x: bar.x - 0.04, y: top - height },
        ],
        bar.work === 'useful' ? c.velocity : c.acceleration,
      );
    const beside = bar.work === 'friction';
    text(
      ctx,
      cam,
      bar.x + (beside ? 0.06 : 0.04),
      deck - BAR_NAMES[bar.work],
      bar.name[opts.locale],
      c.text,
      beside ? 'left' : 'right',
      { x: beside ? 4 : 0, y: 0 },
    );
  }

  circle(ctx, cam, foot, 0, 0.05, c.accent, c.text, 7);
  if (!opts.vectors) return;
  const perNewton = FORCE_ARROW / (q.m * q.g);
  const pull = q.F * perNewton;
  arrow(ctx, cam, hook.x, hook.y, pull * q.cos, pull * q.sin, c.force, 'F');
  const rub = frictionFoot(q, at);
  const drag = q.friction * perNewton;
  if (drag > 0)
    arrow(ctx, cam, rub.x, rub.y, -drag * q.cos, -drag * q.sin, c.acceleration, plain(S.friction));
}

/** Two bars hanging from the deck: the work done so far, split in two. Same places in 3D. */
export const WORK_BARS = [
  { work: 'useful', x: 0.14, name: { vi: 'có ích', en: 'useful' } },
  { work: 'friction', x: 0.42, name: { vi: 'ma sát', en: 'friction' } },
] as const;
/** Names of the bars, below the deck's top (m): one under its bar, one beside it. */
export const BAR_NAMES = { useful: WORK_BAR + 0.15, friction: 0.2 } as const;

/** Friction acts where the crate touches the board; drawn a little above it, to be seen. */
export function frictionFoot(q: { sin: number; cos: number }, at: { x: number; y: number }) {
  const down = RAMP_CRATE / 2 - 0.05;
  return { x: at.x + down * q.sin, y: at.y - down * q.cos };
}
