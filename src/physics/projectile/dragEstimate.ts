import { dopri5 } from '@/core/ode/dopri5';
import { FLUIDS, dragB, fallInput } from '../fluid/model';
import type { ProjectileInput } from './analytic';
import { projectile } from './analytic';

export interface DragBody {
  mass: number;
  /** Radius of the equivalent-area sphere used by fluidFall's quadratic drag law. */
  dragRadius: number;
  cd: number;
}

export interface DragEstimate {
  idealRange: number;
  dragRange: number;
  error: number;
  errorPercent: number;
}

/**
 * Extend fluidFall's F_d = b|v|² law to horizontal 2D motion. Buoyancy, wind and shape changes
 * are omitted so this comparison isolates the effect of quadratic drag. For a box,
 * `dragRadius` is chosen to give the assumed frontal area; it does not claim a spherical shape.
 */
export function horizontalDragEstimate(inp: ProjectileInput, body: DragBody): DragEstimate {
  const q = fallInput({
    fluid: 0,
    m: body.mass,
    r: body.dragRadius,
    cd: body.cd,
    H: inp.h0,
    g: inp.g,
  });
  const b = dragB({ ...q, fluid: FLUIDS[0] ?? q.fluid });
  const integrated = dopri5(
    (_t, s, d) => {
      const vx = s[2] ?? 0;
      const vy = s[3] ?? 0;
      const speed = Math.hypot(vx, vy);
      d[0] = vx;
      d[1] = vy;
      d[2] = (-b * speed * vx) / body.mass;
      d[3] = -inp.g - (b * speed * vy) / body.mass;
    },
    [0, inp.h0, inp.v0, 0],
    0,
    1e3,
    {
      rtol: 1e-10,
      atol: 1e-12,
      events: [{ id: 'ground', g: (_t, s) => s[1] ?? 0, direction: -1, terminal: true }],
    },
  );
  const idealRange = projectile({ ...inp, angle: 0 }).range;
  const dragRange = integrated.y[0] ?? 0;
  const error = Math.abs(idealRange - dragRange);
  return {
    idealRange,
    dragRange,
    error,
    errorPercent: idealRange === 0 ? 0 : (100 * error) / Math.abs(idealRange),
  };
}
