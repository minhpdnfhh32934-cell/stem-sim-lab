import * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import { BASEBOARD_H } from '../roomShell';
import {
  type DressPart,
  type Patch,
  Pieces,
  type SizeOf,
  wallBox,
  type WallFrame,
  wallFrames,
  WallPlan,
} from './frame';
import { glaze, OCULUS_PANE, RAIL, RAIL_D } from './glazing';
import { greenWall, ivy } from './ivy';
import { painted } from './paint';

// The hall: its roof rests on a ring of sky, panes on all four walls between the pilasters, with
// the clerestory items' rails running on through every bay; two tall windows in the south corners;
// under the ring a ledge with ivy and quiet panel joints; timber slats behind the lounges' benches
// and the reception desk, a green wall where a closed subject has no door.
// Panes are one draw, everything painted another. Below the ring nothing but the south windows is
// bright: the boards, signs and displays stay the lightest things there. The round roof light over the
// emblem opens on the same sky.

/** The ring's panes, above the floor (m): under the beams, above the wordmark. */
export const RING = { y0: 6.3, y1: 8.2 } as const;
/** The south corners' windows. */
export const TALL = { y0: 1.3, y1: 6.1 } as const;
const FRAME = '#3a424b';
const EDGE = 0.1;
const LEDGE = '#8c98a4';
const JOINT = '#a9b3bc';
/** About how far apart the mullions stand (m). */
const BAY = 2.4;
/** Timber slats: their colours in turn, their width, pitch and depth, and the board behind them. */
const TIMBER = ['#c79a66', '#bd8f5b', '#cfa370'];
const SLAT = { w: 0.09, pitch: 0.15, d: 0.04, back: '#5b4a3a' } as const;
/** The top of what a free bay gets (m), under the ivy. */
const FREE_TOP = 4.25;
/** The wainscot's top, where joints and slats begin (m). */
const WAINSCOT = 1.12;

/** The roof light's pane, by its geometry's name: it goes while the squad's hole is there. */
export const SKYLIGHT = 'skylight';

/** A stretch of a wall between two pilasters, or a pilaster and a corner. */
type Bay = readonly [a0: number, a1: number];

export function hall(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const height = room.bounds.max[1] - room.bounds.min[1];
  for (const [side, f] of wallFrames(room).entries()) {
    const plan = new WallPlan(room, f, sizeOf);
    const bays = baysOf(plan, height);
    // A high window item inside the ring: its rails go on through every bay.
    const high = plan.occupants.find((o) => o.y0 > RING.y0 && o.y1 < RING.y1);
    const rails = high ? [high.y0 + RAIL / 2, high.y1 - RAIL / 2] : [];
    for (const [i, [a0, a1]] of bays.entries()) {
      const pane = { a0: a0 + EDGE, a1: a1 - EDGE, ...RING };
      const inner = high && high.a0 > a0 && high.a1 < a1 ? high : null;
      const uprights = steps([pane.a0, pane.a1]);
      glaze(out, f, pane, { color: FRAME, edge: EDGE, deep: 0.08, bar: 0.07, uprights });
      const free: Bay[] = inner
        ? [
            [pane.a0, inner.a0],
            [inner.a1, pane.a1],
          ]
        : [[pane.a0, pane.a1]];
      for (const y of rails) {
        for (const [r0, r1] of free) {
          const rail = wallBox(f, r0, r1, y - RAIL / 2, y + RAIL / 2, 0, RAIL_D);
          out.add('paint', painted(rail, FRAME));
        }
      }
      out.add('paint', painted(wallBox(f, a0, a1, RING.y0 - 0.24, RING.y0 - EDGE, 0, 0.11), LEDGE));

      const corner = i === 0 || i === bays.length - 1;
      const tall = { a0: a0 + 0.35, a1: a1 - 0.3, ...TALL };
      if (corner && f.wall === 'south' && plan.clear(tall)) {
        glaze(out, f, tall, {
          color: FRAME,
          edge: 0.08,
          deep: 0.08,
          bar: 0.06,
          uprights: [(tall.a0 + tall.a1) / 2],
          rails: [TALL.y0 + 1.6, TALL.y0 + 3.2],
        });
      } else if (corner && f.wall === 'north' && plan.clear({ a0, a1, y0: WAINSCOT, y1: 6 })) {
        slats(out, f, { a0, a1, y0: WAINSCOT, y1: RING.y0 - 0.24 });
      } else {
        joints(out, plan, [a0, a1], uprights);
        // A long bay with nothing on its middle (a closed subject's door): timber behind the
        // reception desk, a green wall elsewhere.
        const middle = (a0 + a1) / 2;
        const on = (w: number, y0: number) => ({
          a0: middle - w / 2,
          a1: middle + w / 2,
          y0,
          y1: FREE_TOP,
        });
        if (!corner && plan.clear(on(4, 0.12), 0.05, 1.2)) {
          if (f.wall === 'north') slats(out, f, on(4, 0.12));
          else if (plan.clear(on(5.4, 0.95))) greenWall(out, f, on(5.4, 0.95));
        }
      }
      // Ivy under the ledge, over both ends of a long bay: green between the sky and the boards.
      if (!corner) {
        const w = 0.32 * (a1 - a0);
        const at = 0.35;
        const top = RING.y0 - 0.3;
        ivy(out, f, [a0 + at, a0 + at + w], top, 1.5, 2 * side);
        ivy(out, f, [a1 - at - w, a1 - at], top, 1.5, 2 * side + 1);
      }
    }
  }
  const parts = out.parts();
  // The roof light: a pane of its own (a draw), so that it can go alone (EmergencyView).
  const roof = room.placements.find((p) => p.item === 'hub-oculus');
  const size = roof && sizeOf(roof.item);
  if (roof && size) {
    // Just over the prop's glowing ring (6 cm under the ceiling) and wider than its opening: looked
    // at aslant, no edge shows, and by night the ring frames it.
    const pane = new THREE.CircleGeometry(((OCULUS_PANE + 0.05) * (size[0] ?? 0)) / 2, 48)
      .rotateX(Math.PI / 2) // facing down
      .translate(roof.position[0], room.bounds.max[1] - 0.05, roof.position[2]);
    pane.name = SKYLIGHT;
    parts.push({ finish: 'outside-sky', geometry: pane });
  }
  return parts;
}

/** The bays of a wall: its span less the pilasters, which stand on it from floor to roof. */
function baysOf(plan: WallPlan, height: number): Bay[] {
  const pilasters = plan.occupants
    .filter((o) => o.y0 < 0.1 && o.y1 > 0.9 * height)
    .sort((p, q) => p.a0 - q.a0);
  const bays: Bay[] = [];
  let from = plan.frame.span[0];
  for (const p of pilasters) {
    if (p.a0 - from > 1) bays.push([from, p.a0]);
    from = Math.max(from, p.a1);
  }
  if (plan.frame.span[1] - from > 1) bays.push([from, plan.frame.span[1]]);
  return bays;
}

/** Places about `BAY` apart that share a stretch evenly, its ends left out. */
function steps([a0, a1]: Bay): number[] {
  const n = Math.max(1, Math.round((a1 - a0) / BAY));
  return Array.from({ length: n - 1 }, (_, i) => a0 + ((a1 - a0) * (i + 1)) / n);
}

/**
 * Thin joints of large wall panels, under the ring's mullions, down to the wainscot or, where there is
 * none (beside a door), to the skirting; behind the boards that hang there.
 */
function joints(out: Pieces, plan: WallPlan, [a0, a1]: Bay, uprights: readonly number[]): void {
  const add = (b0: number, b1: number, y0: number, y1: number) =>
    out.add('paint', painted(wallBox(plan.frame, b0, b1, y0, y1, 0, 0.003), JOINT));
  const top = RING.y0 - 0.24;
  for (const a of uprights) {
    const door = plan.openings.find((o) => o.a0 < a + 0.05 && a - 0.05 < o.a1); // from its lintel up
    const low = plan.occupants.some((o) => o.y0 < 0.1 && o.y1 > 1 && o.a0 < a && a < o.a1);
    add(a - 0.007, a + 0.007, door?.y1 ?? (low ? WAINSCOT : BASEBOARD_H), top);
  }
  add(a0, a1, 4.33, 4.344);
}

/** Upright timber slats over a dark board, on the patch of a wall. */
function slats(out: Pieces, f: WallFrame, { a0, a1, y0, y1 }: Patch): void {
  out.add('paint', painted(wallBox(f, a0, a1, y0, y1, 0, 0.012), SLAT.back));
  const n = Math.floor((a1 - a0 - SLAT.w) / SLAT.pitch);
  const from = (a0 + a1 - n * SLAT.pitch) / 2;
  for (let i = 0; i <= n; i++) {
    const a = from + i * SLAT.pitch;
    const color = TIMBER[(i * 5) % TIMBER.length] ?? '#c79a66';
    out.add(
      'paint',
      painted(wallBox(f, a - SLAT.w / 2, a + SLAT.w / 2, y0, y1, 0.012, SLAT.d), color),
    );
  }
}
