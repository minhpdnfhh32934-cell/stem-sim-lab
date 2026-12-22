import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder, rod, sphere } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';

// Phase N8d (batch "elec"): the pieces of electrical power, a cell's EMF and the capacitor as school
// lab kit — the cells in their holders, the electrolytic capacitors, the power resistors and the
// wire-wound resistors on their plug-in bases, the data logger, the two sensors and the stopwatch.
// As the pilot's (props/pilot.ts): each in its item's box — origin at the box's centre, floor at
// −h/2 — with the face a student reads or works at +z, so `fit.yaw` stays 0. The plug-in parts keep
// the circuit bench's base and terminal posts where props/circuit.ts puts them (the posts at ±(w/2 −
// 8 mm), 1 cm in from the front edge: the board's leads and its view rely on that), the + post red at
// −x on a part with a polarity.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** `more`'s pieces added to `into`'s, finish by finish; `into` back. */
function merge(into: Pieces, ...more: Pieces[]): Pieces {
  for (const part of more) {
    for (const [finish, list] of Object.entries(part)) {
      (into[finish as keyof Pieces] ??= []).push(...list);
    }
  }
  return into;
}

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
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

/** Engraved figures facing +z, centred at (x, y), standing `t` out of the plane z. */
const printed = (text: string, height: number, x: number, y: number, z: number, t = 0.0004): G[] =>
  glyphs(text, height, t).map((g) => g.translate(x, y, z));

/** Engraved figures lying face up on the plane y, their top towards −z. */
const printedFlat = (text: string, height: number, x: number, z: number, y: number): G[] =>
  glyphs(text, height, 0.0004).map((g) => g.rotateX(-Math.PI / 2).translate(x, y, z));

// ---- the plug-in base ---------------------------------------------------------------------------

/** The base's thickness and how far in from each end its posts stand (as props/circuit.ts). */
const BASE = 0.012;
const POST_IN = 0.008;

/**
 * The plug-in base every part stands on, and its two terminal posts with their collars: the base a
 * dark moulding a millimetre short of the box's front so a legend can be printed on it, the posts
 * at ±(w/2 − 8 mm), 1 cm in from the front edge; with a polarity (`polar`) the + post (−x) is red and
 * the − post black, else both are bare steel.
 */
function platform(w: number, h: number, d: number, polar: boolean, legend = ''): Pieces {
  const y0 = -h / 2;
  const z = d / 2 - 0.01;
  const shaft = (s: number) =>
    drum(0.0045, 0.0045, y0 + BASE, y0 + BASE + 0.006, 12).translate(s * (w / 2 - POST_IN), 0, z);
  const collar = (s: number) =>
    drum(0.0058, 0.0058, y0 + BASE, y0 + BASE + 0.0016, 16).translate(s * (w / 2 - POST_IN), 0, z);
  const pieces: Pieces = {
    trim: [
      slab(w, d - 0.001, BASE, 0.004, 0.0012).translate(0, y0, -0.0005),
      // The moulding's two ribs along its ends, under the posts.
      ...(polar ? [shaft(1)] : []),
    ],
    steel: [collar(-1), collar(1), ...(polar ? [] : [shaft(-1), shaft(1)])],
    'alarm-red': polar ? [shaft(-1)] : [],
  };
  if (legend) {
    pieces['seat-white'] = printed(legend, 0.007, 0, y0 + BASE / 2, d / 2 - 0.0005);
  }
  return pieces;
}

/** The post's top, where a part's lead is soldered: (side s = −1 the + post, +1 the − post). */
const postTop = (w: number, h: number, d: number, s: number) =>
  v(s * (w / 2 - POST_IN), -h / 2 + BASE + 0.006, d / 2 - 0.01);

/** A coil spring along x between x0 and x1 about (y, z): a helix of wire `wire` thick. */
function springX(x0: number, x1: number, y: number, z: number, radius: number, turns: number): G {
  const steps = Math.round(turns * 10);
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * turns * TAU;
    return v(x0 + ((x1 - x0) * i) / steps, y + radius * Math.cos(t), z + radius * Math.sin(t));
  });
  return tube(points, 0.0005, 5);
}

// ---- the cells [0.105, 0.035 | 0.047, 0.06] -------------------------------------------------------

const CELL_R = 0.0095;
const CELL_HALF = 0.025;
/** Where a cell's end contacts stand beyond its caps (the spring's side, the plate's side). */
const CONTACT = CELL_HALF + 0.0035;

/**
 * One AA-size cell lying along x at (y, z): its wrapper (`body`, the item's colour: a new cell
 * green, a used one brown, the pack's blue), steel caps, a brass + nipple, a label band with a +
 * sign printed on it (a used cell's band dull, its nipple tarnished — no brass). `nipple`: the sign
 * of x its + end is at.
 */
function oneCell(y: number, z: number, nipple: 1 | -1, used: boolean): Pieces {
  // A round solid along x from xa to xb (either order), the radius ra at xa and rb at xb.
  const bar = (ra: number, rb: number, xa: number, xb: number, segments: number) =>
    (xa <= xb ? alongX(ra, rb, xa, xb, segments) : alongX(rb, ra, xb, xa, segments)).translate(
      0,
      y,
      z,
    );
  const cap = (end: number) =>
    bar(CELL_R * 0.97, CELL_R * 0.97, end * CELL_HALF, end * (CELL_HALF - 0.0016), 20);
  const band = alongX(CELL_R + 0.0003, CELL_R + 0.0003, -0.013, 0.007, 28).translate(0, y, z);
  // A + printed on the label's front, flat to the cylinder near its crown.
  const crown = Math.sqrt(CELL_R * CELL_R - 0.003 * 0.003);
  const sign = glyphs('+', 0.006, 0.0004).map((g) => g.translate(-0.003, y, z + crown));
  const pieces: Pieces = {
    body: [alongX(CELL_R, CELL_R, -CELL_HALF + 0.0015, CELL_HALF - 0.0015, 28).translate(0, y, z)],
    steel: [cap(-1), cap(1)],
  };
  // A new cell's label is white with a dark +; a used one's is dull dark with a pale +, and its
  // + nipple is tarnished (not drawn bright brass).
  if (used) {
    pieces.trim = [band];
    pieces['seat-white'] = sign;
  } else {
    pieces['seat-white'] = [band];
    pieces.trim = sign;
    pieces.brass = [bar(0.0036, 0.0036, nipple * CELL_HALF, nipple * (CELL_HALF + 0.0016), 14)];
  }
  return pieces;
}

/**
 * One cell end's contact: at x sign `end`, cell at z, a coil spring (a − end) or a flat plate (a
 * + end), led to the post `post` (−1 the + post, 1 the − post, 0 none: strapped to the next cell).
 */
interface Link {
  readonly z: number;
  readonly end: 1 | -1;
  readonly post: 1 | -1 | 0;
  readonly spring: boolean;
}

/** The contact itself: a spring from the cap to the wall, or a plate against the cap. */
const contact = (end: number, z: number, axis: number, spring: boolean): G =>
  spring
    ? springX(end * (CELL_HALF + 0.0012), end * CONTACT, axis, z, 0.0045, 3)
    : box(0.0008, 0.011, 0.011, end * CONTACT, axis, z);

/**
 * The holder: an end wall at each end up to `wallTop`, saddles under each cell, and at each cell's
 * ends the contact — a plate or a coil spring — joined to the posts by wire (`links`).
 */
function holder(
  size: readonly number[],
  wallTop: number,
  zs: readonly number[],
  links: readonly Link[],
): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const floor = -h / 2 + BASE;
  const axis = floor + 0.0015 + CELL_R;
  const wallH = wallTop - floor;
  const half = Math.max(...zs.map(Math.abs)) + CELL_R + 0.004;
  const steel: G[] = [];
  for (const { z, end, post, spring } of links) {
    steel.push(contact(end, z, axis, spring));
    if (post !== 0)
      steel.push(rod(0.0008, v(end * CONTACT, axis - 0.003, z), postTop(w, h, d, post), 6));
  }
  return {
    trim: [
      ...[-1, 1].map((s) =>
        box(0.003, wallH, 2 * half, s * (CELL_HALF + 0.0045), floor + wallH / 2, 0),
      ),
      ...zs.flatMap((z) =>
        [-1, 1].map((s) => box(0.006, 0.0015, 0.02, s * 0.013, floor + 0.00075, z)),
      ),
    ],
    steel,
  };
}

function cell(size: readonly number[], variant: 'new' | 'used' | 'pack'): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const y0 = -h / 2;
  const axis = y0 + BASE + 0.0015 + CELL_R;
  if (variant !== 'pack') {
    // + at −x (the red post), the spring on the − end at +x (the black post).
    return merge(
      platform(w, h, d, true),
      holder(
        size,
        axis + CELL_R * 0.8,
        [0],
        [
          { z: 0, end: -1, post: -1, spring: false },
          { z: 0, end: 1, post: 1, spring: true },
        ],
      ),
      oneCell(axis, 0, -1, variant === 'used'),
    );
  }
  // The pack: two cells side by side in one holder, in series: the first's + at −x goes to the red
  // post, its − end (+x) is strapped to the second's + end, the second's − end (−x) is led across
  // under the cells to the black post.
  const zs = [-0.0125, 0.0125];
  const pieces = merge(
    platform(w, h, d, true, '3V'),
    holder(size, h / 2 - 0.004, zs, [
      { z: -0.0125, end: -1, post: -1, spring: false }, // the first cell's + to the red post
      { z: -0.0125, end: 1, post: 0, spring: true }, // its − end, strapped across
      { z: 0.0125, end: 1, post: 0, spring: false }, // the second cell's + end, strapped
      { z: 0.0125, end: -1, post: 1, spring: true }, // its − end, led to the black post
    ]),
    oneCell(axis, -0.0125, -1, false),
    oneCell(axis, 0.0125, 1, false),
  );
  // The strap across the +x contacts, and the handle bar over the end walls.
  pieces.steel?.push(box(0.0012, 0.005, 0.0125 * 2 + 0.011, CONTACT + 0.0012, axis - 0.003, 0));
  pieces.trim?.push(box(2 * (CELL_HALF + 0.0045), 0.003, 0.012, 0, h / 2 - 0.0055, 0));
  return pieces;
}

// ---- the electrolytic capacitors [0.105, 0.05, 0.06] ----------------------------------------------

/** The can's radius, and the angle (from +x towards the front, +z) its − stripe is centred at. */
const CAN_R = 0.0152;
const STRIPE_AT = (35 * Math.PI) / 180;

/**
 * An electrolytic capacitor on its base: the can upright (`body`, the sleeve's colour), a crimped
 * steel top with a scored vent, a rubber seat and a wide light stripe down the − side (+x, towards
 * the front) with minus signs on it; two leads from the can's foot to the red + post (−x) and the
 * black − post; the capacitance printed on the base's front.
 */
function capacitor(size: readonly number[], legend: string): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const y0 = -h / 2;
  const foot = y0 + BASE + 0.003;
  const top = h / 2 - 0.004;
  const at = (a: number, r: number) => v(r * Math.cos(a), 0, r * Math.sin(a));
  // A stripe on the sleeve: its radial direction at angle a, so the box's x turns to (cos a, 0, sin a).
  const stripe = box(0.0008, top - foot - 0.008, 0.008, 0, (foot + top) / 2, 0)
    .rotateY(-STRIPE_AT)
    .translate(at(STRIPE_AT, CAN_R + 0.0003).x, 0, at(STRIPE_AT, CAN_R + 0.0003).z);
  // The minus signs on the stripe: flat glyphs turned to face along the stripe's normal.
  const signs = [0.28, 0.5, 0.72].flatMap((share) =>
    glyphs('-', 0.007, 0.0004).map((g) =>
      g
        .rotateY(Math.PI / 2 - STRIPE_AT)
        .translate(
          at(STRIPE_AT, CAN_R + 0.0011).x,
          foot + 0.004 + share * (top - foot - 0.012),
          at(STRIPE_AT, CAN_R + 0.0011).z,
        ),
    ),
  );
  const lead = (s: number) =>
    tube(
      [
        v(s * 0.0045, foot, 0),
        v(s * 0.0045, y0 + BASE + 0.0012, 0.002),
        v(s * 0.02, y0 + BASE + 0.0012, 0.012),
        postTop(w, h, d, s),
      ],
      0.0007,
      6,
    );
  return merge(platform(w, h, d, true, legend), {
    body: [drum(CAN_R, CAN_R, foot + 0.0025, top - 0.002, 32)],
    rubber: [drum(CAN_R * 1.02, CAN_R * 1.02, foot - 0.0008, foot + 0.0025, 32)],
    steel: [
      // the crimped top with its beaded neck, and the vent's score (two shallow grooves)
      drum(CAN_R * 0.98, CAN_R * 1.0, top - 0.002, top, 32),
      lead(-1),
      lead(1),
    ],
    trim: [
      box(CAN_R * 1.4, 0.0006, 0.0011, 0, top + 0.0003, 0),
      box(0.0011, 0.0006, CAN_R * 1.4, 0, top + 0.0003, 0),
    ],
    'seat-white': [stripe, ...signs],
  });
}

/** The capacitor's can top as `capacitor` draws it (item frame): where its vent is (m). */
export const capacitorTop = (size: readonly number[]): number => (size[1] ?? 0) / 2 - 0.004;
export const CAPACITOR_CAN_R = CAN_R;

/** An open tube's inside: the faces turned inwards (seen from within), lit from inside. */
function inward(g: G): G {
  g.scale(-1, 1, 1);
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

/**
 * One of the vent's four petals torn open (owner's request 2026-12-11): the quarter of the can's
 * top between two score lines, folded up and back about the chord across its foot by `fold` rad,
 * its middle towards angle `toward` round the can; `r` the top's radius, `y` its height.
 */
function petal(r: number, y: number, toward: number, fold: number): G {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, r, -Math.PI / 4, Math.PI / 4, false);
  shape.lineTo(0, 0);
  const hinge = r * Math.SQRT1_2;
  return new THREE.ExtrudeGeometry(shape, { depth: 0.0004, bevelEnabled: false, curveSegments: 6 })
    .rotateX(-Math.PI / 2)
    .translate(-hinge, 0, 0)
    .rotateZ(-fold)
    .translate(hinge, y, 0)
    .rotateY(-toward);
}

/**
 * What is left of an electrolytic capacitor that burst (owner's request 2026-12-11): its base,
 * leads and rubber seat as they were; the PVC sleeve shrunk back by the heat off the can's top, a
 * few strips of it peeled loose; the aluminium can bare there, its scored top torn open along the
 * score into four petals folded back; inside, the wound paper and foil pushed up out of the can,
 * its core charred, a few foil ends sticking out; the can sooty inside.
 */
export function capacitorRemains(size: readonly number[], legend: string): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const y0 = -h / 2;
  const foot = y0 + BASE + 0.003;
  const top = capacitorTop(size);
  const shrunk = top - 0.0075;
  const lead = (s: number) =>
    tube(
      [
        v(s * 0.0045, foot, 0),
        v(s * 0.0045, y0 + BASE + 0.0012, 0.002),
        v(s * 0.02, y0 + BASE + 0.0012, 0.012),
        postTop(w, h, d, s),
      ],
      0.0007,
      6,
    );
  const r = CAN_R * 0.97;
  // The sleeve's loose strips, curled out from where it shrank back.
  const flaps = [0.4, 2.3, 4.1].map((a, i) =>
    box(0.009, 0.013 + 0.003 * i, 0.0005, 0, 0.0065, 0)
      .translate(0, 0, 0)
      .rotateX(0.55 + 0.25 * i)
      .translate(0, shrunk - 0.001, CAN_R + 0.0004)
      .rotateY(Math.PI / 2 - a),
  );
  // Foil ends pushed up out of the winding.
  const foil = [0.7, 2.6, 4.4, 5.6].map((a, i) =>
    box(0.0045, 0.006 + 0.002 * (i % 2), 0.0003, 0, 0.003, 0)
      .rotateX(0.35 + 0.2 * i)
      .rotateY(a)
      .translate(Math.cos(a) * r * 0.45, top - 0.001, Math.sin(a) * r * 0.45),
  );
  const rim = new THREE.RingGeometry(r * 0.72, CAN_R, 32, 1).rotateX(-Math.PI / 2);
  rim.translate(0, top + 0.00005, 0);
  return merge(platform(w, h, d, true, legend), {
    body: [drum(CAN_R, CAN_R, foot + 0.0025, shrunk, 32), ...flaps],
    rubber: [drum(CAN_R * 1.02, CAN_R * 1.02, foot - 0.0008, foot + 0.0025, 32)],
    aluminium: [
      new THREE.CylinderGeometry(CAN_R * 0.995, CAN_R * 0.995, top - shrunk, 32, 1, true).translate(
        0,
        (top + shrunk) / 2,
        0,
      ),
      rim,
      ...[0, 1, 2, 3].map((k) =>
        petal(r, top, Math.PI / 4 + (k * Math.PI) / 2, 2.05 + 0.25 * Math.sin(k * 2.1)),
      ),
      ...foil,
    ],
    steel: [lead(-1), lead(1)],
    // The can's inside wall, sooty, and the winding's charred core.
    trim: [
      inward(
        new THREE.CylinderGeometry(CAN_R * 0.985, CAN_R * 0.985, 0.012, 32, 1, true).translate(
          0,
          top - 0.006,
          0,
        ),
      ),
      drum(r * 0.5, r * 0.42, top + 0.0012, top + 0.0022, 20),
      // Soot blown over the can's shoulder round the torn top.
      new THREE.CylinderGeometry(CAN_R * 1.006, CAN_R * 1.006, 0.004, 32, 1, true).translate(
        0,
        top - 0.002,
        0,
      ),
    ],
    // The paper separators and foils, wound, pushed up out of the can.
    'wood-light': [drum(r * 0.86, r * 0.8, top - 0.01, top + 0.0014, 32)],
  });
}

// ---- the power resistors [0.105, 0.035, 0.06] -----------------------------------------------------

/** An Ω sign: a ring open at the foot with two feet, `height` tall, in the plane z, standing t out. */
function omega(height: number, x: number, y: number, z: number, t = 0.0004): G[] {
  const r = height * 0.32;
  const open = 1.15; // the arc's span left open at the foot, in radians
  const start = -Math.PI / 2 + open / 2;
  const arcSpan = TAU - open;
  const ring = new THREE.TorusGeometry(r, height * 0.07, 4, 16, arcSpan)
    .rotateZ(start)
    .scale(1, 1, t / (height * 0.14))
    .translate(x, y + height * 0.12, z + t / 2);
  // The ring's two ends, at the foot, each with a short horizontal foot running outwards.
  const endY = y + height * 0.12 - r * Math.cos(open / 2);
  const feet = [-1, 1].map((s) =>
    box(
      height * 0.3,
      height * 0.14,
      t,
      x + s * (r * Math.sin(open / 2) + height * 0.1),
      endY,
      z + t / 2,
    ),
  );
  return [ring, ...feet];
}

/**
 * An aluminium-clad wire-wound power resistor on its base: the finned housing on a flange with four
 * screws (`body`, the item's aluminium), white ceramic end caps, a lug each end led to the posts, the
 * value printed on its front (digits and an Ω).
 */
function powerResistor(size: readonly number[], digits: string): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const y0 = -h / 2 + BASE;
  const length = 0.056;
  const flange = y0 + 0.002;
  const housingTop = flange + 0.016;
  const lug = (s: number) =>
    rod(0.0009, v(s * (length / 2 + 0.003), flange + 0.009, 0), postTop(w, h, d, s), 6);
  const front = 0.015;
  const text = glyphs(digits, 0.0075, 0.0004).map((g) => g.translate(-0.006, y0 + 0.011, front));
  return merge(platform(w, h, d, false), {
    body: [
      slab(length, 0.03, 0.016, 0.003, 0.0012).translate(0, flange, 0),
      // five fins along the top
      ...Array.from({ length: 5 }, (_, i) =>
        box(length - 0.008, 0.0015, 0.0018, 0, housingTop + 0.00075, (i - 2) * 0.0058),
      ),
      box(0.07, 0.002, 0.046, 0, y0 + 0.001, 0),
    ],
    'seat-white': [-1, 1]
      .map((s) => box(0.006, 0.012, 0.022, s * (length / 2 + 0.003), flange + 0.009, 0))
      .flat(),
    steel: [
      lug(-1),
      lug(1),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) =>
          drum(0.0026, 0.0026, y0 + 0.002, y0 + 0.0034, 8).translate(sx * 0.031, 0, sz * 0.02),
        ),
      ),
    ],
    trim: [...text, ...omega(0.0075, 0.009, y0 + 0.0115, front)],
  });
}

// ---- the wire-wound resistors from the resistor box [0.105, 0.035, 0.06] ---------------------------

/** Colour bands: red, yellow, violet by finish. */
const BAND = {
  red: 'alarm-red',
  yellow: 'hazard-yellow',
  violet: 'tile-f',
  gold: 'brass',
} as const;

/**
 * A wire-wound resistor on its base: a ceramic body (`body`, the item's colour) with steel end caps,
 * the winding as fine rings, a three-band colour code and a gold tolerance band, a lead each end to
 * the posts.
 */
function wireWound(size: readonly number[], bands: readonly (keyof typeof BAND)[]): Pieces {
  const [w = 0, h = 0, d = 0] = size;
  const r = 0.0098;
  const y = -h / 2 + BASE + 0.0015 + r;
  const half = 0.0235;
  const pieces: Pieces = merge(platform(w, h, d, false), {
    body: [alongX(r, r, -half, half, 24).translate(0, y, 0)],
    steel: [
      // the end caps and a lead from each to its post
      ...[-1, 1].map((s) =>
        alongX(
          r * 1.04,
          r * 1.04,
          Math.min(s * half, s * (half + 0.004)),
          Math.max(s * half, s * (half + 0.004)),
          20,
        ).translate(0, y, 0),
      ),
      ...[-1, 1].map((s) => rod(0.0009, v(s * (half + 0.004), y, 0), postTop(w, h, d, s), 6)),
      // the winding, seen through the glaze: eight turns between the bands
      ...Array.from({ length: 8 }, (_, i) =>
        new THREE.TorusGeometry(r + 0.0002, 0.00035, 4, 16)
          .rotateY(Math.PI / 2)
          .translate(-0.003 + i * 0.0025, y, 0),
      ),
    ],
  });
  // The code from the − end: three bands 6.5 mm apart, the gold tolerance band at the other end.
  bands.forEach((band, i) => {
    const x0 = i < 3 ? -0.0215 + i * 0.0065 : 0.0185;
    (pieces[BAND[band]] ??= []).push(
      alongX(r + 0.0004, r + 0.0004, x0, x0 + 0.0035, 20).translate(0, y, 0),
    );
  });
  return pieces;
}

// ---- the data logger [0.16, 0.05, 0.11] -----------------------------------------------------------

/**
 * A data logger: a moulded case on four feet with vents on top; on its brushed front panel (+z) the
 * display window with its figures, three sensor inputs (1, 2, 3) with their collars, the range knob
 * with its pointer and scale ticks, the record button and its lamp.
 */
function dataLogger([w = 0, h = 0, d = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const feet = 0.004;
  const caseH = 0.042;
  const caseTop = y0 + feet + caseH;
  // The case stands back from the box's front so the knob and the sockets stay inside the box.
  const front = d / 2 - 0.012;
  const panelY = y0 + feet + caseH / 2;
  const socketY = panelY - 0.011;
  const socketX = [-0.05, -0.034, -0.018];
  const knob = { x: 0.053, y: panelY + 0.002 };
  return {
    body: [
      slab(w - 0.004, front + d / 2 - 0.004, caseH, 0.008, 0.002).translate(
        0,
        y0 + feet,
        (front - d / 2 + 0.004) / 2,
      ),
    ],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.006, 0.006, y0, y0 + feet, 12).translate(sx * (w / 2 - 0.016), 0, sz * 0.036),
      ),
    ),
    aluminium: [box(w - 0.016, caseH - 0.008, 0.0012, 0, panelY, front + 0.0006)],
    'display-dark': [
      box(0.056, 0.016, 0.0008, -0.036, panelY + 0.007, front + 0.0016),
      ...socketX.map((x) =>
        alongZ(0.0026, 0.0026, front + 0.0012, front + 0.0042, 10).translate(x, socketY, 0),
      ),
    ],
    // The reading, 000, in figures on the window.
    'dial-white': [
      ...glyphs('000', 0.011, 0.0004).map((g) =>
        g.translate(-0.036, panelY + 0.007, front + 0.0022),
      ),
      // and the scale's ticks round the knob, 240° of them
      ...Array.from({ length: 7 }, (_, i) => {
        const a = ((210 - i * 40) * Math.PI) / 180;
        return box(0.0009, 0.0028, 0.0004)
          .rotateZ(a - Math.PI / 2)
          .translate(knob.x + 0.0125 * Math.cos(a), knob.y + 0.0125 * Math.sin(a), front + 0.0014);
      }),
    ],
    steel: socketX.map((x) =>
      alongZ(0.0046, 0.0046, front + 0.0012, front + 0.0036, 16).translate(x, socketY, 0),
    ),
    trim: [
      // the range knob: a round cap with a skirt
      alongZ(0.0086, 0.008, front + 0.0012, front + 0.0092, 28).translate(knob.x, knob.y, 0),
      // the vents along the top
      ...Array.from({ length: 8 }, (_, i) =>
        box(0.05, 0.0006, 0.0034, -0.03, caseTop + 0.0003, -0.034 + i * 0.0085),
      ),
    ],
    'seat-white': [
      // the knob's pointer, and the figures 1, 2, 3 above the inputs
      box(0.0012, 0.0062, 0.0006, knob.x, knob.y + 0.0036, front + 0.0095),
      ...socketX.flatMap((x, i) =>
        printed(String(i + 1), 0.0045, x, socketY + 0.0085, front + 0.0012, 0.0003),
      ),
    ],
    'alarm-red': [
      alongZ(0.0042, 0.0042, front + 0.0012, front + 0.0048, 18).translate(0.028, socketY, 0),
    ],
    'led-red': [sphere(0.0022, 0.04, socketY + 0.0003, front + 0.0014, 10)],
  };
}

// ---- the voltage sensor [0.05, 0.025, 0.07] -------------------------------------------------------

/**
 * A voltage sensor: a small moulded box at the back, a V printed on its top, its two leads — red at
 * −x, black at +x — leaving the front (+z) and lying on the bench, each ending in a crocodile clip
 * (insulated handle, steel jaws); a strain-relieved cable stub at the back for the logger's plug.
 */
function voltageSensor([w = 0, h = 0, d = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const boxH = 0.019;
  const top = y0 + boxH;
  const frontZ = 0.003;
  const lead = (s: number) =>
    tube(
      [
        v(s * 0.012, y0 + 0.011, frontZ - 0.001),
        v(s * 0.014, y0 + 0.005, frontZ + 0.006),
        v(s * 0.0185, y0 + 0.0016, frontZ + 0.013),
        v(s * 0.0205, y0 + 0.0016, frontZ + 0.02),
      ],
      0.0016,
      6,
    );
  const clip = (s: number) => {
    const x = s * 0.0205;
    const z0 = frontZ + 0.02;
    return {
      handle: alongZ(0.0032, 0.0028, z0, z0 + 0.0075, 14).translate(x, y0 + 0.0032, 0),
      // two jaws, one above the other, a gap between them
      jaws: [-1, 1].map((j) =>
        box(0.0014, 0.0012, 0.004, x, y0 + 0.0032 + j * 0.0014, z0 + 0.0075 + 0.002),
      ),
    };
  };
  const red = clip(-1);
  const black = clip(1);
  const relief = alongZ(0.0035, 0.0035, -d / 2, -d / 2 + 0.006, 12).translate(0, y0 + 0.01, 0);
  return {
    body: [slab(w - 0.006, 0.034, boxH, 0.004, 0.0012).translate(0, y0, -0.012)],
    trim: [lead(1), black.handle, relief, ...printedFlat('V', 0.011, 0, -0.019, top + 0.0006)],
    'alarm-red': [lead(-1), red.handle],
    steel: [...red.jaws, ...black.jaws],
    'seat-white': [box(0.024, 0.0006, 0.018, 0, top + 0.0003, -0.019)],
  };
}

// ---- the current sensor [0.06, 0.04, 0.08] ---------------------------------------------------------

/**
 * A current sensor: a moulded case at the back with two 4 mm terminals on its front face (+z) —
 * red + at −x, black − at +x — an A and a + printed there, an arrow on top along the positive
 * current (from + to −); a strain-relieved cable stub at the back for the logger's plug.
 */
function currentSensor([w = 0, h = 0, d = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const caseH = 0.028;
  const top = y0 + caseH;
  const front = 0.012; // the case's front face (its slab runs from z = −0.038)
  const terminalY = y0 + 0.011;
  const terminal = (s: number) =>
    alongZ(0.0047, 0.0047, front, front + 0.0042, 16).translate(s * 0.018, terminalY, 0);
  // The arrow along the positive current, + (−x) to − (+x), on the case's top.
  const arrowY = top + 0.0006;
  const arrowZ = -0.013;
  const head = (s: number) =>
    box(0.009, 0.0012, 0.0026)
      .rotateY(s * 0.6)
      .translate(0.0088, arrowY, arrowZ + s * 0.0025);
  return {
    body: [slab(w - 0.004, 0.05, caseH, 0.005, 0.0015).translate(0, y0, -0.013)],
    trim: [
      terminal(1),
      alongZ(0.0037, 0.0037, -d / 2, -d / 2 + 0.004, 12).translate(0, y0 + 0.014, 0),
      box(0.025, 0.0012, 0.0035, 0, arrowY, arrowZ),
      head(1),
      head(-1),
    ],
    'alarm-red': [terminal(-1)],
    'display-dark': [-1, 1].map((s) =>
      alongZ(0.0021, 0.0021, front + 0.003, front + 0.0046, 10).translate(s * 0.018, terminalY, 0),
    ),
    'seat-white': [
      ...printed('A', 0.011, 0, y0 + 0.0195, front),
      ...printed('+', 0.006, -0.018, terminalY + 0.0095, front, 0.0003),
    ],
  };
}

// ---- the stopwatch [0.06, 0.018, 0.075] ------------------------------------------------------------

/**
 * A digital stopwatch lying flat: a round case with a steel bezel and a clear glass, the dark face
 * with its four figures facing up (their top towards −z, the student at +z reads them upright), the
 * crown button at the back (−z) with a start/stop and a lap button each side of it.
 */
function stopwatch([, h = 0, d = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const r = 0.0285;
  const cz = d / 2 - r - 0.0015; // the case's centre in z: its front just inside the box
  const caseTop = y0 + 0.0145;
  const crown = (len: number, rad: number, z0: number) => alongZ(rad, rad, z0, z0 + len, 14);
  // A button on the case's rim, `s` (−1, 1) of the way round from the crown's direction (−z).
  const button = (s: number) => {
    const a = s * 0.7;
    const at = (k: number) => v(Math.sin(a) * k, y0 + 0.008, cz - Math.cos(a) * k);
    return rod(0.0032, at(r * 0.92), at(r * 1.1), 10);
  };
  const face = caseTop + 0.0012;
  return {
    body: [drum(r, r, y0, caseTop, 40).translate(0, 0, cz)],
    steel: [
      drum(r, r, caseTop, caseTop + 0.0018, 40).translate(0, 0, cz),
      crown(0.0075, 0.0034, cz - r - 0.0075).translate(0, y0 + 0.008, 0),
      ...[-1, 1].map(button),
    ],
    'alarm-red': [crown(0.0045, 0.0062, cz - r - 0.0125).translate(0, y0 + 0.008, 0)],
    acrylic: [drum(r * 0.88, r * 0.88, caseTop + 0.0018, caseTop + 0.0024, 40).translate(0, 0, cz)],
    'display-dark': [drum(r * 0.84, r * 0.84, caseTop, face, 40).translate(0, 0, cz)],
    // The reading, 0000, and a ring of twelve ticks round the face.
    'dial-white': [
      ...printedFlat('0000', 0.0095, 0, cz + 0.004, face),
      ...Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * TAU;
        return box(0.0008, 0.0004, 0.0025)
          .rotateY(Math.PI / 2 - a)
          .translate(0.0205 * Math.cos(a), face + 0.0002, cz + 0.0205 * Math.sin(a));
      }),
    ],
  };
}

// ---- the registry ------------------------------------------------------------------------------

export const ELEC_PROPS = {
  'elec-cell-new': sized([0.105, 0.035, 0.06], (s) => cell(s, 'new')),
  'elec-cell-used': sized([0.105, 0.035, 0.06], (s) => cell(s, 'used')),
  'elec-cell-pack': sized([0.105, 0.047, 0.06], (s) => cell(s, 'pack')),
  'elec-capacitor-470': sized([0.105, 0.05, 0.06], (s) => capacitor(s, '470')),
  'elec-capacitor-1000': sized([0.105, 0.05, 0.06], (s) => capacitor(s, '1000')),
  'elec-capacitor-2200': sized([0.105, 0.05, 0.06], (s) => capacitor(s, '2200')),
  'elec-power-resistor-10': sized([0.105, 0.035, 0.06], (s) => powerResistor(s, '10')),
  'elec-power-resistor-20': sized([0.105, 0.035, 0.06], (s) => powerResistor(s, '20')),
  'elec-resistor-2k2': sized([0.105, 0.035, 0.06], (s) =>
    wireWound(s, ['red', 'red', 'red', 'gold']),
  ),
  'elec-resistor-4k7': sized([0.105, 0.035, 0.06], (s) =>
    wireWound(s, ['yellow', 'violet', 'red', 'gold']),
  ),
  'elec-data-logger': sized([0.16, 0.05, 0.11], dataLogger),
  'elec-voltage-sensor': sized([0.05, 0.025, 0.07], voltageSensor),
  'elec-current-sensor': sized([0.06, 0.04, 0.08], currentSensor),
  'elec-stopwatch': sized([0.06, 0.018, 0.075], stopwatch),
} satisfies Partial<Record<Prop, PropBuilder>>;

/**
 * What is left of a burst electrolytic capacitor (`capacitorRemains`) for its prop `prop` at its
 * item's `size`, or null for a prop that is not one: drawn in its stead by the circuit view (on a
 * board) and the world (taken off), never registered as a prop of its own.
 */
export function capacitorRemainsParts(
  prop: string,
  size: readonly number[],
): ReturnType<PropBuilder> | null {
  const legend = /^elec-capacitor-(\d+)$/.exec(prop)?.[1];
  return legend ? sized([0.105, 0.05, 0.06], (s) => capacitorRemains(s, legend))(size) : null;
}
