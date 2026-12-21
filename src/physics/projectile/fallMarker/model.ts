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
  if (s === 0) return 'release';
  if (s === H) return 'ground';
  return null;
}

/** Closed-form fall from rest; `s = 0` and `s = H` are explicit endpoint cases. */
export function solveFallMarker({ H, s, g }: FallMarkerInput): FallMarkerResult {
  if (!(H > 0) || !(g > 0) || s < 0 || s > H) {
    throw new RangeError('Fall-marker height and gravity must be positive, with 0 ≤ s ≤ H');
  }
  const endpoint = markerEndpoint(H, s);
  const landingTime = Math.sqrt((2 * H) / g);
  const timeScale = Math.sqrt(2 / g);
  const rootH = Math.sqrt(H);
  const rootS = Math.sqrt(s);
  const tFirst =
    endpoint === 'release' ? 0 : endpoint === 'ground' ? landingTime : timeScale * rootS;
  const tSecond =
    endpoint === 'ground'
      ? 0
      : endpoint === 'release'
        ? landingTime
        : // √H − √s without cancellation next to the ground.
          (timeScale * (H - s)) / (rootH + rootS);
  const timeGap = timeScale * (rootH - 2 * rootS);
  const speedAtMarker =
    endpoint === 'release' ? 0 : Math.sqrt(2 * g * (endpoint === 'ground' ? H : s));
  return { tFirst, tSecond, timeGap, speedAtMarker, landingTime };
}

export interface FallMarkerDopriCheck {
  tFirst: number;
  tSecond: number;
  speedAtMarker: number;
  landingTime: number;
}

/** Independent two-event integration over distance fallen. Exact coincident endpoints use their formulas. */
export function checkFallMarker(input: FallMarkerInput): FallMarkerDopriCheck | null {
  const { H, s, g } = input;
  if (!(H > 0) || !(g > 0) || s < 0 || s > H) return null;
  const endpoint = markerEndpoint(H, s);
  const eventWindow = Math.sqrt((2 * H) / g) * 1.05;
  const events = [
    {
      id: 'marker',
      g: (_t: number, state: Float64Array) => (state[0] ?? 0) - s,
      direction: 1 as const,
    },
    {
      id: 'ground',
      g: (_t: number, state: Float64Array) => (state[0] ?? 0) - H,
      direction: 1 as const,
    },
  ];
  const integration = dopri5(
    (_t, state, derivative) => {
      derivative[0] = state[1] ?? 0;
      derivative[1] = g;
    },
    [0, 0],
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
  const lower = dopri5(
    (_t, state, derivative) => {
      derivative[0] = state[1] ?? 0;
      derivative[1] = g;
    },
    [0, marker.y[1] ?? 0],
    0,
    eventWindow,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [
        {
          id: 'lower-ground',
          g: (_t, state) => (state[0] ?? 0) - (H - s),
          direction: 1,
        },
      ],
    },
  );
  const lowerGround = lower.events.find((event) => event.id === 'lower-ground');
  if (!lowerGround) throw new Error('DOPRI5 did not resolve the fall-marker lower interval');
  return {
    tFirst: marker.t,
    tSecond: lowerGround.t,
    speedAtMarker: marker.y[1] ?? 0,
    landingTime: ground.t,
  };
}

export function fallMarkerInput(s: number, g: number): FallMarkerInput {
  return { H: FALL_MARKER_HEIGHT, s, g };
}
