/** Starting values and drawing choices for the Bài 10 simultaneous-release lesson. */
export const TWIN_DROP_DEFAULTS = {
  hA: 8,
  hB: 15,
  mA: 1,
  mB: 2,
  g: 9.81,
} as const;

export const TWIN_DROP_MIN_HEIGHT = 0.1;
export const TWIN_DROP_MAX_HEIGHT = 200;
export const TWIN_DROP_DRAW_MIN_RADIUS = 0.6;

export function twinDropDrawRadius(maxHeight: number): number {
  return Math.max(TWIN_DROP_DRAW_MIN_RADIUS, 0.105 * maxHeight);
}
