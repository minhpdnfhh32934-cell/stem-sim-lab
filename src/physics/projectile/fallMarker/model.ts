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

function markerEndpoint(H: number, s: number): 'release' | 'ground' | null {
  const remaining = H - s;
  const resolution = Number.EPSILON * H;
  if (s === 0 || remaining === H) return 'release';
  if (s === H || remaining <= resolution) return 'ground';
  return null;
}

/** Closed-form fall from rest; `s = 0` and `s = H` are explicit endpoint cases. */
export function solveFallMarker({ H, s, g }: FallMarkerInput): FallMarkerResult {
  if (!(H > 0) || !(g > 0) || s < 0 || s > H) {
    throw new RangeError('Fall-marker height and gravity must be positive, with 0 ≤ s ≤ H');
  }
  const endpoint = markerEndpoint(H, s);
  const landingTime = Math.sqrt((2 * H) / g);
  const tFirst =
    endpoint === 'release' ? 0 : endpoint === 'ground' ? landingTime : Math.sqrt((2 * s) / g);
  const tSecond = endpoint === 'ground' ? 0 : landingTime - tFirst;
  const speedAtMarker =
    endpoint === 'release' ? 0 : Math.sqrt(2 * g * (endpoint === 'ground' ? H : s));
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
  if (!(H > 0) || !(g > 0) || s < 0 || s > H) return null;
  const endpoint = markerEndpoint(H, s);
  const eventWindow = Math.sqrt((2 * H) / g) * 1.05;
  const events = [
    ...(endpoint === null
      ? [
          {
            id: 'marker',
            g: (_t: number, state: Float64Array) => (state[0] ?? 0) - (H - s),
            direction: -1 as const,
          },
        ]
      : []),
    {
      id: 'ground',
      g: (_t: number, state: Float64Array) => state[0] ?? 0,
      direction: -1 as const,
      terminal: true,
    },
  ];
  const integration = dopri5(
    (_t, state, derivative) => {
      derivative[0] = -(state[1] ?? 0);
      derivative[1] = g;
    },
    [H, 0],
    0,
    eventWindow,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events,
    },
  );
  const ground = integration.events.find((event) => event.id === 'ground');
  if (!ground) throw new Error('DOPRI5 did not find the fall-marker ground event');
  if (endpoint === 'release')
    return { tFirst: 0, tSecond: ground.t, speedAtMarker: 0, landingTime: ground.t };
  if (endpoint === 'ground')
    return {
      tFirst: ground.t,
      tSecond: 0,
      speedAtMarker: ground.y[1] ?? 0,
      landingTime: ground.t,
    };
  const marker = integration.events.find((event) => event.id === 'marker');
  if (!marker) throw new Error('DOPRI5 did not find the fall-marker crossing event');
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
