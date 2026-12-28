import * as THREE from 'three';
import type { RoomDefinition, Zone } from '../../../world/definitions';
import { rod } from '../props/parts';
import { ZONE_COLORS } from '../zones';
import {
  type DressPart,
  type Patch,
  Pieces,
  type SizeOf,
  wallBox,
  wallFrames,
  type WallFrame,
  WallPlan,
  wallPoint,
  footprint,
} from './frame';
import { ivy } from './ivy';
import { painted } from './paint';
import { mixed, toned, wallTone } from './zones/flat';

// Physics Gallery (N11, 2026-12-14; its eight gates since 2026-12-25): a bright corridor whose doors
// stand in portals of their topic's colour, faceted light rings between them, wide panels with fine
// joints. The LEDs glow but cast no light. Everything painted is one draw (the finish `paint`).

const PANEL_DEPTH = 0.012;
const PORTAL_MARGIN = 0.02;
const WARM = new THREE.Color('#f2a33a');
const ELECTRIC = new THREE.Color('#34c6f4');

const PANEL = '#e8edf1';
const JOINT_COLOR = '#9aa6b1';
const BAND = '#8c98a4';
const CORNICE = '#c3ccd5';
/** The panels' rows (m above the floor): a base band, three rows, a band under the ceiling. */
const ROWS = [0.14, 1.33, 2.52, 3.7] as const;
const JOINT = 0.014;

/** Each door outline's colour is a topic's: the topic of the room behind it. */
const TOPIC = {
  amber: 'kinematics',
  electric: 'electricity',
  green: 'dynamics',
  orange: 'energy',
  violet: 'optics',
  blue: 'matter',
  teal: 'waves',
  red: 'magnetism',
} as const satisfies Record<string, Zone>;
type Accent = keyof typeof TOPIC;
type RoomOpening = RoomDefinition['openings'][number];

/** An opening's topic colour (Dynamics green, Optics violet, Waves teal…), else amber west, cyan east. */
const accentOf = ({ accent, center }: RoomOpening): Accent =>
  accent ?? (center < 0 ? 'amber' : 'electric');

const FLOOR_JOINT = '#68737d';
/** A portal: half the door's frame (its 2.6 m item) and 0.35 m of wall beside it, up to the cornice. */
const PORTAL_HALF = 1.65;
const EDGE = 0.03;
/** The corridor's dark end, the wall of the optics room's door: that topic's black, a little violet. */
const { field: DARK, line: VIOLET } = ZONE_COLORS.optics;
const NIGHT = `#${mixed(DARK, VIOLET)(0.1).getHexString()}`;

export function futureGallery(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const { min, max } = room.bounds;
  const height = max[1] - min[1];
  const frames = wallFrames(room);
  const plans = new Map(frames.map((f) => [f.wall, new WallPlan(room, f, sizeOf)]));
  const gates = new Map(
    frames.map((frame) => [
      frame.wall,
      [...portalPatches(room, frame, sizeOf), ...doorPortals(room, frame, height)],
    ]),
  );

  for (const frame of frames) {
    const plan = planFor(plans, frame.wall);
    // Flat cladding lies behind everything on the wall: cut at the doorways and their portals only.
    // The way in is behind a thin plate by its door, so its cladding is thinner still.
    const depth = frame.wall === 'west' ? 0.006 : PANEL_DEPTH;
    const end = frame.wall === 'east';
    const cover = (hex: string, y0: number, y1: number, d: number) => {
      for (const [a0, a1] of wallRuns(plan, gates.get(frame.wall) ?? [], y0, y1)) {
        out.add('paint', painted(wallBox(frame, a0, a1, y0, y1, 0, d), hex));
      }
    };
    ROWS.slice(1).forEach((top, i) => {
      cover(end ? NIGHT : PANEL, (ROWS[i] ?? 0) + JOINT, top, depth);
      cover(
        end ? toned(NIGHT, 0.4) : JOINT_COLOR,
        ROWS[i] ?? 0,
        (ROWS[i] ?? 0) + JOINT,
        depth - 0.003,
      );
    });
    cover(end ? toned(NIGHT, 0.5) : BAND, 0, ROWS[0], depth + 0.002);
    cover(end ? toned(NIGHT, 0.5) : CORNICE, ROWS[3], height, depth);
  }

  addPortals(room, frames, height, out);
  addRibs(frames, plans, gates, out);
  addFloor(room, out);
  addCeiling(room, out);
  addDoorAccents(room, frames, out);
  addInfoPanels(frames, plans, out);
  addIvy(frames, out);
  return out.parts();
}

/** Where the doors' portals stand on a wall (none round the way in, on the west end). */
const doorPortals = (room: RoomDefinition, frame: WallFrame, height: number): Patch[] =>
  room.openings
    .filter((o) => o.wall === frame.wall && o.wall !== 'west')
    .map((o) => ({ a0: o.center - PORTAL_HALF, a1: o.center + PORTAL_HALF, y0: 0, y1: height }));

/**
 * Round each door a flat portal in its topic's wall colour, from the floor to the ceiling, with a
 * fine edge in the topic's bright one: the corridor's gates, told apart from its far end.
 */
function addPortals(room: RoomDefinition, frames: WallFrame[], height: number, out: Pieces): void {
  for (const o of room.openings) {
    const frame = frameFor(frames, o.wall);
    const { field: wall, line } = ZONE_COLORS[TOPIC[accentOf(o)]];
    const field = wallTone(wall);
    for (const { a0, a1 } of doorPortals({ ...room, openings: [o] }, frame, height)) {
      const half = o.width / 2;
      const cover = (hex: string, p0: number, p1: number, y0: number, y1: number, d: number) =>
        out.add('paint', painted(wallBox(frame, p0, p1, y0, y1, 0, d), hex));
      cover(field, a0 + EDGE, o.center - half, 0, height, PANEL_DEPTH);
      cover(field, o.center + half, a1 - EDGE, 0, height, PANEL_DEPTH);
      cover(field, o.center - half, o.center + half, o.height, height, PANEL_DEPTH);
      cover(line, a0, a0 + EDGE, 0, height, PANEL_DEPTH + 0.002);
      cover(line, a1 - EDGE, a1, 0, height, PANEL_DEPTH + 0.002);
    }
  }
}

/** Troughs of ivy under the ceiling's band, between the gates and the light rings: wall, middle, length (m). */
const TROUGHS = [
  ['south', -1.6, 2.6],
  ['north', 5.6, 2.4],
  ['south', 7.8, 3.4],
  ['north', 14.3, 3.4],
  ['south', 20.5, 3.4],
  ['north', 26.8, 3.4],
  ['south', 32.8, 3.4],
] as const;

function addIvy(frames: WallFrame[], out: Pieces): void {
  TROUGHS.forEach(([wall, x, w], i) => {
    ivy(out, frameFor(frames, wall), [x - w / 2, x + w / 2], ROWS[3] - 0.04, 0.85, 31 + i);
  });
}

function addRibs(
  frames: ReturnType<typeof wallFrames>,
  plans: Map<string, WallPlan>,
  portals: Map<string, Patch[]>,
  out: Pieces,
): void {
  const north = frameFor(frames, 'north');
  const south = frameFor(frames, 'south');
  const crown = [
    new THREE.Vector3(3.48, -1.91, 0),
    new THREE.Vector3(3.84, -1.72, 0),
    new THREE.Vector3(3.84, 1.72, 0),
    new THREE.Vector3(3.48, 1.91, 0),
  ];
  // One ring in each stretch between two doors' portals, clear of the lamps and diffusers.
  const stations = [-3.5, 4, 11.6, 17, 24, 29.6, 36];
  for (const x of stations) {
    for (let i = 0; i < crown.length - 1; i++) {
      const a = crown[i];
      const b = crown[i + 1];
      if (!a || !b) continue;
      const from = new THREE.Vector3(x, a.x, a.y);
      const to = new THREE.Vector3(x, b.x, b.y);
      if (beamClearsWallOccupants(from, to, 0.095, frames, plans))
        addBeam(out, from, to, 0.095, 'aluminium');
      const glowOffset =
        i === 0
          ? new THREE.Vector3(0, 0, 0.09)
          : i === 2
            ? new THREE.Vector3(0, 0, -0.09)
            : new THREE.Vector3(0, -0.09, 0);
      const glowFrom = from.clone().add(glowOffset);
      const glowTo = to.clone().add(glowOffset);
      if (beamClearsWallOccupants(glowFrom, glowTo, 0.016, frames, plans))
        addBeam(out, glowFrom, glowTo, 0.016, 'gallery-ice', 0.016);
    }
    for (const [frame, z] of [
      [north, -1.91],
      [south, 1.91],
    ] as const) {
      const plan = planFor(plans, frame.wall);
      const patch = { a0: x - 0.06, a1: x + 0.06, y0: 0.16, y1: 3.52 };
      if (
        !plan.clear(patch, 0.05, 0) ||
        occupantOverlap(plan, patch, 0.05) ||
        portalOverlap(portals.get(frame.wall) ?? [], patch)
      )
        continue;
      const from = new THREE.Vector3(x, 0.18, z);
      const to = new THREE.Vector3(x, 3.5, z);
      addBeam(out, from, to, 0.095, 'aluminium');
      const inner = z > 0 ? -0.09 : 0.09;
      addBeam(out, shiftZ(from, inner), shiftZ(to, inner), 0.016, 'gallery-ice', 0.016);
    }
  }
}

function shiftZ(v: THREE.Vector3, dz: number): THREE.Vector3 {
  return v.clone().add(new THREE.Vector3(0, 0, dz));
}

/** Keep proud rib sections clear of every fixture on a nearby wall, including high signs. */
function beamClearsWallOccupants(
  from: THREE.Vector3,
  to: THREE.Vector3,
  width: number,
  frames: WallFrame[],
  plans: Map<string, WallPlan>,
): boolean {
  for (const frame of frames) {
    const nearDistance = frame.alongX
      ? Math.min(Math.abs(from.z - frame.at), Math.abs(to.z - frame.at))
      : Math.min(Math.abs(from.x - frame.at), Math.abs(to.x - frame.at));
    if (nearDistance > 0.35) continue;
    const a0 = (frame.alongX ? Math.min(from.x, to.x) : Math.min(from.z, to.z)) - width / 2;
    const a1 = (frame.alongX ? Math.max(from.x, to.x) : Math.max(from.z, to.z)) + width / 2;
    const patch = {
      a0,
      a1,
      y0: Math.min(from.y, to.y) - width / 2 - frame.floor,
      y1: Math.max(from.y, to.y) + width / 2 - frame.floor,
    };
    if (occupantOverlap(planFor(plans, frame.wall), patch, 0.05)) return false;
  }
  return true;
}

function occupantOverlap(plan: WallPlan, patch: Patch, margin: number): boolean {
  return plan.occupants.some(
    (occupant) =>
      occupant.out > 0.014 &&
      occupant.a0 - margin < patch.a1 &&
      patch.a0 < occupant.a1 + margin &&
      occupant.y0 - margin < patch.y1 &&
      patch.y0 < occupant.y1 + margin,
  );
}

function addBeam(
  out: Pieces,
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  finish: 'aluminium' | 'gallery-ice',
  depth = 0.14,
): void {
  const axis = new THREE.Vector3().subVectors(b, a);
  const geometry = new THREE.BoxGeometry(width, axis.length(), depth);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()),
  );
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  out.add(finish, geometry);
}

function addFloor(room: RoomDefinition, out: Pieces): void {
  const { min, max } = room.bounds;
  const xInset = 0.12;
  const zInset = 0.12;
  const skip = (x: number) => (x > -3.1 && x < 0.25) || (x > 18.9 && x < 22.1);
  for (let x = min[0] + 0.55; x < max[0] - 0.4; x += 1.2) {
    if (!skip(x) && x - 0.325 >= min[0] + xInset && x + 0.325 <= max[0] - xInset) {
      out.add(
        'gallery-ice',
        new THREE.BoxGeometry(0.65, 0.003, 0.04).translate(x, min[1] + 0.0015, 0),
      );
    }
  }
  // Transverse dark inlays make the vinyl read as large, serviceable floor panels.
  for (let x = min[0] + 1.2; x < max[0] - xInset; x += 1.2) {
    if (skip(x)) continue;
    const zLength = max[2] - min[2] - 2 * zInset;
    out.add(
      'paint',
      painted(
        new THREE.BoxGeometry(0.012, 0.002, zLength).translate(
          x,
          min[1] + 0.001,
          (min[2] + max[2]) / 2,
        ),
        FLOOR_JOINT,
      ),
    );
  }
}

function addCeiling(room: RoomDefinition, out: Pieces): void {
  const { min, max } = room.bounds;
  const blocks = [
    ...[1.5, 8, 14.5, 21, 27.5, 34].map((x) => [x - 1.55, x + 1.55] as const),
    ...[4.75, 17.75, 30.75].map((x) => [x - 0.45, x + 0.45] as const),
  ].sort((a, b) => a[0] - b[0]);
  let from = min[0];
  for (const [a, b] of blocks) {
    if (a > from) addSlot(out, from, Math.min(a, max[0]), min[1], 0.25);
    from = Math.max(from, b);
  }
  if (from < max[0]) addSlot(out, from, max[0], min[1], 0.25);
}

function addSlot(out: Pieces, x0: number, x1: number, floor: number, width: number): void {
  if (x1 - x0 > 0.08) {
    out.add(
      'gallery-ice',
      new THREE.BoxGeometry(x1 - x0, 0.018, width).translate((x0 + x1) / 2, floor + 3.985, 0),
    );
  }
}

function addDoorAccents(
  room: RoomDefinition,
  frames: ReturnType<typeof wallFrames>,
  out: Pieces,
): void {
  for (const opening of room.openings) {
    const frame = frameFor(frames, opening.wall);
    if (opening.wall === 'west') continue;
    const finish = `gallery-${accentOf(opening)}` as const;
    const half = opening.width / 2;
    const yTop = Math.min(opening.height, 2.62);
    const x0 = opening.center - half - 0.055;
    const x1 = opening.center + half + 0.055;
    for (const [a0, a1] of [
      [x0, x0 + 0.025],
      [x1 - 0.025, x1],
    ] as const) {
      out.add(finish, wallBox(frame, a0, a1, 0.02, yTop, 0, PANEL_DEPTH));
    }
    out.add(finish, wallBox(frame, x0, x1, yTop - 0.025, yTop, 0, PANEL_DEPTH));
  }
}

function addInfoPanels(
  frames: ReturnType<typeof wallFrames>,
  plans: Map<string, WallPlan>,
  out: Pieces,
): void {
  const candidates = [
    { wall: 'north', x: 5.6, formula: 0, color: 'gallery-amber' },
    { wall: 'south', x: 18.2, formula: 1, color: 'gallery-electric' },
    { wall: 'north', x: 25.0, formula: 2, color: 'gallery-electric' },
    { wall: 'south', x: 35.0, formula: 3, color: 'gallery-amber' },
  ] as const;
  for (const panel of candidates) {
    const frame = frameFor(frames, panel.wall);
    const plan = planFor(plans, frame.wall);
    const bounds = { a0: panel.x - 0.46, a1: panel.x + 0.46, y0: 2.0, y1: 2.62 };
    if (!plan.clear(bounds, 0.08, 0)) continue;
    out.add(
      'aluminium',
      wallBox(frame, bounds.a0 - 0.025, bounds.a1 + 0.025, 1.975, 2.645, 0.012, 0.045),
    );
    out.add(
      'gallery-display',
      wallBox(frame, bounds.a0, bounds.a1, bounds.y0, bounds.y1, 0.02, 0.052),
    );
    const matrix = panelMatrix(frame, panel.x, 2.31, 0.058);
    const accent = panel.color;
    const points = panelLines(panel.formula, accent === 'gallery-amber' ? WARM : ELECTRIC);
    for (const [a, b, color] of points) {
      const pa = new THREE.Vector3(a.x, a.y, 0).applyMatrix4(matrix);
      const pb = new THREE.Vector3(b.x, b.y, 0).applyMatrix4(matrix);
      out.add(color, rod(0.008, pa, pb, 5));
    }
  }
}

function panelMatrix(frame: WallFrame, x: number, y: number, d: number): THREE.Matrix4 {
  const normal = frame.alongX
    ? new THREE.Vector3(0, 0, frame.inward)
    : new THREE.Vector3(frame.inward, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, normal);
  return new THREE.Matrix4().makeBasis(right, up, normal).setPosition(wallPoint(frame, x, y, d));
}

/** Simple line-art formula strokes and physics traces, built from short emissive rods. */
function panelLines(
  variant: number,
  accent: THREE.Color,
): [THREE.Vector3, THREE.Vector3, 'gallery-ice' | 'gallery-amber' | 'gallery-electric'][] {
  const lineSet: [number, number, number, number][] =
    variant === 0
      ? [
          [-0.38, 0.05, -0.33, -0.1],
          [-0.33, -0.1, -0.28, 0.05], // v
          [-0.2, 0.02, -0.11, 0.02],
          [-0.2, -0.05, -0.11, -0.05], // =
          [0.06, 0.04, 0, 0.05],
          [0, 0.05, -0.03, 0.01],
          [-0.03, 0.01, 0.05, -0.04],
          [0.05, -0.04, 0.02, -0.1],
          [0.02, -0.1, -0.04, -0.085], // s
          [0.14, -0.12, 0.24, 0.12], // /
          [0.34, 0.1, 0.34, -0.08],
          [0.34, -0.08, 0.37, -0.1],
          [0.3, 0.045, 0.38, 0.045], // t
        ]
      : variant === 1
        ? [
            [-0.39, -0.1, -0.39, 0.1],
            [-0.39, 0.1, -0.25, 0.1],
            [-0.39, 0.02, -0.29, 0.02], // F
            [-0.18, 0.02, -0.1, 0.02],
            [-0.18, -0.05, -0.1, -0.05], // =
            [-0.04, -0.1, -0.04, 0.05],
            [-0.04, 0.03, 0, 0.05],
            [0, 0.05, 0.025, 0.02],
            [0.025, 0.02, 0.025, -0.1],
            [0.025, 0.02, 0.06, 0.05],
            [0.06, 0.05, 0.09, 0.02],
            [0.09, 0.02, 0.09, -0.1], // m
            [0.17, -0.025, 0.17, -0.02], // ·
            [0.25, 0.045, 0.32, 0.05],
            [0.32, 0.05, 0.35, 0.02],
            [0.35, 0.02, 0.35, -0.1],
            [0.35, -0.025, 0.28, -0.025],
            [0.28, -0.025, 0.25, -0.06],
            [0.25, -0.06, 0.28, -0.1],
            [0.28, -0.1, 0.35, -0.08], // a
          ]
        : variant === 2
          ? [
              [-0.39, 0.1, -0.39, -0.06],
              [-0.39, -0.06, -0.33, -0.1],
              [-0.33, -0.1, -0.27, -0.06],
              [-0.27, -0.06, -0.27, 0.1], // U
              [-0.19, 0.07, -0.1, 0.07],
              [-0.19, -0.03, -0.1, -0.03], // =
              [0, 0.1, 0, -0.1], // I
              [0.1, 0.01, 0.1, 0.015], // ·
              [0.2, -0.1, 0.2, 0.1],
              [0.2, 0.1, 0.32, 0.1],
              [0.32, 0.1, 0.35, 0.04],
              [0.35, 0.04, 0.2, 0.01],
              [0.2, 0.01, 0.35, -0.1], // R
            ]
          : [];
  const color =
    variant === 3
      ? 'gallery-ice'
      : accent.getHexString() === WARM.getHexString()
        ? 'gallery-amber'
        : 'gallery-electric';
  const strokes = lineSet.map(
    ([x0, y0, x1, y1]) =>
      [new THREE.Vector3(x0, y0, 0), new THREE.Vector3(x1, y1, 0), color] as [
        THREE.Vector3,
        THREE.Vector3,
        typeof color,
      ],
  );
  if (variant === 3) {
    const parabola = Array.from({ length: 20 }, (_, i) => {
      const x = -0.34 + (0.68 * i) / 19;
      return new THREE.Vector3(x, 0.2 - 1.15 * x * x, 0);
    });
    for (let i = 0; i + 1 < parabola.length; i++) {
      const a = parabola[i];
      const b = parabola[i + 1];
      if (a && b) strokes.push([a, b, 'gallery-ice']);
    }
    const sine = Array.from({ length: 25 }, (_, i) => {
      const x = -0.34 + (0.68 * i) / 24;
      return new THREE.Vector3(x, -0.17 + 0.055 * Math.sin((x + 0.34) * 8 * Math.PI), 0);
    });
    for (let i = 0; i + 1 < sine.length; i++) {
      const a = sine[i];
      const b = sine[i + 1];
      if (a && b) strokes.push([a, b, 'gallery-ice']);
    }
  }
  return strokes;
}

function frameFor(frames: WallFrame[], wall: WallFrame['wall']): WallFrame {
  const frame = frames.find((candidate) => candidate.wall === wall);
  if (!frame) throw new Error(`Missing gallery wall frame: ${wall}`);
  return frame;
}

function planFor(plans: Map<string, WallPlan>, wall: string): WallPlan {
  const plan = plans.get(wall);
  if (!plan) throw new Error(`Missing gallery wall plan: ${wall}`);
  return plan;
}

/** Coming-soon fronts are wall openings too: use their placed size and wall, not a list of centres. */
function portalPatches(room: RoomDefinition, frame: WallFrame, sizeOf: SizeOf): Patch[] {
  return room.placements.flatMap((placement) => {
    if (placement.item !== 'coming-soon-portal') return [];
    const bounds = footprint(placement, sizeOf);
    if (!bounds) return [];
    const [x0, y0, z0, x1, y1, z1] = bounds;
    const [near0, near1] = frame.alongX ? [z0, z1] : [x0, x1];
    const [a0, a1] = frame.alongX ? [x0, x1] : [z0, z1];
    const near = frame.inward > 0 ? near0 - frame.at : frame.at - near1;
    const out = frame.inward > 0 ? near1 - frame.at : frame.at - near0;
    if (near > 0.16 || out < 0) return [];
    return [
      {
        a0: a0 - PORTAL_MARGIN,
        a1: a1 + PORTAL_MARGIN,
        y0: y0 - frame.floor,
        y1: y1 - frame.floor,
      },
    ];
  });
}

/** The stretches of a flat band: the doorways cut out by WallPlan, then the portals. */
function wallRuns(plan: WallPlan, portals: Patch[], y0: number, y1: number): [number, number][] {
  let runs = plan.runs(y0, y1, true, 0);
  for (const portal of portals) {
    if (portal.y0 >= y1 || y0 >= portal.y1) continue;
    const next: [number, number][] = [];
    for (const [a0, a1] of runs) {
      if (portal.a0 >= a1 || a0 >= portal.a1) {
        next.push([a0, a1]);
        continue;
      }
      if (portal.a0 > a0) next.push([a0, Math.min(portal.a0, a1)]);
      if (portal.a1 < a1) next.push([Math.max(portal.a1, a0), a1]);
    }
    runs = next.filter(([a0, a1]) => a1 - a0 > 0.05);
  }
  return runs;
}

function portalOverlap(portals: Patch[], patch: Patch): boolean {
  return portals.some(
    (portal) =>
      portal.a0 < patch.a1 && patch.a0 < portal.a1 && portal.y0 < patch.y1 && patch.y0 < portal.y1,
  );
}
