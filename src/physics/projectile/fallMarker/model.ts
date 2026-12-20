import { dopri5 } from '@/core/ode/dopri5';
import { FALL_MARKER_HEIGHT } from './variants';

export interface FallMarkerInput {
  H: number;
  s: number;
  g: number;
}

export interface FallMarkerResult {
  tFirst: number;
  tSecond: number;
  timeGap: number;
  speedAtMarker: number;
  landingTime: number;
}

/** Closed-form fall from rest; `s = 0` and `s = H` are explicit endpoint cases. */
export function solveFallMarker({ H, s, g }: FallMarkerInput): FallMarkerResult {
  if (!(H > 0) || !(g > 0) || s < 0 || s > H) {
    throw new RangeError('Fall-marker height and gravity must be positive, with 0 ≤ s ≤ H');
  }
  const landingTime = Math.sqrt((2 * H) / g);
  const tFirst = s === 0 ? 0 : Math.sqrt((2 * s) / g);
  const tSecond = s === H ? 0 : landingTime - tFirst;
  const speedAtMarker = s === 0 ? 0 : Math.sqrt(2 * g * s);
  return { tFirst, tSecond, timeGap: tSecond - tFirst, speedAtMarker, landingTime };
}

export interface FallMarkerDopriCheck {
  tFirst: number;
  tSecond: number;
  speedAtMarker: number;
  landingTime: number;
}

/** Independent two-event integration. Coincident endpoint events are checked by their explicit forms. */
export function checkFallMarker(input: FallMarkerInput): FallMarkerDopriCheck | null {
  const { H, s, g } = input;
  if (s <= 0 || s >= H) return null;
  const exact = solveFallMarker(input);
  const integration = dopri5(
    (_t, state, derivative) => {
      derivative[0] = -(state[1] ?? 0);
      derivative[1] = g;
    },
    [H, 0],
    0,
    exact.landingTime * 1.05,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [
        { id: 'marker', g: (_t, state) => (state[0] ?? 0) - (H - s), direction: -1 },
        { id: 'ground', g: (_t, state) => state[0] ?? 0, direction: -1, terminal: true },
      ],
    },
  );
  const marker = integration.events.find((event) => event.id === 'marker');
  const ground = integration.events.find((event) => event.id === 'ground');
  if (!marker || !ground) throw new Error('DOPRI5 did not find both fall-marker events');
  return {
    tFirst: marker.t,
    tSecond: ground.t - marker.t,
    speedAtMarker: marker.y[1] ?? 0,
    landingTime: ground.t,
  };
}

export function fallMarkerInput(s: number, g: number): FallMarkerInput {
  return { H: FALL_MARKER_HEIGHT, s, g };
}
