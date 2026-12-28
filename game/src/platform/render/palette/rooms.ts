import type { FinishSpec } from './spec';

/** The finishes of the Physics wing's walls. */
export const ROOMS_FINISHES = {
  // The louvres of the dark rooms' lamps: what little of the light they catch.
  louvre: { color: '#4c4940', look: 'light' },
} as const satisfies Record<string, FinishSpec>;
