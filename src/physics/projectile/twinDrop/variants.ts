import { steelSphereDiameter } from '@/physics/projectile/steelSphere';

/** Starting values and drawing choices for the Bài 10 simultaneous-release lesson. */
export const TWIN_DROP_DEFAULTS = {
  h1: 4,
  h2: 8,
  m1: 4,
  m2: 7,
  g: 9.81,
} as const;

export const TWIN_DROP_MIN_HEIGHT = 0.1;
export const TWIN_DROP_MAX_HEIGHT = 200;
export const TWIN_DROP_ENLARGEMENT = 10;
export const TWIN_DROP_2D_ENLARGEMENT = 6;
export const TWIN_DROP_2D_PAD_WIDTH = 0.96;
export const TWIN_DROP_3D_PAD_WIDTH = 1.1;
export const TWIN_DROP_PAD_GAP = 0.25;

export function twinDropSeparation(r1: number, r2: number, padWidth: number): number {
  return Math.max(r1 + r2 + TWIN_DROP_PAD_GAP, padWidth + TWIN_DROP_PAD_GAP);
}

export function twinDropDrawRadius(mass: number, enlargement = TWIN_DROP_2D_ENLARGEMENT): number {
  return (steelSphereDiameter(mass) * enlargement) / 2;
}
