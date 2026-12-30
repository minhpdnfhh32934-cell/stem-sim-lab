import * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import type { Finish } from '../palette';
import { rod, sphere } from '../props/parts';
import { zoneOf } from '../zones';
import {
  type DressPart,
  facingWall,
  footprint,
  moduleEdges,
  onWall,
  type Patch,
  Pieces,
  type SizeOf,
  type WallFrame,
  wallBox,
  wallFrames,
  WallPlan,
  wallPoint,
} from './frame';
import { lampsOf } from './lamplight';
import { disc, drawnOn, mixed, PLUS, type Point, ribbon } from './zones/flat';

// The optics darkroom (Phú 2026-12-11: the dark booth made striking, as a modern school's optics
// room is). Matte navy acoustic panels on charcoal walls, a strip of white light's six colours
// round the room under bare upper walls etched with ray diagrams (a lens, a mirror, refraction, two
// slits, a wave) in faint cyan; a blackout curtain stacked beside each doorway; on the wall facing
// the doorway a prism mural (a white beam split into its spectrum), a lit case of lenses and
// mirrors, a lamp-lens-screen rail making a real image, and above them a green laser zigzagging
// between mirrors on the side walls. On the floor a blue glow under each bench and a cyan line at
// each work front. No light of its own: what glows lights nothing (the room stays dark).

/** Panel rows above the floor (m): fabric panels in modules, the wall's charcoal in the seams. */
const LOWER = [0.16, 1.02] as const;
const MAIN = [1.06, 2.56] as const;
/** The spectrum cornice: six colours along each wall, over doorways (2.6 m) too. */
const CORNICE = [2.62, 2.66] as const;
/** Flat cladding stands off its wall no more than this (m): it lies behind what stands there. */
const PANEL_D = 0.014;
const STRIP_D = 0.012;
const SEAM = 0.03;
/** The acoustic panels' colour (the finish `acoustic`), into which a booth's lines fade. */
const WALL = '#2b3b52';
/** The upper wall's diagrams: their centre height (m) and half size. */
const DIAGRAM_Y = 3.9;
const DIAGRAM = [0.95, 0.62] as const;
/** The laser's zone along the side walls, from the mural's wall (m). */
const LASER_REACH = 2.1;

export const SPECTRUM: readonly Finish[] = [
  'spectrum-red',
  'spectrum-orange',
  'spectrum-yellow',
  'spectrum-green',
  'spectrum-blue',
  'spectrum-violet',
];

export function opticsDarkroom(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const frames = wallFrames(room);
  // The mural's wall faces the doorway: the wall opposite the first opening's (else the east).
  const mural = muralFrame(room, frames);
  let motif = 0;
  for (const frame of frames) {
    const plan = new WallPlan(room, frame, sizeOf);
    cladding(out, plan, frame, !isBooth(room));
    curtains(out, room, plan, frame);
    if (frame === mural) continue;
    // The diagrams along the upper wall, out of the laser's zone near the mural's wall (none in a
    // room too low for them over the cornice: Phase N11's 3 m booth).
    if (DIAGRAM_Y + DIAGRAM[1] > room.bounds.max[1] - room.bounds.min[1]) continue;
    const [s0, s1] = frame.span;
    const [k0, k1] = mural ? sideKeep(frame, mural) : [s0, s1];
    const room0 = Math.max(s0, k0) + 0.3;
    const room1 = Math.min(s1, k1) - 0.3;
    const count = Math.floor((room1 - room0) / (2 * DIAGRAM[0] + 0.9));
    for (let i = 0; i < count; i++) {
      const a = room0 + ((i + 0.5) * (room1 - room0)) / count;
      const patch = {
        a0: a - DIAGRAM[0],
        a1: a + DIAGRAM[0],
        y0: DIAGRAM_Y - DIAGRAM[1],
        y1: DIAGRAM_Y + DIAGRAM[1],
      };
      if (!plan.clear(patch, 0.2, 0.2)) continue;
      const draw = DIAGRAMS[motif++ % DIAGRAMS.length];
      draw?.(out, onWall(frame, a, DIAGRAM_Y, STRIP_D));
    }
  }
  if (mural && isBooth(room)) boothLines(out, room, mural);
  else if (mural) {
    const plan = new WallPlan(room, mural, sizeOf);
    muralWallPieces(out, plan, mural);
    laser(out, room, mural);
  }
  louvres(out, room, sizeOf);
  floorMarks(out, room, sizeOf);
  return out.parts();
}

/**
 * A booth's own lines, faint on the wall facing its door: rings round one point, all as far apart
 * (waves on water), or the rays of a point charge's field, at equal angles. They fade outwards.
 */
function boothLines(out: Pieces, room: RoomDefinition, frame: WallFrame): void {
  const [s0, s1] = frame.span;
  const h = room.bounds.max[1] - room.bounds.min[1];
  // Its middle, behind the bench: from the viewer's left, and up.
  const [cx, cy, reach] = [(s1 - s0) / 2, 1.5, 2.6];
  const colors = zoneOf(room);
  if (!colors) return;
  const fade = mixed(colors.line, WALL);
  const ink = (_: number, x: number, y: number) =>
    fade(0.35 + 0.65 * Math.min(1, Math.hypot(x - cx, y - cy) / reach));
  const place = drawnOn(frame, frame.span, 0, PANEL_D + 0.0008);
  const inside = ([x, y]: Point) => x > 0.03 && x < s1 - s0 - 0.03 && y > 0.12 && y < h - 0.06;
  const draw = (points: Point[]) => {
    // Cut at the wall's edges: each stretch inside is a line of its own.
    let run: Point[] = [];
    for (const p of [...points, null]) {
      if (p && inside(p)) run.push(p);
      else {
        if (run.length > 1) out.add('paint', place(ribbon(run, 0.012, ink)));
        run = [];
      }
    }
  };
  const at = (r: number, t: number): Point => [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  if (room.zone === 'waves') {
    for (let r = 0.2; r < reach; r += 0.2) {
      draw(Array.from({ length: 121 }, (_, i) => at(r, (2 * Math.PI * i) / 120)));
    }
  } else {
    for (let k = 0; k < 24; k++) {
      const t = (2 * Math.PI * (k + 0.5)) / 24;
      draw(Array.from({ length: 41 }, (_, i) => at(0.2 + ((reach - 0.2) * i) / 40, t)));
    }
    // The charge they leave: a positive one, as in the electricity room's drawing.
    out.add('paint', place(disc(cx, cy, 0.12, PLUS, 32)));
    const front = drawnOn(frame, frame.span, 0, PANEL_D + 0.0016);
    const [a, b] = [0.065, 0.026];
    out.add('paint', front(ribbon([at(a, 0), at(a, Math.PI)], b, '#ffffff')));
    out.add('paint', front(ribbon([at(a, Math.PI / 2), at(a, -Math.PI / 2)], b, '#ffffff')));
  }
}

/** The side walls' stretch (along them) out of the laser's zone by the mural's wall. */
function sideKeep(frame: WallFrame, mural: WallFrame): [number, number] {
  if (frame.alongX === mural.alongX) return [frame.span[0], frame.span[1]];
  return mural.inward > 0
    ? [mural.at + LASER_REACH, frame.span[1]]
    : [frame.span[0], mural.at - LASER_REACH];
}

/** Acoustic panels in two rows of modules, and the spectrum cornice over them. */
function cladding(out: Pieces, plan: WallPlan, frame: WallFrame, spectrum: boolean): void {
  const edges = moduleEdges(frame.span);
  for (const [y0, y1] of [LOWER, MAIN]) {
    for (let k = 0; k + 1 < edges.length; k++) {
      const m0 = (edges[k] ?? 0) + SEAM / 2;
      const m1 = (edges[k + 1] ?? 0) - SEAM / 2;
      for (const [p0, p1] of plan.runs(y0, y1, true, 0)) {
        const a0 = Math.max(m0, p0);
        const a1 = Math.min(m1, p1);
        if (a1 - a0 > 0.1) out.add('acoustic', wallBox(frame, a0, a1, y0, y1, 0, PANEL_D));
      }
    }
  }
  if (!spectrum) return;
  // Six colours, red to violet, each a sixth of the wall.
  const [s0, s1] = frame.span;
  const sixth = (s1 - s0) / SPECTRUM.length;
  for (const [p0, p1] of plan.runs(CORNICE[0], CORNICE[1], true, 0)) {
    SPECTRUM.forEach((finish, i) => {
      const a0 = Math.max(p0, s0 + i * sixth);
      const a1 = Math.min(p1, s0 + (i + 1) * sixth);
      if (a1 - a0 > 0.02)
        out.add(finish, wallBox(frame, a0, a1, CORNICE[0], CORNICE[1], 0, STRIP_D));
    });
  }
}

/**
 * A blackout curtain at each doorway: its rail just over the opening and the curtain drawn back,
 * stacked in pleats on the side with room for it (past the fire-alarm call point if on the far side).
 */
function curtains(out: Pieces, room: RoomDefinition, plan: WallPlan, frame: WallFrame): void {
  const stack = 0.3;
  for (const o of room.openings.filter((p) => p.wall === frame.wall)) {
    const [o0, o1] = [o.center - o.width / 2, o.center + o.width / 2];
    const low = o0 - frame.span[0] >= stack + 0.03;
    const [c0, c1] = low ? [o0 - stack - 0.01, o0 - 0.01] : [o1 + 0.5, o1 + 0.5 + stack];
    if (c1 > frame.span[1] - 0.02) continue;
    const patch: Patch = { a0: c0, a1: c1, y0: 0, y1: o.height };
    if (plan.occupants.some((p) => p.a0 < patch.a1 && patch.a0 < p.a1 && p.y0 < patch.y1)) continue;
    const top = o.height + 0.02;
    const [r0, r1] = [Math.min(c0, o0) - 0.05, Math.max(c1, o1) + 0.05];
    const [a0, a1] = [Math.max(frame.span[0] + 0.02, r0), Math.min(frame.span[1] - 0.02, r1)];
    out.add('steel', rod(0.012, wallPoint(frame, a0, top, 0.09), wallPoint(frame, a1, top, 0.09)));
    for (const a of [a0 + 0.03, a1 - 0.03]) {
      out.add('steel', wallBox(frame, a - 0.012, a + 0.012, top - 0.02, top + 0.02, 0, 0.09));
    }
    const pleats = 5;
    for (let i = 0; i < pleats; i++) {
      const a = c0 + ((i + 0.5) * (c1 - c0)) / pleats;
      const d = i % 2 === 0 ? 0.075 : 0.105;
      out.add(
        'velvet',
        rod(0.04, wallPoint(frame, a, 0.02, d), wallPoint(frame, a, top - 0.015, d), 10),
      );
    }
  }
}

/** A line of the diagrams (radius 8 mm), standing just off the wall. */
const tube = (points: THREE.Vector3[], closed = false, r = 0.008) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points, closed),
    Math.max(12, points.length * 2),
    r,
    4,
    closed,
  ).translate(0, 0, r);

/** A straight bar (width w, 6 mm deep) from (x0, y0) to (x1, y1) in a piece's plane. */
function bar(x0: number, y0: number, x1: number, y1: number, w = 0.016, z = 0.003) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  return new THREE.BoxGeometry(length, w, 0.006)
    .rotateZ(Math.atan2(y1 - y0, x1 - x0))
    .translate((x0 + x1) / 2, (y0 + y1) / 2, z + 0.003);
}

/** A dashed bar: dashes of `dash` m with gaps as long. */
function dashed(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dash = 0.06,
): THREE.BufferGeometry[] {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.floor(length / (2 * dash)));
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = (2 * i * dash) / length;
    const t1 = Math.min(1, ((2 * i + 1) * dash) / length);
    out.push(
      bar(
        x0 + (x1 - x0) * t0,
        y0 + (y1 - y0) * t0,
        x0 + (x1 - x0) * t1,
        y0 + (y1 - y0) * t1,
        0.012,
      ),
    );
  }
  return out;
}

/** An arrow from (x0, y0) to (x1, y1), its head at the end. */
function arrow(x0: number, y0: number, x1: number, y1: number, w = 0.02): THREE.BufferGeometry[] {
  const t = Math.atan2(y1 - y0, x1 - x0);
  const head = 0.08;
  return [
    bar(x0, y0, x1, y1, w),
    bar(x1, y1, x1 - head * Math.cos(t - 0.45), y1 - head * Math.sin(t - 0.45), w),
    bar(x1, y1, x1 - head * Math.cos(t + 0.45), y1 - head * Math.sin(t + 0.45), w),
  ];
}

/** Points of an arc of radius r about (cx, cy), from angle t0 to t1. */
const arc = (cx: number, cy: number, r: number, t0: number, t1: number, n = 16) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / n;
    return new THREE.Vector3(cx + r * Math.cos(t), cy + r * Math.sin(t), 0);
  });

/**
 * The two slits as drawn (m on the wall, from the drawing's middle): where the slits and the screen
 * stand, half the slits' distance, half the screen's height, and the wavelength their fronts are apart.
 */
export const SLITS = { x: -0.55, half: 0.25, screen: 0.8, edge: 0.58, lambda: 0.09 } as const;
/** The bright bands on that screen: every order that falls on it. */
export const ORDERS = [-2, -1, 0, 1, 2] as const;
/**
 * Where the band of order m is on the screen: where the ways from the two slits differ by just mλ, on
 * a branch of the hyperbola round them (the screen stands too near for mλD/d).
 */
export function brightBand(m: number): number {
  const { x, half, screen, lambda } = SLITS;
  const a = (m * lambda) / 2;
  return a * Math.sqrt(1 + (screen - x) ** 2 / (half ** 2 - a ** 2));
}

type Diagram = (out: Pieces, place: THREE.Matrix4) => void;

/** Adds pieces in a finish, placed on the wall. */
const put = (out: Pieces, finish: Finish, place: THREE.Matrix4, pieces: THREE.BufferGeometry[]) =>
  out.add(finish, ...pieces.map((g) => g.applyMatrix4(place)));

/**
 * The upper walls' diagrams (about 1.9 × 1.2 m, centred): the lines in faint cyan, the light's
 * rays and the objects in warm amber. Each is the physics drawn right (a thin lens at 2f, the law
 * of reflection, refraction towards the normal, two slits' wavefronts, a wave's wavelength).
 */
const DIAGRAMS: Diagram[] = [
  // A converging lens, f = 0.35, the object at 2f: a real image at 2f, inverted, the same size.
  (out, place) => {
    const f = 0.35;
    const lens = arc(0, 0, 1, 0, 2 * Math.PI, 32).map(
      (p) => new THREE.Vector3(0.06 * p.x, 0.48 * p.y, 0),
    );
    put(out, 'emblem-cyan', place, [
      bar(-0.92, 0, 0.92, 0, 0.012),
      tube(lens, true),
      sphere(0.02, -f, 0, 0.01, 8),
      sphere(0.02, f, 0, 0.01, 8),
      sphere(0.02, -2 * f, 0, 0.01, 8),
      sphere(0.02, 2 * f, 0, 0.01, 8),
    ]);
    const [h, x] = [0.26, 2 * f];
    put(out, 'emblem-warm', place, [
      ...arrow(-x, 0, -x, h, 0.024),
      ...arrow(x, 0, x, -h, 0.024),
      bar(-x, h, 0, h),
      bar(0, h, x + 0.15, -h - (0.15 * h) / f),
      bar(-x, h, x + 0.15, -h - 0.15 * (h / x)),
      bar(-x, h, 0, -h),
      bar(0, -h, x + 0.15, -h),
    ]);
  },
  // Reflection: i = i′ about the normal.
  (out, place) => {
    const y = -0.38;
    const hatch = Array.from({ length: 12 }, (_, i) => {
      const x = -0.7 + i * 0.13;
      return bar(x, y, x - 0.07, y - 0.09, 0.01);
    });
    put(out, 'emblem-cyan', place, [
      bar(-0.75, y, 0.75, y, 0.022),
      ...hatch,
      ...dashed(0, y, 0, 0.5),
      tube(arc(0, y, 0.22, Math.PI / 2, Math.PI / 2 + 0.64, 10)),
      tube(arc(0, y, 0.26, Math.PI / 2 - 0.64, Math.PI / 2, 10)),
    ]);
    const d = 0.95;
    put(out, 'emblem-warm', place, [
      ...arrow(-d * Math.sin(0.64), y + d * Math.cos(0.64), -0.02, y + 0.03),
      ...arrow(0, y, d * Math.sin(0.64), y + d * Math.cos(0.64)),
    ]);
  },
  // Refraction into a denser medium: bent towards the normal (sin 40° = 1.5 sin 25.4°).
  (out, place) => {
    const shade = Array.from({ length: 9 }, (_, i) =>
      bar(-0.8, -0.1 - i * 0.055, 0.8, -0.1 - i * 0.055, 0.006),
    );
    put(out, 'emblem-cyan', place, [
      bar(-0.85, 0, 0.85, 0, 0.022),
      ...shade,
      ...dashed(0, -0.58, 0, 0.58),
      tube(arc(0, 0, 0.22, Math.PI / 2, Math.PI / 2 + 0.7, 10)),
      tube(arc(0, 0, 0.22, -Math.PI / 2, -Math.PI / 2 + 0.44, 10)),
    ]);
    const [i, r] = [0.7, Math.asin(Math.sin(0.7) / 1.5)];
    put(out, 'emblem-warm', place, [
      ...arrow(-0.75 * Math.sin(i), 0.75 * Math.cos(i), -0.02, 0.02),
      ...arrow(0, 0, 0.62 * Math.sin(r), -0.62 * Math.cos(r)),
    ]);
  },
  // Two slits: their circular wavefronts overlapping, bright fringes on the screen.
  (out, place) => {
    const { x: bx, half: s, screen, edge, lambda } = SLITS;
    const fronts: THREE.BufferGeometry[] = [];
    for (const side of [1, -1]) {
      for (let n = 1; n <= 8; n++) {
        const r = n * lambda;
        const outer = Math.asin(Math.min(0.84, (0.6 - s) / r)); // not past the drawing's edge
        fronts.push(tube(arc(bx, side * s, r, -side, side * outer, 14), false, 0.005));
      }
    }
    put(out, 'emblem-cyan', place, [
      bar(bx, 0.6, bx, s + 0.04, 0.03),
      bar(bx, s - 0.04, bx, -s + 0.04, 0.03),
      bar(bx, -s - 0.04, bx, -0.6, 0.03),
      bar(screen, edge, screen, -edge, 0.02),
      ...fronts,
      ...arrow(-0.95, 0, -0.65, 0),
    ]);
    const fringes = ORDERS.map((m) => {
      const [y, h] = [brightBand(m), 0.06 - 0.01 * Math.abs(m)];
      return bar(screen, y - h, screen, y + h, 0.045, 0.006);
    });
    put(out, 'emblem-warm', place, fringes);
  },
  // A wave and its wavelength λ.
  (out, place) => {
    const wave = Array.from({ length: 49 }, (_, i) => {
      const x = -0.9 + (1.8 * i) / 48;
      return new THREE.Vector3(x, 0.3 * Math.sin((2 * Math.PI * (x + 0.9)) / 0.72), 0);
    });
    put(out, 'emblem-cyan', place, [
      bar(-0.92, 0, 0.92, 0, 0.012),
      ...dashed(-0.72, 0.3, -0.72, 0.5),
      ...dashed(0, 0.3, 0, 0.5),
    ]);
    put(out, 'emblem-warm', place, [
      tube(wave),
      ...arrow(-0.36, 0.45, -0.7, 0.45, 0.016),
      ...arrow(-0.36, 0.45, -0.02, 0.45, 0.016),
    ]);
  },
];

/** A triangle (apex up, side `s`) extruded `depth` out of its plane, its back at z 0. */
function prism(s: number, depth: number): THREE.BufferGeometry {
  const h = (s * Math.sqrt(3)) / 2;
  const shape = new THREE.Shape([
    new THREE.Vector2(-s / 2, -h / 3),
    new THREE.Vector2(s / 2, -h / 3),
    new THREE.Vector2(0, (2 * h) / 3),
  ]);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

/** A flat four-cornered piece in a plane at z (its front facing +z). */
function quad(corners: readonly (readonly [number, number])[], z: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(shape).translate(0, 0, z);
}

/**
 * The wall facing the doorway: the prism mural in its middle (a white beam into a glass prism, its
 * spectrum fanning out, a spectrum bar under it), the lit case of lenses and mirrors to one side,
 * the image rail to the other.
 */
function muralWallPieces(out: Pieces, plan: WallPlan, frame: WallFrame): void {
  const [s0, s1] = frame.span;
  const c = (s0 + s1) / 2;
  const half = Math.min(2.2, (s1 - s0) / 2 - 2);
  const [y0, y1] = [0.95, 2.95];
  const yc = (y0 + y1) / 2;
  const patch = { a0: c - half, a1: c + half, y0, y1 };
  if (half > 1 && !plan.openings.some((o) => o.a0 < patch.a1 && patch.a0 < o.a1)) {
    // The ground: black velvet in an aluminium frame, flat on the panels.
    out.add('velvet', wallBox(frame, c - half, c + half, y0, y1, 0, PANEL_D + 0.002));
    for (const [a0, a1, b0, b1] of [
      [c - half - 0.03, c + half + 0.03, y0 - 0.03, y0],
      [c - half - 0.03, c + half + 0.03, y1, y1 + 0.03],
      [c - half - 0.03, c - half, y0, y1],
      [c + half, c + half + 0.03, y0, y1],
    ] as const) {
      out.add('aluminium', wallBox(frame, a0, a1, b0, b1, 0, 0.03));
    }
    const place = onWall(frame, c, yc, PANEL_D + 0.002);
    const scale = half / 2.2;
    const m = (x: number) => x * scale;
    // The prism (side 0.9 m) at the centre, a little up; the beam in at its left face, the fan out
    // of its right face, red bent least (on top), violet most.
    const s = 0.9 * scale;
    const h = (s * Math.sqrt(3)) / 2;
    const py = 0.22;
    out.add('acrylic', prism(s, 0.12).translate(0, py, 0.002).applyMatrix4(place));
    const inL: [number, number] = [-s / 4 - 0.01, py + h / 6];
    const inR: [number, number] = [s / 4 + 0.01, py + h / 6 - 0.02];
    // Its edges catch the light: lit lines round its front face.
    const corners = [
      [-s / 2, py - h / 3],
      [s / 2, py - h / 3],
      [0, py + (2 * h) / 3],
    ] as const;
    const edges = corners.map(([x0, y0], i) => {
      const [x1, y1] = corners[(i + 1) % 3] ?? corners[0];
      return bar(x0, y0, x1, y1, 0.01, 0.12);
    });
    put(out, 'glow-cool', place, [
      bar(m(-2.15), py - 0.42, inL[0], inL[1], 0.04, 0.004),
      bar(inL[0], inL[1], inR[0], inR[1], 0.018, 0.06),
      ...edges,
    ]);
    const end = m(2.15);
    const top = py + 0.02;
    const step = 0.17;
    SPECTRUM.forEach((finish, i) => {
      const f0 = [inR[0] + 0.012 * i, inR[1] - 0.02 * i] as const;
      const f1 = [inR[0] + 0.012 * (i + 1), inR[1] - 0.02 * (i + 1)] as const;
      out.add(
        finish,
        quad([f0, [end, top - step * i], [end, top - step * (i + 1)], f1], 0.004).applyMatrix4(
          place,
        ),
      );
    });
    // The spectrum bar, 380–750 nm, with its ticks (the caption is the sign under it).
    const barY = -0.62;
    const w = m(0.5);
    SPECTRUM.forEach((finish, i) => {
      const x = -3 * w + i * w;
      out.add(
        finish,
        quad(
          [
            [x, barY],
            [x + w, barY],
            [x + w, barY + 0.07],
            [x, barY + 0.07],
          ],
          0.004,
        ).applyMatrix4(place),
      );
    });
    const ticks: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 6; i++)
      ticks.push(bar(-3 * w + i * w, barY - 0.05, -3 * w + i * w, barY, 0.008, 0.004));
    put(out, 'aluminium', place, ticks);
  }
  const room = (a0: number, a1: number) => a1 - a0 > 1.1;
  // The case of lenses and mirrors on the wall's high side, the rail on its low side.
  const caseA = [c + half + 0.35, Math.min(s1 - 0.3, c + half + 1.95)] as const;
  if (
    room(caseA[0], caseA[1]) &&
    plan.clear({ a0: caseA[0], a1: caseA[1], y0: 0.95, y1: 2 }, 0.1, 0.1)
  ) {
    showcase(out, frame, caseA[0], caseA[1]);
  }
  const railA = [Math.max(s0 + 0.3, c - half - 1.95), c - half - 0.35] as const;
  if (
    room(railA[0], railA[1]) &&
    plan.clear({ a0: railA[0], a1: railA[1], y0: 1.0, y1: 1.8 }, 0.1, 0.1)
  ) {
    imageRail(out, frame, railA[0], railA[1]);
  }
}

/** A shallow lit case on the wall (a0…a1, 1.0–1.9 m up, 0.14 m deep): lenses, mirrors, prisms. */
function showcase(out: Pieces, frame: WallFrame, a0: number, a1: number): void {
  const [y0, y1, d] = [1.0, 1.9, 0.14];
  const t = 0.025;
  out.add('velvet', wallBox(frame, a0, a1, y0, y1, 0, PANEL_D + 0.002));
  for (const [p0, p1, q0, q1] of [
    [a0, a1, y0, y0 + t],
    [a0, a1, y1 - t, y1],
    [a0, a0 + t, y0, y1],
    [a1 - t, a1, y0, y1],
  ] as const) {
    out.add('aluminium', wallBox(frame, p0, p1, q0, q1, 0, d));
  }
  const shelf = (y0 + y1) / 2;
  out.add(
    'aluminium',
    wallBox(frame, a0 + t, a1 - t, shelf - 0.006, shelf + 0.006, PANEL_D, d - 0.01),
  );
  out.add(
    'glow-cool',
    wallBox(frame, a0 + t + 0.02, a1 - t - 0.02, y1 - t - 0.012, y1 - t, 0.03, 0.1),
  );
  out.add('acrylic', wallBox(frame, a0 + t, a1 - t, y0 + t, y1 - t, d - 0.006, d - 0.002));
  // Lenses on stands on the lower shelf, round mirrors and a prism on the upper.
  const n = 4;
  const span = a1 - a0 - 2 * t;
  for (let i = 0; i < n; i++) {
    const a = a0 + t + ((i + 0.5) * span) / n;
    const r = 0.06 + 0.012 * i;
    const centre = y0 + t + 0.05 + r;
    const lens = new THREE.SphereGeometry(r, 20, 10).scale(1, 1, 0.22);
    out.add('acrylic', lens.applyMatrix4(onWall(frame, a, centre, 0.07)));
    out.add(
      'steel',
      rod(0.006, wallPoint(frame, a, y0 + t, 0.07), wallPoint(frame, a, centre - r, 0.07), 6),
    );
  }
  for (let i = 0; i < 3; i++) {
    const a = a0 + t + ((i + 0.5) * span) / 3;
    const place = onWall(frame, a, shelf + 0.006, 0.07);
    if (i === 1) {
      out.add('acrylic', prism(0.16, 0.06).translate(0, 0.046, -0.03).applyMatrix4(place));
      continue;
    }
    const mirror = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 24).rotateX(Math.PI / 2);
    out.add('mirror', mirror.translate(0, 0.13, 0).applyMatrix4(place));
    out.add(
      'steel',
      new THREE.BoxGeometry(0.05, 0.04, 0.05).translate(0, 0.02, 0).applyMatrix4(place),
    );
  }
}

/**
 * An optical rail on the wall making a real image: a lamp's lit object arrow, a converging lens,
 * a screen with the image upside down on it, three rays between them.
 */
function imageRail(out: Pieces, frame: WallFrame, a0: number, a1: number): void {
  const y = 1.3;
  const d = 0.1;
  const p = (a: number, up: number) => wallPoint(frame, a, y + up, d);
  out.add('steel', wallBox(frame, a0, a1, y - 0.02, y + 0.02, 0.07, 0.13));
  for (const a of [a0 + 0.1, a1 - 0.1]) {
    out.add('steel', wallBox(frame, a - 0.02, a + 0.02, y - 0.04, y + 0.02, 0, 0.07));
  }
  // Which end is which: along +a, lamp, lens, screen.
  const [lamp, lens, screen] = [a0 + 0.12, (a0 + a1) / 2, a1 - 0.12];
  const object = 0.09;
  for (const a of [lamp, lens, screen]) {
    out.add('steel', wallBox(frame, a - 0.03, a + 0.03, y + 0.02, y + 0.07, 0.065, 0.135));
    out.add('steel', rod(0.008, p(a, 0.07), p(a, 0.17), 6));
  }
  out.add('steel', wallBox(frame, lamp - 0.07, lamp + 0.01, y + 0.17, y + 0.35, 0.05, 0.15));
  out.add(
    'emblem-warm',
    wallBox(
      frame,
      lamp + 0.01,
      lamp + 0.012,
      y + 0.26 - object / 2,
      y + 0.26 + object / 2,
      0.095,
      0.105,
    ),
  );
  const lensDisc = new THREE.SphereGeometry(0.09, 20, 10).scale(1, 1, 0.22).rotateY(Math.PI / 2);
  out.add('acrylic', lensDisc.translate(0, 0.26, 0).applyMatrix4(onWall(frame, lens, y, d)));
  out.add('aluminium', wallBox(frame, screen - 0.006, screen, y + 0.15, y + 0.4, 0.04, 0.16));
  out.add(
    'emblem-warm',
    wallBox(
      frame,
      screen - 0.009,
      screen - 0.006,
      y + 0.26 - object / 2,
      y + 0.26 + object / 2,
      0.096,
      0.104,
    ),
  );
  // The rays from the object's top: parallel then through F, and through the lens's centre.
  const at = (a: number, up: number) => p(a, 0.26 + up);
  const [top, image] = [object / 2, -object / 2];
  out.add('emblem-warm', rod(0.0025, at(lamp + 0.012, top), at(lens, top), 4));
  out.add('emblem-warm', rod(0.0025, at(lens, top), at(screen - 0.009, image), 4));
  out.add('emblem-warm', rod(0.0025, at(lamp + 0.012, top), at(screen - 0.009, image), 4));
}

/** The mural's wall: the one facing the doorway. */
const muralFrame = (room: RoomDefinition, frames = wallFrames(room)): WallFrame | undefined =>
  frames.find((f) => f.wall === facingWall(room));

/** The field and ripple booths are dark for their screens and share only the darkroom's finish. */
const isBooth = ({ zone }: RoomDefinition): boolean => zone !== undefined && zone !== 'optics';

/**
 * The laser's path in world coordinates: from its head, the points where it turns, to its stop,
 * zigzagging up between the side walls near the mural's wall (the renderer runs a spark along it).
 * None in a booth: laser and spectrum are the optics room's.
 */
export function laserPath(room: RoomDefinition): THREE.Vector3[] {
  const mural = muralFrame(room);
  if (!mural || isBooth(room)) return [];
  const h = room.bounds.max[1] - room.bounds.min[1];
  // Along the mural's wall the side walls are at its span's ends; the beams cross between them.
  const [s0, s1] = mural.span;
  const bounces = 6;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= bounces; i++) {
    const a = i % 2 === 0 ? s0 + 0.03 : s1 - 0.03;
    const off = 0.45 + (1.3 * i) / bounces;
    // Between the room's sign (its top 4.15 m up) and the ceiling, so that no beam crosses the sign.
    const y = h - 0.75 + (0.45 * i) / bounces;
    points.push(wallPoint(mural, a, y, off));
  }
  return points;
}

/**
 * A green laser zigzagging up between small mirrors on the two side walls near the mural's wall,
 * from a laser head low on one of them, all above head height.
 */
function laser(out: Pieces, room: RoomDefinition, mural: WallFrame): void {
  const points = laserPath(room);
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a && b) out.add('laser-green', rod(0.01, a, b, 6));
  }
  // The head on the first wall, mirrors (on steel mounts) where the beam turns, a stop at the end.
  points.forEach((p, i) => {
    const towards = i % 2 === 0 ? 1 : -1; // into the room from that side wall, along the mural's a
    const mount = (along: number, hgt: number, depth: number, finish: Finish) => {
      const g = mural.alongX
        ? new THREE.BoxGeometry(along, hgt, depth)
        : new THREE.BoxGeometry(depth, hgt, along);
      const shift = towards * (along / 2 - 0.03);
      out.add(
        finish,
        g.translate(p.x + (mural.alongX ? shift : 0), p.y, p.z + (mural.alongX ? 0 : shift)),
      );
    };
    if (i === 0) mount(0.26, 0.07, 0.07, 'steel');
    else if (i === points.length - 1) mount(0.08, 0.08, 0.08, 'steel');
    else {
      mount(0.06, 0.14, 0.14, 'steel');
      mount(0.075, 0.11, 0.11, 'mirror');
    }
  });
}

/**
 * An egg-crate louvre under each lamp, a dim grey: from across the room the slats hide the
 * lamp's bright face (it was the brightest thing in the dark), nearer by more and more of it shows.
 */
function louvres(out: Pieces, room: RoomDefinition, sizeOf: SizeOf): void {
  const [cell, deep, thin] = [0.075, 0.034, 0.004];
  for (const { box } of lampsOf(room, sizeOf)) {
    const [x0, z0, x1, z1] = [box[0] + thin, box[2] + thin, box[3] - thin, box[5] - thin];
    const y = box[1] - 0.004 - deep / 2;
    const slats = (from: number, to: number) => {
      const n = Math.max(1, Math.round((to - from) / cell));
      // The first and last are its rim: closed all round, no slat ends in the open.
      return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
    };
    for (const x of slats(x0, x1)) {
      out.add('louvre', new THREE.BoxGeometry(thin, deep, z1 - z0).translate(x, y, (z0 + z1) / 2));
    }
    for (const z of slats(z0, z1)) {
      out.add('louvre', new THREE.BoxGeometry(x1 - x0, deep, thin).translate((x0 + x1) / 2, y, z));
    }
  }
}

/**
 * The floor: a blue glow strip along each free long side of a bench (what stands on the floor at a
 * worktop's height), and a cyan line where its user stands, 0.55 m in front of it; a lit line
 * under the bench's front lip.
 */
function floorMarks(out: Pieces, room: RoomDefinition, sizeOf: SizeOf): void {
  const { min, max } = room.bounds;
  const y = min[1];
  const mark = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    finish: Finish,
    top: number,
    base = 0,
  ) => {
    const [a0, a1] = [Math.max(min[0] + 0.02, x0), Math.min(max[0] - 0.02, x1)];
    const [b0, b1] = [Math.max(min[2] + 0.02, z0), Math.min(max[2] - 0.02, z1)];
    if (a1 - a0 < 0.01 || b1 - b0 < 0.01) return;
    out.add(
      finish,
      new THREE.BoxGeometry(a1 - a0, top, b1 - b0).translate(
        (a0 + a1) / 2,
        y + base + top / 2,
        (b0 + b1) / 2,
      ),
    );
  };
  const nearWall = (v: number, lo: number, hi: number) => v - lo < 0.06 || hi - v < 0.06;
  for (const p of room.placements) {
    const box = footprint(p, sizeOf);
    if (!box) continue;
    const [x0, y0, z0, x1, y1, z1] = box;
    const [w, d] = [x1 - x0, z1 - z0];
    if (
      Math.abs(y0 - y) > 0.01 ||
      y1 - y0 < 0.8 ||
      y1 - y0 > 1 ||
      Math.max(w, d) < 1 ||
      Math.min(w, d) < 0.5
    ) {
      continue;
    }
    const alongX = w >= d;
    const [g, t] = [0.02, 0.025];
    if (alongX) {
      if (!nearWall(z0, min[2], max[2]))
        mark(x0 + 0.05, x1 - 0.05, z0 - g - t, z0 - g, 'spectrum-blue', 0.003);
      if (!nearWall(z1, min[2], max[2]))
        mark(x0 + 0.05, x1 - 0.05, z1 + g, z1 + g + t, 'spectrum-blue', 0.003);
    } else {
      if (!nearWall(x0, min[0], max[0]))
        mark(x0 - g - t, x0 - g, z0 + 0.05, z1 - 0.05, 'spectrum-blue', 0.003);
      if (!nearWall(x1, min[0], max[0]))
        mark(x1 + g, x1 + g + t, z0 + 0.05, z1 - 0.05, 'spectrum-blue', 0.003);
    }
    // Its front: the item's +z turned by its yaw.
    const [fx, fz] = [Math.round(Math.sin(p.rotationY)), Math.round(Math.cos(p.rotationY))];
    const reach = 0.55;
    // And a lit line under its worktop's front lip (Phú 2026-12-11: its front read in the dark).
    const [lip, lipY] = [0.006, y1 - y0 - 0.038];
    if (fz !== 0 && alongX) {
      const z = fz > 0 ? z1 + reach : z0 - reach;
      mark(x0 + 0.15, x1 - 0.15, z - 0.015, z + 0.015, 'emblem-cyan', 0.004);
      const edge = fz > 0 ? z1 - 0.004 - lip : z0 + 0.004;
      mark(x0 + 0.04, x1 - 0.04, edge, edge + lip, 'glow-cool', lip, lipY);
    } else if (fx !== 0 && !alongX) {
      const x = fx > 0 ? x1 + reach : x0 - reach;
      mark(x - 0.015, x + 0.015, z0 + 0.15, z1 - 0.15, 'emblem-cyan', 0.004);
      const edge = fx > 0 ? x1 - 0.004 - lip : x0 + 0.004;
      mark(edge, edge + lip, z0 + 0.04, z1 - 0.04, 'glow-cool', lip, lipY);
    }
  }
}
