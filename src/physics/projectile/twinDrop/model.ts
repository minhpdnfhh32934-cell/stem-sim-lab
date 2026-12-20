import { dopri5 } from '@/core/ode/dopri5';

export interface TwinDropInput {
  h1: number;
  h2: number;
  m1: number;
  m2: number;
  g: number;
}

export interface TwinDropResult {
  t1: number;
  t2: number;
  arrivalGap: number;
  impactSpeed1: number;
  impactSpeed2: number;
  laterLanding: number;
}

/** Both point masses start from rest and share one clock; mass is absent from the equations. */
export function solveTwinDrop({ h1, h2, m1, m2, g }: TwinDropInput): TwinDropResult {
  if (!(h1 > 0) || !(h2 > 0) || !(m1 > 0) || !(m2 > 0) || !(g > 0)) {
    throw new RangeError('Both drop heights, masses, and gravity must be positive');
  }
  const t1 = Math.sqrt((2 * h1) / g);
  const t2 = Math.sqrt((2 * h2) / g);
  return {
    t1,
    t2,
    arrivalGap: h1 === h2 ? 0 : Math.abs(t1 - t2),
    impactSpeed1: Math.sqrt(2 * g * h1),
    impactSpeed2: Math.sqrt(2 * g * h2),
    laterLanding: Math.max(t1, t2),
  };
}

export interface TwinDropDopriCheck {
  t1: number;
  t2: number;
  impactSpeed1: number;
  impactSpeed2: number;
}

/** DOPRI5 integrates both heights at once and locates each ground event independently. */
export function checkTwinDrop(input: TwinDropInput): TwinDropDopriCheck {
  const eventWindow = Math.sqrt((2 * Math.max(input.h1, input.h2)) / input.g) * 1.05;
  const integration = dopri5(
    (_t, state, derivative) => {
      derivative[0] = -(state[1] ?? 0);
      derivative[1] = input.g;
      derivative[2] = -(state[3] ?? 0);
      derivative[3] = input.g;
    },
    [input.h1, 0, input.h2, 0],
    0,
    eventWindow,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [
        { id: '1', g: (_t, state) => state[0] ?? 0, direction: -1 },
        { id: '2', g: (_t, state) => state[2] ?? 0, direction: -1 },
      ],
    },
  );
  const impact1 = integration.events.find((event) => event.id === '1');
  const impact2 = integration.events.find((event) => event.id === '2');
  if (!impact1 || !impact2) throw new Error('DOPRI5 did not find both twin-drop impacts');
  return {
    t1: impact1.t,
    t2: impact2.t,
    impactSpeed1: impact1.y[1] ?? 0,
    impactSpeed2: impact2.y[3] ?? 0,
  };
}
