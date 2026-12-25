import { fmtQty } from '../../common/tex';
import { plain, sym } from '../../common/symbols';
import { arrow, block, circle, ground, line, polygon, polyline, text } from '../../render/draw';
import type { DrawContext, Params, WorldBounds } from '../../types';
import { DRUM_RADIUS } from '../../view3d/dynamicsDimensions';
import { IS } from '../engine';
import {
  FORCE_ARROW,
  RAMP_CRATE,
  RAMP_LIFT,
  drumAxis,
  rampInput,
  rampLayout,
  workColumn,
} from './model';

/** Right edge of the deck (m). */
export const DECK_END = 0.9;
/** Left of the foot (m): the mark of the height gained, and the handle that moves the foot. */
export const LIFT_MARK = 0.3;
export const HANDLE = 0.55;

export function rampView(p: Params): WorldBounds {
  const { foot } = rampLayout(rampInput(p));
  // The handle on the left; on the right the column of work with its names; below, the weight of the
  // crate at the foot.
  return { xMin: foot - HANDLE - 0.25, xMax: WORK_COLUMN.x + 0.7, yMin: -0.6, yMax: 2.1 };
}

export function drawRampWinch({ ctx, cam, state, p, opts }: DrawContext): void {
  const c = opts.colors;
  const q = rampInput(p);
  const { foot, deck, crate, outline } = rampLayout(q);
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

  // The height the crate gains: its first and last places dashed, h between the dots on the same
  // corner of both.
  const mark = foot - LIFT_MARK;
  for (const end of [0, q.L]) {
    const place = outline(end);
    polyline(ctx, cam, place, c.muted, 1.2, [4, 3]);
    const [corner] = place;
    if (corner) circle(ctx, cam, corner.x, corner.y, 0, c.text, undefined, 3.5);
  }
  line(ctx, cam, mark, 0, mark, RAMP_LIFT, c.muted, 1.5);
  line(ctx, cam, mark - 0.05, RAMP_LIFT, foot + q.L * q.cos, RAMP_LIFT, c.muted, 1, [4, 4]);
  // On its left: the crate and the name of the friction pass on the other side.
  const lift = `h = ${fmtQty(opts.locale, RAMP_LIFT, 'm', 2)}`;
  text(ctx, cam, mark, RAMP_LIFT / 2, lift, c.text, 'right', { x: -8, y: 5 });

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

  const px = 1 / cam.scale;
  const J = (joules: number) => fmtQty(opts.locale, joules, 'J', 4);
  if (s > 0) {
    const column = workColumn(q, s, 16 * px);
    const [left, right] = [
      WORK_COLUMN.x - WORK_COLUMN.width / 2,
      WORK_COLUMN.x + WORK_COLUMN.width / 2,
    ];
    const name = (at: number, value: string) => {
      text(ctx, cam, right, at, value, c.text, 'left', { x: 7, y: 6 });
    };
    for (const { work, from, to, joules, nameAt } of column.parts) {
      if (to <= from) continue;
      polygon(
        ctx,
        cam,
        [
          { x: left, y: from },
          { x: right, y: from },
          { x: right, y: to },
          { x: left, y: to },
        ],
        work === 'useful' ? c.velocity : c.acceleration,
      );
      name(nameAt, `${WORK_NAMES[work][opts.locale]} ${J(joules)}`);
    }
    name(column.pull.nameAt, `${plain(S.workPull)} = ${J(column.pull.joules)}`);
  }

  // The handle that sets the ramp's length: beside the foot, where no force is drawn.
  const grip = foot - HANDLE;
  for (const side of [-1, 1]) arrow(ctx, cam, grip + 9 * side * px, 0, 18 * side * px, 0, c.accent);
  circle(ctx, cam, grip, 0, 0.05, c.accent, c.text, 7);
  // On short lines, which end before the crate's weight.
  const how =
    opts.locale === 'vi' ? ['kéo để đổi', 'độ dài dốc'] : ['drag to', 'change the', 'ramp length'];
  for (const [i, row] of how.entries())
    text(ctx, cam, grip, 0, row, c.muted, 'left', { x: -27, y: 30 + 14 * i });
  if (!opts.vectors) return;
  const perNewton = FORCE_ARROW / (q.m * q.g);
  const normal = (state[IS.N] ?? 0) * perNewton;
  arrow(ctx, cam, at.x, at.y, 0, -FORCE_ARROW, c.force, plain(S.weight));
  arrow(ctx, cam, at.x, at.y, -normal * q.sin, normal * q.cos, c.force, 'N');
  const pull = q.F * perNewton;
  arrow(ctx, cam, hook.x, hook.y, pull * q.cos, pull * q.sin, c.force, 'F');
  const rub = frictionFoot(q, at);
  const drag = q.friction * perNewton;
  if (drag > 0)
    arrow(ctx, cam, rub.x, rub.y, -drag * q.cos, -drag * q.sin, c.acceleration, plain(S.friction));
}

/** Where the column of work stands on the floor, right of the deck (m), and its names. Same in 3D. */
export const WORK_COLUMN = { x: DECK_END + 0.4, width: 0.22 } as const;
export const WORK_NAMES = {
  useful: { vi: 'có ích', en: 'useful' },
  friction: { vi: 'ma sát', en: 'friction' },
} as const;

/** Friction acts where the crate touches the board; drawn a little above it, to be seen. */
export function frictionFoot(q: { sin: number; cos: number }, at: { x: number; y: number }) {
  const down = RAMP_CRATE / 2 - 0.05;
  return { x: at.x + down * q.sin, y: at.y - down * q.cos };
}
