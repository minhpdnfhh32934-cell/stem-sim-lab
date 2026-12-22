import type { Prop } from '../../../gameplay/props';
import { box, part, type PropBuilder } from './parts';

// Phase N11 (2026-12-13): sealed "Coming soon" room fronts along the Physics gallery, "hidden in
// black" (owner; lead's review 2026-12-13): the starship sliding door's shape (props/starship.ts) —
// outer frame, a closed pair of leaves, vision strips, the header's sign housing — all matte black
// (#05070a, roughness 1, no reflection, opaque), with only a thin dim edge round the doorway and on
// the leaves' groove and seams so it reads as a door, and the lit header sign (comingSoonSigns.ts)
// the one bright thing. One merged mesh per finish (3 parts) so DecorBatches batches all six
// gallery fronts together. No lights, no red LED.

/** A box between two corners. */
const span = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** Doorway dimensions matching the starship door frame (props/starship.ts). */
const OPENING = 2;
const HEIGHT = 2.6;
/** Central meeting groove half-width (m) between the two closed leaves. */
const GROOVE_HALF = 0.018;
/** Horizontal hull seam heights from the floor (m), matching starship.ts. */
const SEAMS = [0.32, 1.05, 1.95];

/**
 * Local rectangle of the lit header sign plane on a `coming-soon-portal` of size `[w, h, d]`:
 * centred in x, inside the header bar above the doorway, flush with the front (+z) face of the
 * sign housing. Shared by the prop builder and `comingSoonSigns.ts`.
 */
export function comingSoonSignRect([w = 2.6, h = 2.95, d = 0.12]: readonly number[]): {
  readonly width: number;
  readonly height: number;
  readonly y: number;
  readonly z: number;
} {
  const bottom = -h / 2;
  const head = bottom + Math.min(HEIGHT, h - 0.25);
  const top = h / 2;
  const band = Math.max(0.14, top - head - 0.08);
  return {
    width: Math.min(OPENING - 0.08, w - 0.24),
    height: band,
    y: (head + top) / 2,
    z: d / 2 + 0.002,
  };
}

/**
 * Sealed starship-style door portal (back on the wall at −d/2, front facing +z):
 * - `blackout`: jambs, header, the two closed leaves recessed inside the frame, their raised inset
 *   panels and vision strips, the header's sign housing — matte black;
 * - `blackout-edge`: a thin dim line round the doorway, the leaves' meeting groove and hull seams;
 * - `body`: the kick band and sill, in the item's colour (black, matte).
 */
const portal: PropBuilder = ([w = 2.6, h = 2.95, d = 0.12]) => {
  const bottom = -h / 2;
  const top = h / 2;
  const zBack = -d / 2;
  const zFront = d / 2;
  const zFrame = zFront - 0.008;
  const zLeaf = zFront - 0.026;
  const half = Math.min(OPENING / 2, w / 2 - 0.08);
  const head = bottom + Math.min(HEIGHT, h - 0.25);

  // Outer starship frame: two jambs + header.
  const jambs = [
    span(-w / 2, bottom, zBack, -half, head, zFrame),
    span(half, bottom, zBack, w / 2, head, zFrame),
  ];
  const header = span(-w / 2, head, zBack, w / 2, top, zFrame);

  // Two closed leaves sitting recessed inside the frame, separated by the central meeting groove.
  const leftLeaf = span(-half, bottom + 0.01, zBack, -GROOVE_HALF, head, zLeaf);
  const rightLeaf = span(GROOVE_HALF, bottom + 0.01, zBack, half, head, zLeaf);

  // Dark seams, central groove, floor sill, kick band, and header sign housing.
  const groove = span(-GROOVE_HALF, bottom + 0.01, zBack, GROOVE_HALF, head, zLeaf - 0.006);
  const sill = span(-half, bottom, zBack, half, bottom + 0.012, zFrame);
  const kick = [
    span(-half, bottom + 0.012, zLeaf - 0.004, -GROOVE_HALF, bottom + 0.12, zLeaf + 0.004),
    span(GROOVE_HALF, bottom + 0.012, zLeaf - 0.004, half, bottom + 0.12, zLeaf + 0.004),
  ];
  const seams = SEAMS.flatMap((y) => {
    const sy = bottom + y;
    if (sy >= head - 0.02) return [];
    return [
      span(-half, sy - 0.006, zLeaf - 0.004, -GROOVE_HALF, sy + 0.006, zLeaf + 0.004),
      span(GROOVE_HALF, sy - 0.006, zLeaf - 0.004, half, sy + 0.006, zLeaf + 0.004),
    ];
  });
  const sign = comingSoonSignRect([w, h, d]);
  const signHousing = span(
    -sign.width / 2 - 0.02,
    sign.y - sign.height / 2 - 0.015,
    zFrame - 0.004,
    sign.width / 2 + 0.02,
    sign.y + sign.height / 2 + 0.015,
    zFront,
  );

  // The doorway's dim edge: a thin line on the frame's face round the opening.
  const EDGE = 0.02;
  const edges = [
    span(-half - EDGE, bottom, zFrame, -half, head + EDGE, zFrame + 0.004),
    span(half, bottom, zFrame, half + EDGE, head + EDGE, zFrame + 0.004),
    span(-half, head, zFrame, half, head + EDGE, zFrame + 0.004),
  ];
  // Raised inset panels on both closed leaves (matching starship.ts), black too.
  const insetBottom = bottom + 0.45;
  const insetTop = Math.min(head - 0.15, bottom + 1.85);
  const insetInner = GROOVE_HALF + 0.12;
  const insetOuter = half - 0.1;
  const leafPanels =
    insetOuter > insetInner + 0.1
      ? [
          span(-insetOuter, insetBottom, zLeaf, -insetInner, insetTop, zLeaf + 0.006),
          span(insetInner, insetBottom, zLeaf, insetOuter, insetTop, zLeaf + 0.006),
        ]
      : [];

  // Matte black (#05070a, roughness 1, no reflection, opaque) vision strips on both closed leaves.
  const stripMid = (insetInner + insetOuter) / 2;
  const stripHalf = 0.065;
  const stripBottom = insetBottom + 0.65;
  const stripTop = insetTop - 0.1;
  const strips =
    stripTop > stripBottom + 0.05
      ? [
          span(
            -stripMid - stripHalf,
            stripBottom,
            zLeaf + 0.004,
            -stripMid + stripHalf,
            stripTop,
            zLeaf + 0.01,
          ),
          span(
            stripMid - stripHalf,
            stripBottom,
            zLeaf + 0.004,
            stripMid + stripHalf,
            stripTop,
            zLeaf + 0.01,
          ),
        ]
      : [span(-0.15, bottom + 1.1, zLeaf, 0.15, bottom + 1.7, zLeaf + 0.01)];

  return [
    part('blackout', true, [
      ...jambs,
      header,
      leftLeaf,
      rightLeaf,
      ...leafPanels,
      ...strips,
      signHousing,
    ]),
    part('blackout-edge', false, [...edges, groove, ...seams]),
    // The kick band and sill in the item's own colour (black, matte): its one body part.
    part('body', false, [sill, ...kick]),
  ];
};

export const COMING_SOON_PROPS = {
  'coming-soon-portal': portal,
} satisfies Partial<Record<Prop, PropBuilder>>;
