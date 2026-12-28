import type { RoomDefinition } from '../../../world/definitions';
import { daylit } from './daylight';
import {
  type DressPart,
  moduleEdges,
  Pieces,
  type SizeOf,
  wallBox,
  wallFrames,
  WallPlan,
} from './frame';
import { painted } from './paint';

// The cleanroom corridor: a slate wainscot under a white cap line, white walls over it, a white
// cove under the ceiling; the wall at its far end is the palest, so the way forward is the
// lightest spot. Flat paint and thin sheets in one draw, behind the rails, signs and basin.

const SLATE = '#b3c7d3';
/** The wainscot's lowest band, kicked and mopped. */
const FOOT = '#8ba1b1';
const WHITE = '#fbfdfd';
const WALL = '#e6eef1';
/** The far wall: its wainscot is as pale as the others' walls. */
const FAR_WAINSCOT = '#d5e4eb';

/** Heights above the floor (m): the foot, the wainscot's panels and its cap, on the rails' line. */
const FOOT_H = 0.12;
const PANELS_H = 0.88;
const CAP_H = 0.915;
const COVE = 0.07;
/** Depths off the wall (m): under 15 mm, so all of it lies behind what hangs there. */
const [PAINT_D, PANEL_D, CAP_D] = [0.004, 0.008, 0.014];
const SEAM = 0.008;

export function clean(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const height = room.bounds.max[1] - room.bounds.min[1];
  // The far wall: across the way in, which is the first opening.
  const entry = room.openings[0]?.wall;
  const far = { north: 'south', south: 'north', west: 'east', east: 'west' } as const;
  for (const f of wallFrames(room)) {
    const plan = new WallPlan(room, f, sizeOf);
    const end = entry !== undefined && f.wall === far[entry];
    const band = (y0: number, y1: number, d: number, color: string) => {
      for (const [a0, a1] of plan.runs(y0, y1, true, 0)) {
        out.add('paint', painted(wallBox(f, a0, a1, y0, y1, 0, d), color));
      }
    };
    band(0, FOOT_H, CAP_D, FOOT);
    band(FOOT_H, PANELS_H, PAINT_D, '#7f95a5'); // seen in the panels' joints
    const edges = moduleEdges(f.span);
    for (const [r0, r1] of plan.runs(FOOT_H, PANELS_H, true, 0)) {
      for (let k = 0; k + 1 < edges.length; k++) {
        const a0 = Math.max(r0, (edges[k] ?? 0) + SEAM / 2);
        const a1 = Math.min(r1, (edges[k + 1] ?? 0) - SEAM / 2);
        if (a1 - a0 < 0.02) continue;
        const panel = wallBox(f, a0, a1, FOOT_H, PANELS_H, 0, PANEL_D);
        out.add('paint', painted(panel, end ? FAR_WAINSCOT : SLATE));
      }
    }
    band(PANELS_H, CAP_H, CAP_D, WHITE);
    // The wall over it, up to the doorways' height and from there to the cove.
    const lintel = Math.max(CAP_H, ...plan.openings.map((o) => o.y1));
    if (lintel > CAP_H) band(CAP_H, lintel, PAINT_D, end ? WHITE : WALL);
    band(lintel, height - COVE, PAINT_D, end ? WHITE : WALL);
    band(height - COVE, height, CAP_D, WHITE);
  }
  return daylit(out.parts());
}
