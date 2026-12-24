import { steelSphereDiameter } from '@/physics/projectile/steelSphere';

/** Starting values for the Bài 10 marker lesson; dimensions and the illustration are reviewed separately. */
export const FALL_MARKER_HEIGHT = 5;
export const FALL_MARKER_BAND_WIDTH = 0.12;

export const FALL_MARKER_DEFAULTS = {
  s: 2,
  m: 4,
  g: 9.81,
} as const;

/** The illustration enlarges a 4 kg steel shot to a readable, review-pending size. */
export const FALL_MARKER_ENLARGEMENT = 5.5;
export const FALL_MARKER_DRAW_RADIUS =
  (steelSphereDiameter(FALL_MARKER_DEFAULTS.m) * FALL_MARKER_ENLARGEMENT) / 2;

export function fallMarkerDrawRadius(mass: number): number {
  return (steelSphereDiameter(mass) * FALL_MARKER_ENLARGEMENT) / 2;
}
