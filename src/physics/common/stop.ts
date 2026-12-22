import { dopri5 } from '@/core/ode/dopri5';

/**
 * Independent check of a uniform slow-down: integrates ẍ = −a from the given speed with DOPRI5
 * until the velocity reaches 0. The time and distance to stop, or null when a or the speed is not
 * positive.
 */
export function numericStop(a: number, speed: number): { t: number; s: number } | null {
  if (!(a > 0) || !(speed > 0)) return null;
  const r = dopri5(
    (_t, y, dy) => {
      dy[0] = y[1] ?? 0;
      dy[1] = -a;
    },
    [0, speed],
    0,
    (4 * speed) / a,
    {
      rtol: 1e-12,
      atol: 1e-14,
      events: [{ id: 'stop', g: (_t, y) => y[1] ?? 0, direction: -1, terminal: true }],
    },
  );
  if (r.stoppedBy !== 'stop') return null;
  return { t: r.t, s: r.y[0] ?? 0 };
}
