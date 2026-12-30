import type { RoomDefinition, Zone } from '../../../world/definitions';
import { ZONE_COLORS } from '../zones';
import { PATCH, type Patch, type Pieces, wallBox, type WallFrame } from './frame';
import { painted } from './paint';
import { floorTone, wallTone } from './zones/flat';

type Opening = RoomDefinition['openings'][number];

/** Half a gate (m): half the door's frame (its 2.6 m item) and 0.35 m of wall beside it. */
const HALF = 1.65;
const EDGE = 0.03;
/** Off the wall (m): over the shell's skirting, behind all that hangs there. */
const DEPTH = 0.0136;
/** How far out over the floor its colour runs (m). */
const SILL = 0.7;

/** The wall a door's gate takes, from the floor to the ceiling. */
export const gatePatch = (o: Opening, height: number): Patch => ({
  a0: o.center - HALF,
  a1: o.center + HALF,
  y0: 0,
  y1: height,
});

/**
 * A door's gate: round it a flat frame in its topic's wall colour, up to the ceiling, with a fine
 * edge in the topic's bright one; the colour runs on over the floor before it, as a coloured
 * wall's does. The same on both sides of a door: the hall's and the room's.
 */
export function addGate(
  out: Pieces,
  frame: WallFrame,
  o: Opening,
  height: number,
  zone: Zone,
): void {
  const field = wallTone(zone);
  const { line } = ZONE_COLORS[zone];
  const { a0, a1 } = gatePatch(o, height);
  const [door0, door1] = [o.center - o.width / 2, o.center + o.width / 2];
  // Cut at the door's top too: the pieces beside and over the door meet in the same light.
  for (const [y0, y1] of [
    [0, o.height],
    [o.height, height],
  ] as const) {
    const cover = (hex: string, p0: number, p1: number) =>
      out.add('paint', painted(wallBox(frame, p0, p1, y0, y1, 0, DEPTH, PATCH), hex));
    cover(field, a0 + EDGE, door0);
    cover(field, door1, a1 - EDGE);
    if (y0 > 0) cover(field, door0, door1);
    cover(line, a0, a0 + EDGE);
    cover(line, a1 - EDGE, a1);
  }
  out.add('paint', painted(wallBox(frame, a0, a1, 0, 0.001, 0, SILL), floorTone(zone)));
}
