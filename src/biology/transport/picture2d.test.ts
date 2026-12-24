import { describe, expect, it } from 'vitest';
import { ROLES } from '../view3d/palette';
import { drawDiffusion, slots2d } from './picture2d';
import { diffusionFrameAt, diffusionModel3d } from './transport3d/diffusion';
import { BOX, diffusionPlan } from './transport3d/diffusionLayout';

const INPUTS = { particles: 400, pores: 4, c1: 10, c2: 0, v1: 1, v2: 1, pa: 0.2, run: 0 };
const [W, H] = [776, 300];

/** What the picture draws: the box, the membrane's x, the dots with their colour, the texts. */
function record(inputs: typeof INPUTS, t: number) {
  const m = diffusionModel3d(inputs);
  const plan = diffusionPlan(m, slots2d(inputs.pores));
  const frame = diffusionFrameAt(m, t * m.tEnd);
  const out = {
    frame,
    box: [0, 0, 0, 0],
    membrane: 0,
    dots: [] as { x: number; y: number; r: number; color: string }[],
  };
  const ctx = {
    fillStyle: '',
    beginPath: () => undefined,
    moveTo: (x: number) => {
      out.membrane = x;
    },
    lineTo: () => undefined,
    stroke: () => undefined,
    fill: () => undefined,
    fillText: () => undefined,
    strokeRect: (...r: number[]) => {
      out.box = r;
    },
    arc(x: number, y: number, r: number) {
      out.dots.push({ x, y, r, color: this.fillStyle });
    },
  };
  drawDiffusion(
    {
      ctx: ctx as unknown as CanvasRenderingContext2D,
      width: W,
      height: H,
      time: 0,
      css: (n) => n,
    },
    plan,
    frame,
    true,
    { left: '', right: '' },
  );
  return out;
}

describe('the 2D diffusion picture', () => {
  it.each([0, 0.1, 0.35, 1, 2.6])(
    'at t = %f·tEnd: the 3D view’s counts and colour, every dot whole inside the box',
    (t) => {
      const { frame, box, membrane, dots } = record(INPUTS, t);
      const [x = 0, y = 0, w = 0, h = 0] = box;
      expect(dots).toHaveLength(400);
      expect(dots.every((d) => d.color === ROLES.solute.token)).toBe(true);
      for (const d of dots) {
        expect(d.x - d.r).toBeGreaterThan(x);
        expect(d.x + d.r).toBeLessThan(x + w);
        expect(d.y - d.r).toBeGreaterThan(y);
        expect(d.y + d.r).toBeLessThan(y + h);
      }
      expect(dots.filter((d) => d.x < membrane)).toHaveLength(frame.n1);
    },
  );

  it('the sides are drawn in the ratio V₁ : V₂, and a crossing goes through a slot', () => {
    const { box, membrane } = record({ ...INPUTS, v1: 1, v2: 3 }, 0);
    const [x = 0, , w = 1] = box;
    expect((membrane - x) / w).toBeCloseTo(0.25, 1);
    for (const n of [1, 4, 8])
      for (const p of slots2d(n)) expect(Math.abs(p.y) + BOX.r).toBeLessThan(BOX.hy);
  });
});
