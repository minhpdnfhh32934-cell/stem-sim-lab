import type { FinishSpec } from './spec';

/** The finishes of the Physics wing's walls. */
export const ROOMS_FINISHES = {
  // The louvres of the dark rooms' lamps: dim, and dark with the room when its lights go off.
  louvre: { color: '#6b675c', look: 'matte' },
} as const satisfies Record<string, FinishSpec>;
