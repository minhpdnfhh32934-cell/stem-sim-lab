import type { FinishSpec } from './spec';

/** The finishes of furniture. */
export const THINGS_FINISHES = {
  /** The lit seam where a door's two leaves meet: the cyan of the strips, calmer beside them. */
  'seam-cyan': { color: '#5fb4cf', look: 'light' },
} as const satisfies Record<string, FinishSpec>;
