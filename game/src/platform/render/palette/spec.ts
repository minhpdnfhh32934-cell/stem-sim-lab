import type { MATERIALS } from '../../../gameplay/item';

export type Look = (typeof MATERIALS)[number];

/** How a finish of the palette is drawn. */
export interface FinishSpec {
  readonly color: string;
  readonly look: Look;
  /** Glows in its own colour × this (a `light` look glows × 1). */
  readonly glow?: number;
  /** See-through looks: instead of the look's own opacity. */
  readonly opacity?: number;
  /** Clear lab glassware: a filter and a sheen pass on High (looks.ts GLASSWARE_LOOK). */
  readonly glassware?: boolean;
  /** Explicit roughness override (e.g. matte black blackout surfaces: roughness 1, no reflection). */
  readonly roughness?: number;
  /** Coloured per vertex: every piece in it must carry a colour (dress/paint.ts `painted`). */
  readonly vertexColors?: boolean;
}
