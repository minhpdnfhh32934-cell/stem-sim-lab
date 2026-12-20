import { dopri5 } from '@/core/ode/dopri5';

export interface TwinDropInput {
  hA: number;
  hB: number;
  mA: number;
  mB: number;
  g: number;
}

export interface TwinDropResult {
  tA: number;
  tB: number;
  arrivalGap: number;
  impactSpeedA: number;
  impactSpeedB: number;
  laterLanding: number;
}

/** Both point masses start from rest and share one clock; mass is absent from the equations. */
export function solveTwinDrop({ hA, hB, mA, mB, g }: TwinDropInput): TwinDropResult {
  if (!(hA > 0) || !(hB > 0) || !(mA > 0) || !(mB > 0) || !(g > 0)) {
    throw new RangeError('Both drop heights, masses, and gravity must be positive');
  }
  const tA = Math.sqrt((2 * hA) / g);
  const tB = Math.sqrt((2 * hB) / g);
  return {
    tA,
    tB,
    arrivalGap: hA === hB ? 0 : Math.abs(tA - tB),
    impactSpeedA: Math.sqrt(2 * g * hA),
    impactSpeedB: Math.sqrt(2 * g * hB),
    laterLanding: Math.max(tA, tB),
  };
}

export interface TwinDropDopriCheck {
  tA: number;
  tB: number;
  impactSpeedA: number;
  impactSpeedB: number;
}

/** DOPRI5 integrates both heights at once and locates each ground event independently. */
export function checkTwinDrop(input: TwinDropInput): TwinDropDopriCheck {
  const exact = solveTwinDrop(input);
  const integration = dopri5(
    (_t, state, derivative) => {
      derivative[0] = -(state[1] ?? 0);
      derivative[1] = input.g;
      derivative[2] = -(state[3] ?? 0);
      derivative[3] = input.g;
    },
    [input.hA, 0, input.hB, 0],
    0,
    exact.laterLanding * 1.05,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [
        { id: 'A', g: (_t, state) => state[0] ?? 0, direction: -1 },
        { id: 'B', g: (_t, state) => state[2] ?? 0, direction: -1 },
      ],
    },
  );
  const impactA = integration.events.find((event) => event.id === 'A');
  const impactB = integration.events.find((event) => event.id === 'B');
  if (!impactA || !impactB) throw new Error('DOPRI5 did not find both twin-drop impacts');
  return {
    tA: impactA.t,
    tB: impactB.t,
    impactSpeedA: impactA.y[1] ?? 0,
    impactSpeedB: impactB.y[3] ?? 0,
  };
}
