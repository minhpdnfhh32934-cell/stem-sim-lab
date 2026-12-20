/** Starting values for the Bài 10 marker lesson; dimensions and the illustration are reviewed separately. */
export const FALL_MARKER_HEIGHT = 8;

export const FALL_MARKER_DEFAULTS = {
  s: FALL_MARKER_HEIGHT / 2,
  m: 1,
  g: 9.81,
} as const;

/** A point-mass sphere is drawn larger so it remains readable in the lesson picture. */
export const FALL_MARKER_DRAW_RADIUS = 0.9;
