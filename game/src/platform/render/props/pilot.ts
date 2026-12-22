import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { arc, loft, slab } from '../assembly';
import type { Finish } from '../palette';
import { box, drum, part, type PropBuilder, type PropPart, rod, sphere } from './parts';

// Phase N8b: the pilot experiments' pieces as school lab kit (ohms-law, newtons-second-law,
// pendulum), each in its item's box — origin at the box's centre, floor at −h/2 — with the face a
// student reads or works at +z: a gate's LED and lead socket, the timer's display and sockets, the
// supply's display, knob and terminals, the sensors' transducer and pulley, the boss's thumbscrew.
// Exceptions (their working end is where their mounts need it): the glider's hook at its +x end;
// the bench pulley's clamp at −x and its wheel overhanging +x; the chuck's thumb nut at +x (its
// cheeks clamp the string across x, so the swing in the x–y plane bends it over their edges).
// The bench rigs draw a fitted gate, glider, pulley, hanger, rider and timer from the same pieces
// (`lightGatePieces`, `gliderPieces`, `pulleyPieces`, `hangerPieces`, `riderDisc`, `timerPieces`).

type G = THREE.BufferGeometry;
/** A model's pieces by finish, before they are merged one part per finish. */
export type Pieces = Partial<Record<Finish | 'body', G[]>>;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
/** Finishes that cast no shadow (see-through). */
const CLEAR: ReadonlySet<string> = new Set(['glass', 'acrylic']);

/** The pieces merged one part per finish (texture coordinates dropped). */
export function assemble(pieces: Pieces): PropPart[] {
  return Object.entries(pieces)
    .filter(([, list]) => list.length > 0)
    .map(([finish, list]) => part(finish as Finish | 'body', !CLEAR.has(finish), list));
}

/** Every piece moved by (x, y, z); the same object back. */
export function shift(pieces: Pieces, x: number, y: number, z: number): Pieces {
  for (const list of Object.values(pieces)) for (const g of list) g.translate(x, y, z);
  return pieces;
}

/** `more`'s pieces added to `into`'s, finish by finish; `into` back. */
function add(into: Pieces, more: Pieces): Pieces {
  for (const [finish, list] of Object.entries(more)) {
    const key = finish as keyof Pieces;
    (into[key] ??= []).push(...list);
  }
  return into;
}

/** A round solid along x from x0 (radius r0) to x1 (radius r1), on the x axis. */
export const alongX = (r0: number, r1: number, x0: number, x1: number, segments = 16) =>
  drum(r0, r1, x0, x1, segments).rotateZ(-Math.PI / 2);

/** A round solid along z from z0 (radius r0) to z1 (radius r1), on the z axis. */
export const alongZ = (r0: number, r1: number, z0: number, z1: number, segments = 16) =>
  drum(r0, r1, z0, z1, segments).rotateX(Math.PI / 2);

/**
 * A model designed at its item's `nominal` size, scaled uniformly to the size asked (so it stays
 * in any box: by the smallest ratio).
 */
function sized(
  nominal: readonly number[],
  build: (size: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

// ---- shapes three's primitives lack ---------------------------------------------------------

/** Lit segments of a 7-segment figure, bit 0 = a (top) … bit 6 = g (middle). */
const SEGMENT_BITS: Readonly<Record<string, number>> = {
  '0': 0x3f,
  '1': 0x06,
  '2': 0x5b,
  '3': 0x4f,
  '4': 0x66,
  '5': 0x6d,
  '6': 0x7d,
  '7': 0x07,
  '8': 0x7f,
  '9': 0x6f,
  A: 0x77,
  b: 0x7c,
  '-': 0x40,
};

/**
 * `text` as thin strokes in the x–y plane, centred at the origin, `height` tall, standing `t` out
 * of it (z 0…t): figures, A and b as 7-segment strokes, V as two slanted strokes, + as a cross.
 * Engraved scale figures and labels (dials, sockets), so nothing needs a texture.
 */
export function glyphs(text: string, height: number, t: number): G[] {
  const w = height * 0.55;
  const s = height * 0.13;
  const pitch = w * 1.4;
  const half = height / 2;
  const out: G[] = [];
  Array.from({ length: text.length }, (_, i) => text.charAt(i)).forEach((ch, i) => {
    const cx = (i - (text.length - 1) / 2) * pitch;
    const stroke = (sw: number, sh: number, x: number, y: number, angle = 0) =>
      out.push(
        box(sw, sh, t)
          .rotateZ(angle)
          .translate(cx + x, y, t / 2),
      );
    if (ch === 'V') {
      const lean = Math.atan2(w / 2, height);
      const length = Math.hypot(w / 2, height);
      stroke(s, length, -w / 4, 0, lean);
      stroke(s, length, w / 4, 0, -lean);
      return;
    }
    if (ch === '+') {
      stroke(w, s, 0, 0);
      stroke(s, w, 0, 0);
      return;
    }
    const bits = SEGMENT_BITS[ch] ?? 0;
    const layout: readonly (readonly [number, number, boolean])[] = [
      [0, half - s / 2, true],
      [w / 2 - s / 2, half / 2, false],
      [w / 2 - s / 2, -half / 2, false],
      [0, -half + s / 2, true],
      [-w / 2 + s / 2, -half / 2, false],
      [-w / 2 + s / 2, half / 2, false],
      [0, 0, true],
    ];
    layout.forEach(([x, y, flat], k) => {
      if (bits & (1 << k)) stroke(flat ? w : s, flat ? s : half, x, y);
    });
  });
  return out;
}

/**
 * A round tube of `radius` along `points` (no two alike in a row), its ends capped: a lead, a
 * hose, a hook's wire. The ring's frame is carried along the path, so it does not twist.
 */
export function tube(points: readonly THREE.Vector3[], radius: number, radial = 6): G {
  const n = points.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const at = (i: number) => points[Math.min(n - 1, Math.max(0, i))] ?? v(0, 0, 0);
  const tangentAt = (i: number) =>
    at(i + 1)
      .clone()
      .sub(at(i - 1))
      .normalize();
  let t = tangentAt(0);
  const normal = new THREE.Vector3()
    .crossVectors(t, Math.abs(t.y) < 0.9 ? v(0, 1, 0) : v(1, 0, 0))
    .normalize();
  const binormal = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const vertex = (p: THREE.Vector3, d: THREE.Vector3, r: number) => {
    positions.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r);
    normals.push(d.x, d.y, d.z);
  };
  const ends: { t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }[] = [];
  for (let i = 0; i < n; i++) {
    const next = tangentAt(i);
    if (i > 0) {
      turn.setFromUnitVectors(t, next);
      normal.applyQuaternion(turn);
      t = next;
    }
    normal.addScaledVector(t, -normal.dot(t)).normalize();
    binormal.crossVectors(t, normal);
    if (i === 0 || i === n - 1) ends.push({ t: t.clone(), n: normal.clone(), b: binormal.clone() });
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      dir.copy(normal).multiplyScalar(Math.cos(a)).addScaledVector(binormal, Math.sin(a));
      vertex(at(i), dir, radius);
    }
  }
  for (let i = 0; i + 1 < n; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + ((j + 1) % radial);
      const d = (i + 1) * radial + j;
      indices.push(a, b, d, b, c, d);
    }
  }
  // The caps: a fan facing back along the path at its start, forward at its end.
  ends.forEach((end, k) => {
    const p = at(k === 0 ? 0 : n - 1);
    const facing = end.t.clone().multiplyScalar(k === 0 ? -1 : 1);
    const centre = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    normals.push(facing.x, facing.y, facing.z);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      dir.copy(end.n).multiplyScalar(Math.cos(a)).addScaledVector(end.b, Math.sin(a));
      positions.push(p.x + dir.x * radius, p.y + dir.y * radius, p.z + dir.z * radius);
      normals.push(facing.x, facing.y, facing.z);
    }
    for (let j = 0; j < radial; j++) {
      const a = centre + 1 + j;
      const b = centre + 1 + ((j + 1) % radial);
      indices.push(...(k === 0 ? [centre, b, a] : [centre, a, b]));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * A solid turned about y from a closed `profile` of [radius, y] points (radii > 0), each side
 * its own band with its own normal, so a groove's edges stay crisp (a pulley's rim).
 */
export function revolve(profile: readonly (readonly [number, number])[], segments: number): G {
  const n = profile.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [r0, y0] = profile[i] ?? [0, 0];
    const [r1, y1] = profile[(i + 1) % n] ?? [0, 0];
    area += r0 * y1 - r1 * y0;
  }
  const ccw = area > 0;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const [r0, y0] = profile[i] ?? [0, 0];
    const [r1, y1] = profile[(i + 1) % n] ?? [0, 0];
    const dr = r1 - r0;
    const dy = y1 - y0;
    const length = Math.hypot(dr, dy);
    if (length === 0) continue;
    // Outward from the profile: right of its direction when it runs counter-clockwise.
    const nr = (ccw ? dy : -dy) / length;
    const ny = (ccw ? -dr : dr) / length;
    const base = positions.length / 3;
    for (let k = 0; k <= segments; k++) {
      const phi = (k / segments) * TAU;
      const [s, c] = [Math.sin(phi), Math.cos(phi)];
      positions.push(r0 * s, y0, r0 * c, r1 * s, y1, r1 * c);
      normals.push(nr * s, ny, nr * c, nr * s, ny, nr * c);
    }
    for (let k = 0; k < segments; k++) {
      const a = base + 2 * k;
      const b = a + 1;
      const d = a + 2;
      const c = a + 3;
      indices.push(...(ccw ? [a, d, b, d, c, b] : [a, b, d, d, b, c]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * A slotted mass: a disc of radius `r`, `t` thick about z, its slot `slot` wide from the centre
 * up (+y) to its rim — three convex solids (the lower half, the two shoulders beside the slot).
 */
export function slottedDisc(r: number, t: number, slot: number, segments = 28): G[] {
  const s = slot / 2;
  const a0 = Math.acos(s / r);
  const count = (span: number) => Math.max(2, Math.round((segments * span) / TAU));
  const lower = arc(0, 0, r, Math.PI, TAU, count(Math.PI));
  const right = [new THREE.Vector2(s, 0), ...arc(0, 0, r, 0, a0, count(a0))];
  const left = [...arc(0, 0, r, Math.PI - a0, Math.PI, count(a0)), new THREE.Vector2(-s, 0)];
  return [lower, right, left].map((points) =>
    loft(
      () => points,
      [
        [0, -t / 2],
        [0, t / 2],
      ],
    ),
  );
}

/** A wire hook: an open ring of `radius` in the x–y plane about (x, y, z), open on its −x side. */
const hook = (radius: number, wire: number, x: number, y: number, z: number, arcSpan = 1.55) =>
  new THREE.TorusGeometry(radius, wire, 6, 16, arcSpan * Math.PI)
    .rotateZ(-Math.PI / 2)
    .translate(x, y, z);

// ---- light gate [0.08, 0.14, 0.2] -----------------------------------------------------------

/**
 * A light gate's layout: the U's arms either side in z (the beam across them, `beamBelowTop` under
 * their tops), its bridge low across the bottom over a clamp block, `width` its thickness in x.
 */
export const GATE_LAYOUT = {
  width: 0.04,
  foot: 0.012,
  bridge: 0.018,
  arm: 0.022,
  /** The beam's height below the arms' tops (m). */
  beamBelowTop: 0.025,
  /** The LED's centre below the top, and in from the box's front face. */
  ledBelowTop: 0.03,
  ledIn: 0.0045,
  ledRadius: 0.004,
} as const;

/**
 * A light gate at `size`: a dark U, emitter and receiver facing each other across its gap near
 * the top, a bridge and clamp block below; on the front (+z) arm the LED (when `led`: a rig draws
 * its own, lit) and the lead's socket; the clamp's thumbscrew to the front.
 */
export function lightGatePieces([, h = 0, d = 0]: readonly number[], led: boolean): Pieces {
  const L = GATE_LAYOUT;
  const y0 = -h / 2;
  const top = h / 2 - 0.0005;
  const front = d / 2 - 0.004; // the arms' outer faces: room for the LED's dome
  const armZ = front - L.arm / 2;
  const inner = front - L.arm;
  const armBottom = y0 + L.foot + L.bridge;
  const cap = L.arm / 2;
  const beam = h / 2 - L.beamBelowTop;
  const body: G[] = [box(L.width, L.bridge, 2 * front, 0, y0 + L.foot + L.bridge / 2, 0)];
  for (const s of [-1, 1]) {
    body.push(box(L.width, top - cap - armBottom, L.arm, 0, (armBottom + top - cap) / 2, s * armZ));
    body.push(alongX(cap, cap, -L.width / 2, L.width / 2, 16).translate(0, top - cap, s * armZ));
  }
  return {
    body,
    // The emitter (−z) and the receiver (+z) lenses, each in a bright bezel, across the gap.
    'display-dark': [
      alongZ(0.0045, 0.0045, -inner, -inner + 0.002, 16).translate(0, beam, 0),
      alongZ(0.0045, 0.0045, inner - 0.002, inner, 16).translate(0, beam, 0),
      alongZ(0.0026, 0.0026, front, front + 0.0028, 12).translate(0, armBottom + 0.022, 0),
    ],
    aluminium: [
      alongZ(0.0065, 0.0065, -inner, -inner + 0.001, 16).translate(0, beam, 0),
      alongZ(0.0065, 0.0065, inner - 0.001, inner, 16).translate(0, beam, 0),
      box(0.03, L.foot, 0.05, 0, y0 + L.foot / 2, 0),
    ],
    steel: [
      alongZ(0.0048, 0.0048, front, front + 0.0022, 16).translate(0, armBottom + 0.022, 0),
      alongZ(0.0022, 0.0022, 0.025, 0.036, 8).translate(0, y0 + L.foot / 2, 0),
    ],
    trim: [
      alongZ(0.0055, 0.0055, 0.036, 0.044, 16).translate(0, y0 + L.foot / 2, 0),
      alongZ(0.0058, 0.0058, front - 0.0005, front + 0.0008, 16).translate(
        0,
        h / 2 - L.ledBelowTop,
        0,
      ),
    ],
    ...(led
      ? {
          'led-red': [sphere(L.ledRadius, 0, h / 2 - L.ledBelowTop, d / 2 - L.ledIn - 0.0001, 12)],
        }
      : {}),
  };
}

// ---- digital timer [0.2, 0.1, 0.15] ---------------------------------------------------------

/** The timer's front panel face (z) and its two gate lamps (x, y), one by each socket. */
export const TIMER_LAYOUT = {
  face: 0.0645,
  sockets: [-0.06, -0.025] as const,
  socketY: -0.022,
  lampY: -0.006,
  lampDx: 0.011,
  lampRadius: 0.0025,
} as const;

/**
 * A digital timer at its size: a case on four feet; on its brushed front panel the display's dark
 * window, the two gates' sockets A and b with a lamp by each (when `lamps`: a rig lights its own),
 * the start (red) and reset buttons and the power rocker.
 */
export function timerPieces([w = 0, h = 0]: readonly number[], lamps: boolean): Pieces {
  const T = TIMER_LAYOUT;
  const y0 = -h / 2;
  const caseFront = T.face - 0.0015;
  const caseHeight = h - 0.005;
  const middle = y0 + 0.004 + caseHeight / 2;
  const pieces: Pieces = {
    body: [slab(w - 0.004, 0.136, caseHeight, 0.008, 0.002).translate(0, y0 + 0.004, -0.005)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.006, 0.006, y0, y0 + 0.004, 12).translate(sx * (w / 2 - 0.02), 0, sz * 0.05),
      ),
    ),
    aluminium: [box(w - 0.02, 0.08, 0.0015, 0, middle, caseFront + 0.00075)],
    'display-dark': [
      box(0.11, 0.03, 0.0008, -0.03, 0.017, T.face + 0.0004),
      ...T.sockets.map((x) =>
        alongZ(0.0036, 0.0036, T.face, T.face + 0.0042, 12).translate(x, T.socketY, 0),
      ),
    ],
    steel: T.sockets.map((x) =>
      alongZ(0.0065, 0.0065, T.face, T.face + 0.0035, 16).translate(x, T.socketY, 0),
    ),
    trim: [
      box(0.014, 0.022, 0.006, 0.062, 0.02, T.face + 0.003),
      alongZ(0.0055, 0.0055, T.face, T.face + 0.004, 16).translate(0.06, T.socketY, 0),
      ...glyphs('A', 0.007, 0.0004).map((g) => g.translate(T.sockets[0], T.lampY, T.face)),
      ...glyphs('b', 0.007, 0.0004).map((g) => g.translate(T.sockets[1], T.lampY, T.face)),
    ],
    'alarm-red': [
      alongZ(0.0055, 0.0055, T.face, T.face + 0.004, 16).translate(0.033, T.socketY, 0),
    ],
  };
  if (lamps) {
    pieces['led-red'] = T.sockets.map((x) =>
      sphere(T.lampRadius, x + T.lampDx, T.lampY, T.face, 10),
    );
  }
  return pieces;
}

// ---- bench pulley [0.06, 0.08, 0.04] --------------------------------------------------------

/** The pulley's wheel (its radius to the groove's lip, the groove's bottom), how far out from
 * the post it turns (a loose one; a rig may give it a longer head), its thickness. */
export const PULLEY_LAYOUT = {
  radius: 0.017,
  groove: 0.0145,
  offset: 0.025,
  thick: 0.007,
} as const;

/**
 * A bench pulley in its own frame — y 0 the bench top under its upper jaw, x 0 its post's axis:
 * the G clamp (its jaws open towards −x, onto the bench; its spine past the bench's end) with the
 * screw and T bar under it, the post (`clamp`); the head on the post, two cheeks out along +x and
 * the axle with its nuts at `axle` high (`arm`: it turns about the post); the wheel centred on its
 * own axle (z), a white nylon rim with a V groove on four spokes (`wheel`: a rig turns it).
 * `gap` is how far the jaws are open, `offset` how far the head carries the wheel out.
 */
export function pulleyPieces(
  gap: number,
  axle: number,
  offset: number = PULLEY_LAYOUT.offset,
): { clamp: Pieces; arm: Pieces; wheel: Pieces } {
  const P = PULLEY_LAYOUT;
  const screwFrom = -gap - 0.02;
  const clamp: Pieces = {
    body: [
      box(0.03, 0.008, 0.018, 0.007, 0.004, 0),
      box(0.01, gap + 0.008, 0.018, 0.017, -(gap + 0.008) / 2, 0),
      box(0.03, 0.008, 0.018, 0.007, -gap - 0.004, 0),
      drum(0.004, 0.004, 0.008, axle - 0.006, 16),
    ],
    steel: [
      drum(0.0022, 0.0022, screwFrom, -gap + 0.0005, 10).translate(-0.004, 0, 0),
      drum(0.005, 0.005, -gap + 0.0005, -gap + 0.0025, 16).translate(-0.004, 0, 0),
      alongZ(0.0016, 0.0016, -0.012, 0.012, 8).translate(-0.004, screwFrom + 0.002, 0),
    ],
    trim: [-1, 1].map((s) => sphere(0.0024, -0.004, screwFrom + 0.002, s * 0.012, 10)),
  };
  const cheek = offset + 0.011;
  const arm: Pieces = {
    steel: [
      box(0.01, 0.012, 0.013, 0, axle, 0),
      ...[-1, 1].map((s) =>
        box(cheek, 0.01, 0.002, (offset + 0.006 - 0.005) / 2, axle, s * 0.0055),
      ),
      alongZ(0.0018, 0.0018, -0.0075, 0.0075, 10).translate(offset, axle, 0),
      alongZ(0.003, 0.003, 0.0065, 0.0085, 6).translate(offset, axle, 0),
      alongZ(0.003, 0.003, -0.0085, -0.0065, 6).translate(offset, axle, 0),
    ],
  };
  const t = P.thick / 2;
  const rim = revolve(
    [
      [0.012, -t],
      [P.radius, -t],
      [P.radius, -t + 0.001],
      [P.groove, 0],
      [P.radius, t - 0.001],
      [P.radius, t],
      [0.012, t],
    ],
    28,
  ).rotateX(Math.PI / 2);
  const wheel: Pieces = {
    'seat-white': [
      rim,
      alongZ(0.004, 0.004, -0.004, 0.004, 16),
      box(0.0255, 0.003, 0.003),
      box(0.003, 0.0255, 0.003),
    ],
  };
  return { clamp, arm, wheel };
}

/** The pulley lying loose: its jaws screwed nearly shut, its post short, all in its box. */
function benchPulley(): Pieces {
  const gap = 0.004;
  const axle = 0.0385;
  const { clamp, arm, wheel } = pulleyPieces(gap, axle);
  shift(wheel, PULLEY_LAYOUT.offset, axle, 0);
  const pieces = add(add(clamp, arm), wheel);
  // From the T bar's balls (−gap − 0.0204) to the wheel's top; from the upper jaw's −x end to the
  // wheel's +x edge: centred in its box.
  const low = -gap - 0.0204;
  return shift(pieces, -0.017, -0.04 - low, 0);
}

// ---- air-track glider [0.2, 0.06, 0.1] and its masses ---------------------------------------

/**
 * The glider: an aluminium sleeve (its deck on top, its skirts astride the track; the deck's
 * underside at y 0), the black 0.1 m card on top in two clips, a mass peg out of each skirt at
 * x ±0.05 (y 0, where the slotted masses hang), a rubber buffer at −x and the string's hook at +x.
 */
export function gliderPieces(): Pieces {
  return {
    body: [
      box(0.196, 0.004, 0.094, 0, 0.002, 0),
      box(0.196, 0.032, 0.004, 0, -0.014, 0.045),
      box(0.196, 0.032, 0.004, 0, -0.014, -0.045),
    ],
    trim: [box(0.1, 0.026, 0.002, 0, 0.017, 0)],
    aluminium: [-1, 1].map((s) => box(0.008, 0.008, 0.008, s * 0.046, 0.008, 0)),
    steel: [
      ...[-0.05, 0.05].flatMap((x) => [
        alongZ(0.003, 0.003, 0.047, 0.0495, 12).translate(x, 0, 0),
        alongZ(0.003, 0.003, -0.0495, -0.047, 12).translate(x, 0, 0),
      ]),
      drum(0.0015, 0.0015, 0.004, 0.0135, 8).translate(0.093, 0, 0),
      hook(0.0035, 0.0011, 0.093, 0.017, 0, 1.5),
    ],
    rubber: [box(0.003, 0.012, 0.03, -0.0985, -0.004, 0)],
  };
}

/** One of a pair of glider masses: a slotted brass disc of radius 0.02, 1 cm thick (z). */
export const gliderDisc = () => slottedDisc(0.02, 0.01, 0.007);

/** A pair of slotted masses, one each side of the glider (z ±0.053), as they lie or hang. */
const gliderMasses = (): Pieces => ({
  body: [-1, 1].flatMap((s) => gliderDisc().map((g) => g.translate(0, -0.0025, s * 0.053))),
});

/**
 * A mass hanger (its item a cylinder 0.032 × 0.06): the base disc on the floor, the stem, the
 * hook at the top (its top at y 0.0284), in its item frame.
 */
export function hangerPieces(): Pieces {
  return {
    body: [drum(0.0155, 0.015, -0.03, -0.026, 24), drum(0.0016, 0.0016, -0.026, 0.016, 8)],
    steel: [hook(0.0055, 0.0014, 0, 0.0215, 0)],
  };
}

/** A 5 g slotted rider lying flat (its slot towards +z), 7.5 mm thick, centred. */
export const riderDisc = (): G[] =>
  slottedDisc(0.0158, 0.0075, 0.0034, 24).map((g) => g.rotateX(Math.PI / 2));

// ---- the small pieces of the air track ------------------------------------------------------

/** A hank of string on a wooden spool lying flat, its loose end trailing. */
const trackString = (): Pieces => ({
  body: [
    drum(0.0152, 0.0152, -0.0085, 0.0085, 24),
    ...[-0.0045, 0, 0.0045].map((y) =>
      new THREE.TorusGeometry(0.0152, 0.0006, 4, 24).rotateX(Math.PI / 2).translate(0, y, 0),
    ),
    tube(
      [v(0.0152, 0.003, 0), v(0.0172, 0.0015, 0.006), v(0.0178, 0, 0.012), v(0.016, -0.002, 0.017)],
      0.0007,
      5,
    ),
  ],
  'wood-light': [drum(0.0195, 0.0195, -0.01, -0.0085, 24), drum(0.0195, 0.0195, 0.0085, 0.01, 24)],
  trim: [drum(0.0035, 0.0035, -0.01, -0.0099, 12), drum(0.0035, 0.0035, 0.0099, 0.01, 12)],
});

/** The levelling foot: a knurled knob on the bench, its threaded screw up through a lock nut into
 * the bracket that bolts under the track. */
const trackFoot = (): Pieces => {
  const ridges = Array.from({ length: 20 }, (_, i) =>
    box(0.0016, 0.011, 0.0012)
      .translate(0.0138, -0.0115, 0)
      .rotateY((i / 20) * TAU),
  );
  return {
    body: [
      drum(0.0135, 0.0135, -0.0175, -0.0055, 24),
      drum(0.0135, 0.011, -0.0055, -0.004, 24),
      ...ridges,
    ],
    steel: [
      drum(0.004, 0.004, -0.004, 0.0135, 12),
      ...[-0.001, 0.0045, 0.009].map((y) =>
        new THREE.TorusGeometry(0.004, 0.0006, 4, 12).rotateX(Math.PI / 2).translate(0, y, 0),
      ),
      drum(0.0075, 0.0075, 0.0015, 0.0055, 6),
      ...[-1, 1].map((s) => drum(0.003, 0.003, 0.017, 0.0175, 10).translate(s * 0.019, 0, 0)),
    ],
    aluminium: [box(0.05, 0.0035, 0.03, 0, 0.01525, 0)],
  };
};

/** The blower: a painted housing on rubber feet, a handle on top; on its front the intake grille,
 * the red power rocker and the speed knob; its outlet spigot out of its +x side. */
const airBlower = (): Pieces => {
  const y0 = -0.09;
  const housing = 0.15;
  const front = 0.095;
  return {
    body: [slab(0.22, 0.19, housing, 0.025, 0.004).translate(0, y0 + 0.006, 0)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.008, 0.008, y0, y0 + 0.006, 12).translate(sx * 0.085, 0, sz * 0.075),
      ),
    ),
    trim: [
      ...[-1, 1].map((s) =>
        drum(0.006, 0.006, y0 + 0.006 + housing, 0.077, 12).translate(s * 0.065, 0, 0),
      ),
      alongX(0.007, 0.007, -0.08, 0.08, 16).translate(0, 0.0825, 0),
      box(0.13, 0.1, 0.0012, -0.035, -0.02, front + 0.0006),
      alongZ(0.013, 0.012, front, 0.0995, 24).translate(0.07, -0.035, 0),
    ],
    aluminium: [
      ...Array.from({ length: 8 }, (_, i) =>
        box(0.13, 0.0035, 0.0025, -0.035, -0.0645 + i * 0.0127, front + 0.00125),
      ),
      alongX(0.019, 0.019, 0.11, 0.113, 24).translate(0, 0.02, 0),
      alongX(0.0155, 0.0155, 0.11, 0.13, 24).translate(0, 0.02, 0),
      alongX(0.0175, 0.0155, 0.12, 0.124, 24).translate(0, 0.02, 0),
    ],
    'alarm-red': [box(0.016, 0.024, 0.004, 0.07, 0.025, front + 0.002)],
    'seat-white': [box(0.0018, 0.008, 0.0004, 0.07, -0.0285, 0.0997)],
  };
};

/** A coiled air hose (recoil tubing) along z, an aluminium cuff on each end. */
const airHose = (): Pieces => {
  const turns = 8;
  const per = 14;
  const from = -0.094;
  const to = 0.094;
  const R = 0.0105;
  const points: THREE.Vector3[] = [v(0, 0, -0.104), v(0.004, 0, -0.1)];
  for (let i = 0; i <= turns * per; i++) {
    const a = (i / per) * TAU;
    points.push(v(R * Math.cos(a), R * Math.sin(a), from + ((to - from) * i) / (turns * per)));
  }
  points.push(v(0.004, 0, 0.1), v(0, 0, 0.104));
  return {
    body: [tube(points, 0.0035, 7)],
    aluminium: [-1, 1].flatMap((s) => [
      s > 0 ? alongZ(0.0065, 0.0065, 0.102, 0.12, 16) : alongZ(0.0065, 0.0065, -0.12, -0.102, 16),
      s > 0 ? alongZ(0.0075, 0.0075, 0.106, 0.109, 16) : alongZ(0.0075, 0.0075, -0.109, -0.106, 16),
    ]),
  };
};

/** A motion sensor: its red case on a foot, the gold transducer behind a grille on its front,
 * a status LED on top, the lead's socket at the back. */
const motionSensor = (): Pieces => {
  const cy = 0.001; // the transducer's centre
  return {
    body: [slab(0.056, 0.064, 0.054, 0.006, 0.002).translate(0, -0.026, -0.008)],
    trim: [
      box(0.05, 0.004, 0.05, 0, -0.028, -0.008),
      alongZ(0.024, 0.024, 0.024, 0.03, 32).translate(0, cy, 0),
      box(0.04, 0.0015, 0.001, 0, cy, 0.0345),
      box(0.0015, 0.04, 0.001, 0, cy, 0.0345),
      drum(0.004, 0.004, 0.028, 0.0295, 12).translate(-0.015, 0, -0.025),
    ],
    brass: [
      alongZ(0.02, 0.02, 0.03, 0.034, 32).translate(0, cy, 0),
      ...[0.008, 0.014].map((r) =>
        new THREE.TorusGeometry(r, 0.0006, 4, 32).translate(0, cy, 0.034),
      ),
    ],
    'led-red': [sphere(0.0022, 0.018, 0.0275, 0.012, 8)],
  };
};

// ---- the pendulum's pieces ------------------------------------------------------------------

/** The bob: a brass sphere (on its box's floor), a steel collar and eye on top for the hook. */
const pendulumBob = (): Pieces => ({
  body: [sphere(0.052, 0, -0.008, 0, 32)],
  steel: [
    drum(0.007, 0.006, 0.0405, 0.047, 16),
    new THREE.TorusGeometry(0.0045, 0.0013, 6, 16).translate(0, 0.0525, 0),
  ],
});

/** The pendulum's string: wound on a little spool at the top, hanging down to an S hook. */
const pendulumString = (): Pieces => ({
  body: [drum(0.0085, 0.0085, 0.12, 0.148, 16), rod(0.0007, v(0, 0.12, 0), v(0, -0.135, 0), 5)],
  'wood-light': [drum(0.0098, 0.0098, 0.148, 0.15, 16), drum(0.0098, 0.0098, 0.118, 0.12, 16)],
  steel: [
    new THREE.TorusGeometry(0.0035, 0.0009, 6, 14).translate(0, -0.1385, 0),
    hook(0.0035, 0.0009, 0, -0.1455, 0, 1.5),
  ],
});

/** The chuck: two cheeks the string is clamped between (across x), the screw through them with
 * its thumb nut at +x, the stem on top that the clamp's jaw grips. */
const pendulumChuck = (): Pieces => ({
  body: [
    box(0.0085, 0.03, 0.024, -0.00475, -0.01, 0),
    box(0.0085, 0.03, 0.024, 0.00475, -0.01, 0),
    box(0.018, 0.004, 0.016, -0.001, 0.007, 0),
    drum(0.0042, 0.0042, 0.009, 0.025, 16),
  ],
  steel: [
    alongX(0.0018, 0.0018, -0.0125, 0.0125, 8).translate(0, -0.013, 0),
    alongX(0.004, 0.004, -0.0125, -0.009, 16).translate(0, -0.013, 0),
    alongX(0.0058, 0.0058, 0.009, 0.015, 16).translate(0, -0.013, 0),
  ],
});

/** The boss and clamp: the boss (+z) with its cross bore and thumbscrew to the front, the bar to
 * the clamp's jaw (−z), whose fingers grip the chuck's stem, closed by a wing nut. */
const bossClamp = ([, , d = 0]: readonly number[]): Pieces => {
  const end = -d / 2;
  const boss = d / 2 - 0.045;
  return {
    body: [
      box(0.034, 0.034, 0.034, 0, 0.013, boss),
      box(0.024, 0.02, 0.012, 0, -0.004, end + 0.036),
      ...[-1, 1].map((s) => box(0.004, 0.02, 0.03, s * 0.0065, -0.004, end + 0.015)),
    ],
    trim: [
      alongX(0.008, 0.008, -0.0175, -0.0168, 16).translate(0, 0.013, boss),
      alongX(0.008, 0.008, 0.0168, 0.0175, 16).translate(0, 0.013, boss),
      alongZ(0.009, 0.009, d / 2 - 0.01, d / 2, 20).translate(0, 0.013, 0),
    ],
    steel: [
      alongZ(0.0028, 0.0028, boss + 0.017, d / 2 - 0.01, 10).translate(0, 0.013, 0),
      alongZ(0.0055, 0.0055, end + 0.03, boss - 0.017, 16).translate(0, -0.004, 0),
      alongX(0.0018, 0.0018, -0.012, 0.012, 8).translate(0, -0.004, end + 0.022),
      alongX(0.0045, 0.0045, 0.0085, 0.013, 12).translate(0, -0.004, end + 0.022),
      box(0.002, 0.018, 0.006, 0.0115, -0.004, end + 0.022),
    ],
  };
};

/** The protractor: a clear half disc hanging from its tab at the pivot, ticks every 5° (long every
 * 15°), the arc and the zero line, figures every 30°, all on its front face. */
const protractor = ([w = 0, h = 0]: readonly number[]): Pieces => {
  const r = w / 2 - 0.005;
  const pivot = h / 2 - 0.02;
  const face = 0.002;
  const half = loft(
    () => arc(0, pivot, r, Math.PI, TAU, 32),
    [
      [0, -face],
      [0, face],
    ],
  );
  const DEG = Math.PI / 180;
  const marks: G[] = [];
  for (let a = -85; a <= 85; a += 5) {
    const long = a % 15 === 0;
    const length = long ? 0.022 : 0.012;
    const [s, c] = [Math.sin(a * DEG), -Math.cos(a * DEG)];
    marks.push(
      box(long ? 0.0014 : 0.001, length, 0.0006)
        .rotateZ(a * DEG)
        .translate(
          s * (r - 0.002 - length / 2),
          pivot + c * (r - 0.002 - length / 2),
          face + 0.0003,
        ),
    );
  }
  for (let a = -60; a <= 60; a += 30) {
    const [s, c] = [Math.sin(a * DEG), -Math.cos(a * DEG)];
    const at = r - 0.042;
    for (const g of glyphs(String(Math.abs(a)), 0.011, 0.0006))
      marks.push(g.translate(s * at, pivot + c * at, face));
  }
  marks.push(
    new THREE.TorusGeometry(r - 0.026, 0.0006, 4, 48, Math.PI)
      .rotateZ(Math.PI)
      .translate(0, pivot, face + 0.0003),
    box(0.0008, r - 0.03, 0.0006, 0, pivot - (r - 0.03) / 2 - 0.004, face + 0.0003),
  );
  return {
    acrylic: [half],
    body: [box(0.06, h / 2 - pivot + 0.012, 0.006, 0, (h / 2 + pivot - 0.012) / 2 - 0.0005, 0)],
    trim: [...marks, alongZ(0.0035, 0.0035, -0.0031, 0.0031, 12).translate(0, pivot, 0)],
  };
};

/** The rotary sensor: its red case, a bearing boss on its front and a three-step pulley on the
 * shaft, the lead's socket on top. */
const rotarySensor = (): Pieces => ({
  body: [slab(0.046, 0.03, 0.046, 0.006, 0.0015).translate(0, -0.023, -0.005)],
  trim: [
    alongZ(0.009, 0.009, 0.01, 0.013, 20),
    drum(0.004, 0.004, 0.023, 0.0249, 12).translate(0.012, 0, -0.008),
  ],
  steel: [
    alongZ(0.0025, 0.0025, 0.013, 0.0198, 10),
    new THREE.TorusGeometry(0.0045, 0.0007, 4, 12)
      .rotateX(Math.PI / 2)
      .translate(0.012, 0.0241, -0.008),
  ],
  aluminium: [
    alongZ(0.016, 0.016, 0.013, 0.0155, 32),
    alongZ(0.012, 0.012, 0.0155, 0.0175, 28),
    alongZ(0.008, 0.008, 0.0175, 0.0195, 24),
  ],
});

// ---- Ohm's law: the supply and the leads ----------------------------------------------------

/** The DC supply: a painted case on feet, vents on top; on its brushed front panel the display's
 * window, the voltage knob, the red + and black − binding posts and the power rocker with its lamp. */
const dcSupply = ([w = 0, h = 0]: readonly number[]): Pieces => {
  const y0 = -h / 2;
  const face = 0.0615;
  const post = (x: number) => [
    alongZ(0.008, 0.008, face, face + 0.0035, 16).translate(x, -0.03, 0),
    alongZ(0.0068, 0.0068, face + 0.0035, face + 0.013, 16).translate(x, -0.03, 0),
  ];
  return {
    body: [slab(w - 0.004, 0.14, 0.112, 0.01, 0.003).translate(0, y0 + 0.005, -0.01)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.008, 0.008, y0, y0 + 0.005, 12).translate(sx * 0.09, 0, sz * 0.06),
      ),
    ),
    aluminium: [
      box(w - 0.02, 0.1, 0.0015, 0, y0 + 0.005 + 0.056, face - 0.00075),
      alongZ(0.011, 0.011, face + 0.013, face + 0.015, 24).translate(0.055, 0.015, 0),
    ],
    'display-dark': [
      box(0.085, 0.03, 0.001, -0.045, 0.024, face + 0.0005),
      ...[0.03, 0.075].map((x) =>
        alongZ(0.002, 0.002, face + 0.013, face + 0.0135, 8).translate(x, -0.03, 0),
      ),
    ],
    trim: [
      alongZ(0.017, 0.016, face, face + 0.013, 32).translate(0.055, 0.015, 0),
      ...post(0.075),
      box(0.014, 0.02, 0.005, -0.075, -0.03, face + 0.0025),
      ...Array.from({ length: 6 }, (_, i) =>
        box(0.06, 0.0006, 0.004, -0.04, y0 + 0.005 + 0.112 + 0.0003, -0.06 + i * 0.012),
      ),
    ],
    'alarm-red': post(0.03),
    'seat-white': [
      box(0.0018, 0.007, 0.0006, 0.055, 0.021, face + 0.0153),
      ...glyphs('+', 0.007, 0.0005).map((g) => g.translate(0.03, -0.012, face)),
      box(0.0042, 0.0009, 0.0005, 0.075, -0.012, face + 0.00025),
    ],
    'led-red': [sphere(0.0025, -0.075, -0.012, face, 10)],
  };
};

/** A lead (`tube` radius 1.8 mm) coiled loosely about (cx, cz): `turns` turns from `start`, rising
 * as it crosses itself, a 4 mm banana plug on each end along it. */
function leadCoil(
  cx: number,
  cz: number,
  y0: number,
  start: number,
  turns: number,
): { wire: G; plugs: G[]; pins: G[] } {
  const a = 0.05;
  const b = 0.031;
  const steps = Math.round(turns * 36);
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = start + (i / steps) * turns * TAU;
    const k = 1 + 0.05 * Math.sin(3 * t);
    return v(cx + a * k * Math.cos(t), y0 + (0.0032 * (t - start)) / TAU, cz + b * k * Math.sin(t));
  });
  const plugs: G[] = [];
  const pins: G[] = [];
  const up = v(0, 1, 0);
  for (const [end, inner] of [
    [points[0], points[1]],
    [points[steps], points[steps - 1]],
  ] as const) {
    if (!end || !inner) continue;
    const out = end.clone().sub(inner).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(up, out);
    const place = (g: G) => g.applyQuaternion(turn).translate(end.x, end.y, end.z);
    plugs.push(
      place(drum(0.0024, 0.0042, 0, 0.006, 12)),
      place(drum(0.0042, 0.0038, 0.006, 0.02, 12)),
    );
    pins.push(
      place(drum(0.002, 0.002, 0.02, 0.03, 8)),
      place(drum(0.0024, 0.0024, 0.024, 0.026, 8)),
    );
  }
  return { wire: tube(points, 0.0018, 6), plugs, pins };
}

/** A set of leads: a red and a black, each coiled loosely, a banana plug on each end. */
const leadSet = ([, h = 0]: readonly number[]): Pieces => {
  const floor = -h / 2 + 0.0044;
  const red = leadCoil(-0.006, 0.002, floor, 0, 1.25);
  const black = leadCoil(0.006, -0.004, floor + 0.0045, Math.PI / 3, 1.2);
  return {
    body: [red.wire, ...red.plugs],
    trim: [black.wire, ...black.plugs],
    steel: [...red.pins, ...black.pins],
  };
};

export const PILOT_PROPS = {
  'light-gate': sized([0.08, 0.14, 0.2], (size) => lightGatePieces(size, true)),
  'digital-timer': sized([0.2, 0.1, 0.15], (size) => timerPieces(size, true)),
  'bench-pulley': sized([0.06, 0.08, 0.04], benchPulley),
  'air-track-glider': sized([0.2, 0.06, 0.1], gliderPieces),
  'glider-mass': sized([0.04, 0.045, 0.12], gliderMasses),
  'mass-hanger': sized([0.032, 0.06, 0.032], hangerPieces),
  'rider-mass': sized([0.032, 0.008, 0.032], () => ({ body: riderDisc() })),
  'track-string': sized([0.04, 0.02, 0.04], trackString),
  'air-track-foot': sized([0.05, 0.035, 0.03], trackFoot),
  'air-blower': sized([0.26, 0.18, 0.2], airBlower),
  'air-hose': sized([0.03, 0.03, 0.24], airHose),
  'motion-sensor': sized([0.06, 0.06, 0.08], motionSensor),
  'pendulum-bob': sized([0.12, 0.12, 0.12], pendulumBob),
  'pendulum-string': sized([0.02, 0.3, 0.02], pendulumString),
  'pendulum-chuck': sized([0.03, 0.05, 0.03], pendulumChuck),
  'boss-clamp': sized([0.06, 0.06, 0.24], bossClamp),
  protractor: sized([0.46, 0.25, 0.01], protractor),
  'rotary-sensor': sized([0.05, 0.05, 0.04], rotarySensor),
  'dc-supply': sized([0.22, 0.12, 0.16], dcSupply),
  'lead-set': sized([0.14, 0.03, 0.1], leadSet),
} satisfies Partial<Record<Prop, PropBuilder>>;
