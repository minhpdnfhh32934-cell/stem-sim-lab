import * as THREE from 'three';
import type { RoomDefinition, Wall, Zone } from '../../../../world/definitions';
import { onWall, type Patch, type Pieces, wallBox, type WallFrame } from '../frame';
import { ivy } from '../ivy';
import { painted } from '../paint';

// The Physics rooms' windows (2026-12-25): ribbons high on their outside walls, over everything a
// learner reads, and a tall window in the corner of two low rooms. The glass is a flat pane in the
// finish `outside-sky`, which the renderer paints with the sky; no light comes from it. Under some
// of them ivy hangs from a trough, clear of the boards and signs below.

interface WindowSpec {
  readonly wall: Wall;
  /** Along the wall from its low end (m): its ends, each moved in to the next joint of the panels. */
  readonly along?: readonly [number, number];
  /** The same, taken as it is (a window in a corner, narrower than a panel). */
  readonly exactly?: readonly [number, number];
  /** Up from the floor (m). */
  readonly up: readonly [number, number];
  /** How many panes side by side. */
  readonly panes: number;
  /** A bar across at this height (m). */
  readonly bar?: number;
  /** Troughs of ivy under it: along the wall from its low end, and how far down it hangs (m). */
  readonly ivy?: readonly (readonly [from: number, to: number, long: number])[];
}

const WINDOWS: Partial<Record<Zone, readonly WindowSpec[]>> = {
  kinematics: [
    {
      wall: 'east',
      along: [0.65, 11.25],
      up: [2.95, 5.25],
      panes: 4,
      ivy: [[0.7, 11.2, 0.9]],
    },
    {
      wall: 'west',
      along: [0.65, 7.25],
      up: [2.95, 5.25],
      panes: 2,
      ivy: [[0.7, 3, 0.9]],
    },
  ],
  dynamics: [{ wall: 'north', along: [1.2, 10.8], up: [2.95, 3.9], panes: 4 }],
  energy: [
    { wall: 'north', along: [1.1, 7.9], up: [2.95, 3.9], panes: 3, ivy: [[3.45, 5.55, 0.7]] },
  ],
  matter: [
    { wall: 'north', along: [0.25, 3.35], up: [2, 3.45], panes: 1 },
    { wall: 'north', along: [7.65, 10.75], up: [2, 3.45], panes: 1 },
  ],
  waves: [
    {
      wall: 'south',
      along: [0.2, 11.6],
      up: [2.95, 3.85],
      panes: 4,
      ivy: [
        [3.35, 5.95, 0.7],
        [7.15, 9.75, 0.7],
      ],
    },
  ],
  electricity: [{ wall: 'south', exactly: [12.25, 13.85], up: [1.05, 3.45], panes: 1, bar: 2.62 }],
  magnetism: [{ wall: 'south', exactly: [8.05, 10.35], up: [1.05, 3.45], panes: 2, bar: 2.62 }],
};

export interface Window extends Patch {
  readonly panes: number;
  readonly bar?: number | undefined;
  readonly ivy: readonly (readonly [number, number, number])[];
}

/** The windows of a room's wall, whose panels meet at `edges`. */
export function windowsOf(
  room: RoomDefinition,
  { wall, span }: WallFrame,
  edges: readonly number[],
): Window[] {
  return (room.zone ? (WINDOWS[room.zone] ?? []) : [])
    .filter((w) => w.wall === wall)
    .map(({ along, exactly, up: [y0, y1], panes, bar, ivy: green = [] }) => {
      const [from, to] = (exactly ?? along ?? [0, 0]).map((a) => span[0] + a) as [number, number];
      const joints = along ? edges.filter((e) => e >= from - 1e-6 && e <= to + 1e-6) : [];
      const [a0, a1] = [joints[0] ?? from, joints[joints.length - 1] ?? to];
      const troughs = green.map(([g0, g1, long]) => [span[0] + g0, span[0] + g1, long] as const);
      return { a0, a1, y0, y1, panes, bar, ivy: troughs };
    });
}

/** What is left of a piece of wall round its windows. */
export function around(piece: Patch, windows: readonly Patch[]): Patch[] {
  let left = [piece];
  for (const w of windows) {
    left = left.flatMap((p) => {
      if (p.a0 >= w.a1 || w.a0 >= p.a1 || p.y0 >= w.y1 || w.y0 >= p.y1) return [p];
      const [a0, a1] = [Math.max(p.a0, w.a0), Math.min(p.a1, w.a1)];
      return [
        { ...p, a1: a0 },
        { ...p, a0: a1 },
        { a0, a1, y0: p.y0, y1: w.y0 },
        { a0, a1, y0: w.y1, y1: p.y1 },
      ];
    });
  }
  return left.filter((p) => p.a1 - p.a0 > 0.02 && p.y1 - p.y0 > 0.005);
}

/** The frame's bars: how wide and how deep; the bars between the panes. */
const FRAME = [0.06, 0.045] as const;
const BAR = [0.04, 0.036] as const;
/** The glass, off the wall, and the dark seal round each pane. */
const PANE_D = 0.016;
const SEAL = 0.012;
const SEAL_COLOR = '#25292e';

export function addWindow(out: Pieces, frame: WallFrame, w: Window): void {
  const [f, deep] = FRAME;
  const bar = (a0: number, a1: number, y0: number, y1: number, d: number = deep) =>
    out.add('aluminium', wallBox(frame, a0, a1, y0, y1, 0, d));
  bar(w.a0, w.a1, w.y0, w.y0 + f);
  bar(w.a0, w.a1, w.y1 - f, w.y1);
  bar(w.a0, w.a0 + f, w.y0 + f, w.y1 - f);
  bar(w.a1 - f, w.a1, w.y0 + f, w.y1 - f);
  const [i0, i1, j0, j1] = [w.a0 + f, w.a1 - f, w.y0 + f, w.y1 - f];
  const [b, shallow] = BAR;
  const uprights = Array.from(
    { length: w.panes - 1 },
    (_, k) => i0 + ((i1 - i0) * (k + 1)) / w.panes,
  );
  for (const a of uprights) bar(a - b / 2, a + b / 2, j0, j1, shallow);
  if (w.bar !== undefined) bar(i0, i1, w.bar - b / 2, w.bar + b / 2, shallow - 0.002);
  // The panes' edges, then the dark seal along each: the frame reads against a bright sky.
  const columns = [i0, ...uprights.flatMap((a) => [a - b / 2, a + b / 2]), i1];
  const rows = w.bar === undefined ? [j0, j1] : [j0, w.bar - b / 2, w.bar + b / 2, j1];
  const seal = (a0: number, a1: number, y0: number, y1: number) =>
    out.add('paint', painted(wallBox(frame, a0, a1, y0, y1, 0, PANE_D + 0.004), SEAL_COLOR));
  for (let i = 0; i < columns.length; i += 2) {
    for (let j = 0; j < rows.length; j += 2) {
      const [a0 = 0, a1 = 0] = [columns[i], columns[i + 1]];
      const [y0 = 0, y1 = 0] = [rows[j], rows[j + 1]];
      seal(a0, a1, y0, y0 + SEAL);
      seal(a0, a1, y1 - SEAL, y1);
      seal(a0, a0 + SEAL, y0 + SEAL, y1 - SEAL);
      seal(a1 - SEAL, a1, y0 + SEAL, y1 - SEAL);
    }
  }
  out.add(
    'outside-sky',
    new THREE.PlaneGeometry(i1 - i0, j1 - j0).applyMatrix4(
      onWall(frame, (i0 + i1) / 2, (j0 + j1) / 2, PANE_D),
    ),
  );
  w.ivy.forEach(([g0, g1, long], k) => ivy(out, frame, [g0, g1], w.y0 - 0.01, long, 11 + k));
}
