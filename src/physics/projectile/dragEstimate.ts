import { dopri5 } from '@/core/ode/dopri5';
import { FLUIDS, dragB, fallInput } from '../fluid/model';
import type { ProjectileInput } from './analytic';
import { projectile } from './analytic';

export interface DragBody {
  mass: number;
  /** Sphere radius whose frontal area equals the assumed frontal area of the object. */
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
 * Extend fluidFall's F_d = b|v|² law to oblique 2D motion. Buoyancy, wind and orientation changes
 * are omitted. For a box, callers can use the equivalent sphere radius for its frontal area.
 */
export function obliqueDragEstimate(inp: ProjectileInput, body: DragBody): DragEstimate {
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
    [0, inp.h0, inp.v0 * Math.cos(inp.angle), inp.v0 * Math.sin(inp.angle)],
    0,
    1e3,
    {
      rtol: 1e-10,
      atol: 1e-12,
      events: [{ id: 'ground', g: (_t, s) => s[1] ?? 0, direction: -1, terminal: true }],
    },
  );
  const idealRange = projectile(inp).range;
  const dragRange = integrated.y[0] ?? 0;
  const error = Math.abs(idealRange - dragRange);
  return {
    idealRange,
    dragRange,
    error,
    errorPercent: idealRange === 0 ? 0 : (100 * error) / Math.abs(idealRange),
  };
}

/** Horizontal projectile compatibility wrapper. */
export function horizontalDragEstimate(inp: ProjectileInput, body: DragBody): DragEstimate {
  return obliqueDragEstimate({ ...inp, angle: 0 }, body);
}
