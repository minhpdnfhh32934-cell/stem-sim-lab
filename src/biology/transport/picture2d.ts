/** The 2D diffusion picture: the 3D view's model and particles, seen from the front. */
import type { DrawContext } from '@/ui/canvas/useCanvas';
import { ROLES } from '../view3d/palette';
import { poreIntervals } from './pores';
import type { DiffusionFrame } from './transport3d/diffusion';
import { BOX, particleAt, type DiffusionPlan, type Vec3 } from './transport3d/diffusionLayout';

/** The box from the front: the 3D view's particles at their places, the pores as slots. */
export function drawDiffusion(
  { ctx, width, height, css }: DrawContext,
  plan: DiffusionPlan,
  frame: DiffusionFrame,
  jitter: boolean,
  labels: { left: string; right: string },
) {
  const { x0, xm, x1, pores } = plan.layout;
  const pad = 40;
  const top = 28;
  const w = width - 2 * pad;
  const h = Math.max(60, height - top - 12);
  const X = (x: number) => pad + ((x - x0) / (x1 - x0)) * w;
  const Y = (y: number) => top + ((BOX.hy - y) / (2 * BOX.hy)) * h;
  ctx.strokeStyle = css('--border-strong');
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, top, w, h);
  // Membrane with gaps at the pores.
  ctx.strokeStyle = css(ROLES.membrane.token);
  ctx.lineWidth = 5;
  let y0 = top;
  for (const [a, b] of [...poreIntervals(pores.length), [1, 1] as [number, number]]) {
    ctx.beginPath();
    ctx.moveTo(X(xm), y0);
    ctx.lineTo(X(xm), top + a * h);
    ctx.stroke();
    y0 = top + b * h;
  }
  ctx.fillStyle = css(ROLES.solute.token);
  const at: Vec3 = [0, 0, 0];
  for (let j = 0; j < plan.model.total; j++) {
    particleAt(plan, frame, j, jitter, at);
    ctx.beginPath();
    ctx.arc(X(at[0]), Y(at[1]), 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = css('--text');
  ctx.font = '13px sans-serif';
  // From the two ends: they never meet, however narrow a side is.
  ctx.fillText(labels.left, pad, top - 10);
  ctx.textAlign = 'right';
  ctx.fillText(labels.right, pad + w, top - 10);
  ctx.textAlign = 'left';
}

/** The pores of the 2D picture as places on the membrane of the layout. */
export const slots2d = (n: number) =>
  poreIntervals(n).map(([a, b]) => ({ y: BOX.hy * (1 - a - b), z: 0 }));
