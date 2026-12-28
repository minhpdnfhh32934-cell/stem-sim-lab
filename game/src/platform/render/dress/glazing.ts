import type { Patch, Pieces, WallFrame } from './frame';
import { wallBox } from './frame';
import { painted } from './paint';

/** How far a window's pane stands off its wall (m): in front of the wall's painted panels. */
export const PANE_D = 0.016;

/** The rails of the hall's high windows (m): the clerestory items' own and those that carry them on. */
export const RAIL = 0.05;
export const RAIL_D = 0.06;

/** The roof light's opening, as a share of its width: the sky in it is the hall's dressing. */
export const OCULUS_PANE = 0.8;

/** A window's bars, in metres: its frame's width and depth, its glazing bars' width, and where. */
export interface Glazing {
  readonly color: string;
  readonly edge: number;
  readonly deep: number;
  readonly bar?: number;
  /** Uprights, along the wall; rails, above the floor. */
  readonly uprights?: readonly number[];
  readonly rails?: readonly number[];
}

/**
 * A window over the patch of a wall: a pane of the outside sky in a painted frame round it. The
 * glazing bars stand a little back from the frame. It lights nothing.
 */
export function glaze(out: Pieces, f: WallFrame, { a0, a1, y0, y1 }: Patch, g: Glazing): void {
  const { edge: e, deep, bar = e, uprights = [], rails = [] } = g;
  out.add('outside-sky', wallBox(f, a0, a1, y0, y1, 0, PANE_D));
  const add = (b0: number, b1: number, h0: number, h1: number, d = deep) =>
    out.add('paint', painted(wallBox(f, b0, b1, h0, h1, 0, d), g.color));
  add(a0 - e, a1 + e, y1, y1 + e);
  add(a0 - e, a1 + e, y0 - e, y0);
  add(a0 - e, a0, y0, y1);
  add(a1, a1 + e, y0, y1);
  for (const a of uprights) add(a - bar / 2, a + bar / 2, y0, y1, 0.8 * deep);
  for (const y of rails) add(a0, a1, y - bar / 2, y + bar / 2, 0.8 * deep);
}
