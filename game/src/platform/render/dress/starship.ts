import type { RoomDefinition, Wall, Zone } from '../../../world/definitions';
import { type ZoneColors, zoneOf } from '../zones';
import { daylit } from './daylight';
import {
  type DressPart,
  facingWall,
  Pieces,
  type SizeOf,
  wallBox,
  type WallFrame,
  wallFrames,
  WallPlan,
} from './frame';
import { addGate, gatePatch } from './gate';
import { lamplit } from './lamplight';
import { painted } from './paint';
import { electricityDrawing } from './zones/electricity';
import { energyDrawing } from './zones/energy';
import { toned, wallTone } from './zones/flat';
import { kinematicsDrawing } from './zones/kinematics';
import { matterDrawing } from './zones/matter';
import { addWindow, around, windowsOf } from './zones/windows';

// Physics (Phase U-3; the calm look since 2026-12-25): bright, quiet walls, so that the first thing
// seen is the apparatus. White panels with fine joints over a grey base band, a flat grey rail and
// a grey band under the ceiling; the wall facing the door in the topic's colour, and a gate of it
// round the way in; windows high on the outside walls; in four rooms one large drawing of the
// topic's law. All of it but the windows' frames lies flat on the wall, behind whatever stands
// there. Everything painted is one draw: the finish `paint`, each piece in its own colour, the sky's
// light worked in. No light of its own.

/** Heights above the floor (m). The ceiling's own (`h`) are given from the top. */
const BASE = [0.1, 0.435] as const;
const LOWER = [0.45, 1.06] as const;
const MID = [1.075, 2.62] as const;
const RAIL = [2.635, 2.7] as const;
const UPPER_FROM = 2.715;
/** The band under the ceiling, from the ceiling down, and the joint round every panel. */
const CORNICE = 0.3;
const JOINT = 0.012;
/** Depths off the wall (m): the panels, the bands a little behind them, a drawing on them. */
const PANEL_D = 0.012;
const BAND_D = 0.01;
const DRAWING_D = 0.0136;
/** The walls' paint in pieces this small (m): the windows' and lamps' light falls off softly on it. */
const PATCH = 0.6;

const PANEL = '#eef2f5';
const BAND = '#a9b5c0';
/** The rail and the band under the ceiling: lighter, or they weigh on the room. */
const RAIL_GREY = '#c3ccd5';
/** A panel's own shade: this share darker at most (real sheets are never quite alike). */
const SHADES = [0, 0.02, 0.008, 0.028, 0.014] as const;
/** On the coloured wall the bands and joints are its own colour, deeper. */
const FIELD_BAND = 0.62;
/** It is this much deeper than its tone, for the light painted on it (`daylit`, `lamplit`). */
const FIELD_DEEP = 0.84;
const FIELD_JOINT = 0.4;
/** Its colour runs on over the floor before it: this far (m), a coat of paint thick. */
const FLOOR_RUN = 2.2;
const LONG_RUN = 3.4;
const COAT = 0.001;

/** A large drawing of the topic's law: its wall, its place along it from the low end and up (m). */
interface Drawing {
  readonly wall: Wall;
  readonly along: readonly [number, number];
  readonly up: number;
  /** It leaves the wall's rail alone (else the rail there is a panel like the others). */
  readonly rail?: boolean;
  readonly draw: (
    out: Pieces,
    frame: WallFrame,
    along: readonly [number, number],
    up: number,
    d: number,
    colors: ZoneColors,
    wall: string,
  ) => void;
}
const DRAWINGS: Partial<Record<Zone, Drawing>> = {
  kinematics: { wall: 'east', along: [0, 26], up: 1.2, rail: true, draw: kinematicsDrawing },
  energy: { wall: 'east', along: [0.5, 11.5], up: 0.8, draw: energyDrawing },
  matter: { wall: 'east', along: [8.75, 13.65], up: 0.85, draw: matterDrawing },
  electricity: { wall: 'west', along: [0.25, 4.15], up: 0.7, draw: electricityDrawing },
};

export function starshipDeck(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const h = room.bounds.max[1] - room.bounds.min[1];
  const colors = zoneOf(room);
  const facing = facingWall(room);
  const drawing = room.zone && DRAWINGS[room.zone];
  wallFrames(room).forEach((frame, side) => {
    const plan = new WallPlan(room, frame, sizeOf);
    const edges = panelEdges(frame);
    const windows = windowsOf(room, frame, edges);
    const tone = frame.wall === facing && colors ? wallTone(colors.field) : undefined;
    const field = tone && toned(tone, FIELD_DEEP);
    const gates = colors && !field ? room.openings.filter((o) => o.wall === frame.wall) : [];
    const cut = [...windows, ...gates.map((o) => gatePatch(o, h))];
    /** A flat piece, cut round the windows and gates. */
    const flat = (hex: string, a0: number, a1: number, y0: number, y1: number, d: number) => {
      for (const p of around({ a0, a1, y0, y1 }, cut)) {
        out.add('paint', painted(wallBox(frame, p.a0, p.a1, p.y0, p.y1, 0, d, PATCH), hex));
      }
    };
    // Panels in three rows, the upper ones two modules wide; cut at the openings.
    [LOWER, MID, [UPPER_FROM, h - CORNICE - JOINT] as const].forEach(([y0, y1], row) => {
      const step = row === 2 ? 2 : 1;
      const runs = plan.runs(y0, y1, true, 0);
      for (let k = 0; k + step < edges.length; k += step) {
        const m0 = (edges[k] ?? 0) + JOINT / 2;
        const m1 = (edges[k + step] ?? 0) - JOINT / 2;
        const shade = SHADES[(3 * k + 2 * row + side) % SHADES.length] ?? 0;
        const hex = field ? toned(field, 1 - 2 * shade) : toned(PANEL, 1 - shade);
        for (const [p0, p1] of runs) {
          const [a0, a1] = [Math.max(m0, p0), Math.min(m1, p1)];
          if (a1 - a0 > 0.02) flat(hex, a0, a1, y0, y1, PANEL_D);
        }
      }
    });
    for (const [y0, y1] of [BASE, RAIL, [h - CORNICE, h] as const]) {
      // Behind a drawing the rail is a panel like the others: nothing runs through the picture.
      const plain = y0 === RAIL[0] && drawing?.wall === frame.wall && !drawing.rail;
      const own = y0 === BASE[0] ? BAND : plain ? PANEL : RAIL_GREY;
      // The coloured wall comes down to the floor, over the shell's skirting.
      const down = field && y0 === BASE[0];
      const hex = field ? toned(field, FIELD_BAND) : own;
      for (const [a0, a1] of plan.runs(y0, y1, true, 0)) {
        flat(hex, a0, a1, down ? 0 : y0, y1, down ? DRAWING_D : BAND_D);
      }
    }
    // Behind the coloured panels, or the pale wall would show as light lines between them.
    if (field && tone) {
      const hex = toned(field, FIELD_JOINT);
      for (const [y0, y1] of [[BASE[1], RAIL[0]] as const, [RAIL[0], h - CORNICE] as const]) {
        for (const [a0, a1] of plan.runs(y0, y1, true, 0)) flat(hex, a0, a1, y0, y1, 0.004);
      }
      const [s0, s1] = frame.span;
      const run = room.zone === 'kinematics' ? LONG_RUN : FLOOR_RUN;
      const coat = wallBox(frame, s0, s1, 0, COAT, 0, run);
      out.add('paint', painted(coat, toned(tone, 0.9)));
    }
    for (const window of windows) addWindow(out, frame, window);
    if (colors) for (const o of gates) addGate(out, frame, o, h, colors);
    if (drawing && colors && drawing.wall === frame.wall) {
      const [a0, a1] = drawing.along.map((a) => frame.span[0] + a) as [number, number];
      drawing.draw(out, frame, [a0, a1], drawing.up, DRAWING_D, colors, PANEL);
    }
  });
  return lamplit(daylit(out.parts()), room, sizeOf);
}

/** The panels' module (m): as near to it as an even number of equal panels along the wall allows. */
const MODULE = 1.2;

/** The joints between the panels along a wall, its ends included. */
export function panelEdges({ span: [s0, s1] }: WallFrame): number[] {
  const n = 2 * Math.round((s1 - s0) / (2 * MODULE));
  return Array.from({ length: n + 1 }, (_, i) => s0 + ((s1 - s0) * i) / n);
}
