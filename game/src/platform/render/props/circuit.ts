import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { loft } from '../assembly';
import type { Finish } from '../palette';
import { box, drum, part, type PropBuilder, type PropPart, rod, sphere } from './parts';
import { alongZ, glyphs } from './pilot';
import { REAGENT_PROPS } from './reagent';

// The circuit bench's plug-in parts (Phase E-1): a module on a dark base, its two terminals at
// its ends (x ±), its `a` (+) end at −x — red on a part with a polarity. Drawn in the item's box
// [w, h, d] (x along the edge it plugs into, front +z, floor at −h/2). A switch and a rheostat
// come in variants for the board (`switchParts`, `rheostatParts`): what a mounted one shows.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The plug-in base's thickness. */
export const BASE = 0.012;
/** How far in from each end a terminal post stands. */
const POST_IN = 0.008;

/** The length every part is drawn at; an item's own length scales it uniformly. */
const NOMINAL = 0.09;

/** A part drawn at the nominal length, then scaled uniformly to the item's size. */
function uniform<A extends unknown[]>(
  build: (size: readonly number[], ...args: A) => PropPart[],
): (size: readonly number[], ...args: A) => PropPart[] {
  return (size, ...args) => {
    const k = (size[0] ?? NOMINAL) / NOMINAL;
    const parts = build(
      size.map((x) => x / k),
      ...args,
    );
    for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/** The pieces of one part by finish, merged one part per finish. */
function parts(pieces: Partial<Record<Finish | 'body', G[]>>): PropPart[] {
  return Object.entries(pieces)
    .filter(([, list]) => list.length > 0)
    .map(([finish, list]) => part(finish as Finish | 'body', finish !== 'glass', list));
}

/** The base under every part, and its two terminal posts (the + one red when it has a polarity). */
function base([w = 0, h = 0, d = 0]: readonly number[]) {
  const bottom = -h / 2;
  const post = (s: number) =>
    drum(0.0045, 0.0045, bottom + BASE, bottom + BASE + 0.006, 12).translate(
      s * (w / 2 - POST_IN),
      0,
      d / 2 - 0.01,
    );
  return { base: box(w, BASE, d, 0, bottom + BASE / 2, 0), plus: post(-1), minus: post(1) };
}

const resistor: PropBuilder = uniform((size) => {
  const [w = 0, h = 0] = size;
  const b = base(size);
  const y = -h / 2 + BASE + 0.008;
  const lead = w / 2 - POST_IN;
  return parts({
    body: [
      drum(0.007, 0.007, -0.02, 0.02, 16)
        .rotateZ(Math.PI / 2)
        .translate(0, y, 0),
    ],
    trim: [b.base],
    steel: [b.plus, b.minus, rod(0.0012, v(-lead, y, 0), v(lead, y, 0), 6)],
  });
});

const lamp: PropBuilder = uniform((size) => {
  const [, h = 0] = size;
  const b = base(size);
  const bottom = -h / 2 + BASE;
  return parts({
    body: [drum(0.013, 0.012, bottom, bottom + 0.018, 16)],
    trim: [b.base],
    steel: [b.plus, b.minus, drum(0.009, 0.009, bottom + 0.018, bottom + 0.024, 16)],
    glass: [sphere(0.018, 0, bottom + 0.04, 0, 16)],
  });
});

/** A knife switch, its blade closed onto its far contact or swung up open. */
export const switchParts = uniform((size: readonly number[], closed: boolean): PropPart[] => {
  const [w = 0, h = 0] = size;
  const b = base(size);
  const bottom = -h / 2 + BASE;
  const pivot = v(-w / 2 + 0.016, bottom + 0.012, 0);
  const angle = closed ? 0 : 0.4;
  const tip = v(pivot.x + 0.05 * Math.cos(angle), pivot.y + 0.05 * Math.sin(angle), 0);
  return parts({
    body: [b.base],
    steel: [
      b.plus,
      b.minus,
      box(0.008, 0.012, 0.016, pivot.x, bottom + 0.006, 0),
      box(0.008, 0.012, 0.016, w / 2 - 0.02, bottom + 0.006, 0),
      rod(0.0025, pivot, tip, 6),
    ],
    trim: [sphere(0.005, tip.x, tip.y, 0, 8)],
  });
});

const knifeSwitch: PropBuilder = (size) => switchParts(size, false);

const cell: PropBuilder = uniform((size) => {
  const [w = 0, h = 0, d = 0] = size;
  const b = base(size);
  const r = Math.min((h - BASE) / 2, d / 2) - 0.001;
  const y = -h / 2 + BASE + r;
  const length = w - 2 * POST_IN - 0.01;
  return parts({
    body: [
      drum(r, r, -length / 2, length / 2, 20)
        .rotateZ(Math.PI / 2)
        .translate(0, y, 0),
    ],
    trim: [b.base, b.minus],
    'alarm-red': [
      b.plus,
      drum(r * 0.45, r * 0.45, 0, 0.003, 12)
        .rotateZ(Math.PI / 2)
        .translate(-length / 2 - 0.0015, y, 0),
    ],
  });
});

/** A digital meter: its housing, the dark window its reading shows in, red + and black − posts. */
const meter: PropBuilder = uniform((size) => {
  const [w = 0, h = 0, d = 0] = size;
  const b = base(size);
  const bottom = -h / 2 + BASE;
  const housing = h - BASE - 0.001;
  return parts({
    body: [box(w - 0.03, housing, d - 0.006, 0, bottom + housing / 2, -0.003)],
    trim: [b.base, b.minus, box(w - 0.04, 0.001, d - 0.02, 0, h / 2 - 0.0005, -0.003)],
    'alarm-red': [b.plus],
  });
});

/** A slide rheostat: its wound drum, the slider's bar and (unless the board poses it) its knob. */
export const rheostatParts = uniform((size: readonly number[], knob: boolean): PropPart[] => {
  const [w = 0, h = 0] = size;
  const b = base(size);
  const bottom = -h / 2 + BASE;
  const length = w - 2 * POST_IN - 0.012;
  const bar = h / 2 - 0.004;
  return parts({
    body: [
      drum(0.009, 0.009, -length / 2, length / 2, 16)
        .rotateZ(Math.PI / 2)
        .translate(0, bottom + 0.01, -0.006),
    ],
    trim: [b.base, ...(knob ? [rheostatKnob([NOMINAL, h], 1)] : [])],
    steel: [
      b.plus,
      b.minus,
      rod(0.002, v(-length / 2, bar, 0.012), v(length / 2, bar, 0.012), 6),
      box(0.004, h / 2 - bottom, 0.004, -length / 2, (bottom + h / 2) / 2, 0.012),
      box(0.004, h / 2 - bottom, 0.004, length / 2, (bottom + h / 2) / 2, 0.012),
    ],
  });
});

/** The rheostat's slider knob at `share` of its track (0: one end, 1: the other). */
export function rheostatKnob(size: readonly number[], share: number): G {
  const k = (size[0] ?? NOMINAL) / NOMINAL;
  const h = (size[1] ?? 0) / k;
  const length = NOMINAL - 2 * POST_IN - 0.012;
  return box(
    0.01,
    0.008,
    0.014,
    -length / 2 + 0.005 + share * (length - 0.01),
    h / 2 - 0.0045,
    0.006,
  ).scale(k, k, k);
}

const rheostat: PropBuilder = (size) => rheostatParts(size, true);

const fuse: PropBuilder = uniform((size) => {
  const [, h = 0] = size;
  const b = base(size);
  const y = -h / 2 + BASE + 0.008;
  return parts({
    body: [b.base],
    steel: [
      b.plus,
      b.minus,
      box(0.006, 0.014, 0.012, -0.02, -h / 2 + BASE + 0.006, 0),
      box(0.006, 0.014, 0.012, 0.02, -h / 2 + BASE + 0.006, 0),
      drum(0.0055, 0.0055, -0.024, -0.016, 12)
        .rotateZ(Math.PI / 2)
        .translate(0, y, 0),
      drum(0.0055, 0.0055, 0.016, 0.024, 12)
        .rotateZ(Math.PI / 2)
        .translate(0, y, 0),
      rod(0.0006, v(-0.016, y, 0), v(0.016, y, 0), 4),
    ],
    glass: [
      drum(0.005, 0.005, -0.016, 0.016, 12)
        .rotateZ(Math.PI / 2)
        .translate(0, y, 0),
    ],
  });
});

/**
 * An electrolytic capacitor (Phase N4): its can upright on the base, the sleeve's stripe on the −
 * side, a red + post.
 */
const capacitor: PropBuilder = uniform((size) => {
  const [, h = 0, d = 0] = size;
  const b = base(size);
  const bottom = -h / 2 + BASE;
  const r = Math.min(d / 2 - 0.004, 0.016);
  const top = h / 2 - 0.002;
  return parts({
    body: [drum(r, r, bottom, top, 20)],
    trim: [
      b.base,
      b.minus,
      box(0.004, top - bottom - 0.004, 0.006, r * 0.75, (bottom + top) / 2, r * 0.6),
    ],
    steel: [drum(r * 0.92, r * 0.92, top, top + 0.0015, 20)],
    'alarm-red': [b.plus],
  });
});

// ---- Phase N8b: moving-coil meters with a dial (ohms-law's ammeter and voltmeter) -------------

/** A dial's scale: 30 divisions over a 90° arc, the needle's stops half a division beyond each end. */
export const DIAL = {
  divisions: 30,
  /** Half the arc (rad): 0 at the left end, full scale at the right. */
  half: Math.PI / 4,
  /** How far past either end (a share of full scale) the needle's stops let it go. */
  stop: 0.5 / 30,
} as const;

/**
 * The needle's turn (rad, about the dial's normal, positive towards its 0 end) for a reading that
 * is `share` of full scale: pinned against its stop below 0 (a reversed meter) or above full scale.
 */
export function dialAngle(share: number): number {
  const s = Number.isFinite(share) ? Math.min(1 + DIAL.stop, Math.max(-DIAL.stop, share)) : 0;
  return DIAL.half - 2 * DIAL.half * s;
}

/**
 * The meter's sloping face at its nominal size: a wedge housing whose face rises from its front's
 * top edge (z `FACE.z`, y `FACE.y` above the base) back up at `FACE.tilt` (rad about x: the
 * dial's y runs up the slope, its z out of it); the needle's pivot `FACE.pivot` up the slope.
 */
const FACE = {
  z: 0.0237,
  rise: 0.008,
  length: 0.04,
  tilt: -Math.atan2(0.032, 0.024),
  pivot: 0.006,
};
/** The scale's radius on the dial, its ticks and figures inside it. */
const SCALE_R = 0.027;

/** Where the needle turns, in the meter's frame at `size` (its pivot), and the face's tilt. */
export function dialPivot(size: readonly number[]): {
  x: number;
  y: number;
  z: number;
  tilt: number;
} {
  const k = (size[0] ?? NOMINAL) / NOMINAL;
  const h = (size[1] ?? 0) / k;
  const base = -h / 2 + BASE;
  const [c, s] = [Math.cos(FACE.tilt), Math.sin(FACE.tilt)];
  return {
    x: 0,
    y: (base + FACE.rise + c * FACE.pivot) * k,
    z: (FACE.z + s * FACE.pivot) * k,
    tilt: FACE.tilt,
  };
}

/** The needle in its pivot's frame (pointing up the dial, +y; its face +z) at `size`. */
export function dialNeedle(size: readonly number[]): G {
  const k = (size[0] ?? NOMINAL) / NOMINAL;
  const needle = part('trim', false, [
    box(0.0006, 0.026, 0.0003, 0, 0.01, 0.0019),
    box(0.0022, 0.004, 0.0004, 0, -0.0035, 0.0019),
    drum(0.0016, 0.0016, 0.0008, 0.0024, 12).rotateX(Math.PI / 2),
  ]).geometry;
  return needle.scale(k, k, k);
}

/**
 * A moving-coil meter on a plug-in base: a light grey wedge housing between the red + and black
 * − posts, its face sloping up towards the board's front (+z); on it the dial card with 30
 * divisions over 90° (long every 5, longest every 10, `figures` at every 10th), the unit, the
 * glass, and (`needle`: a loose meter's, resting at 0) the needle; the zero screw on the front
 * below the dial. Board views turn their own needle (`dialNeedle`, `dialPivot`).
 */
export const dialMeterParts = uniform(
  (size: readonly number[], figures: readonly string[], unit: string, needle: boolean) => {
    const [, h = 0] = size;
    const b = base(size);
    const bottom = -h / 2 + BASE;
    const top = h / 2 - 0.0005;
    // The housing's section ([z, y]): back bottom, back top, the face's top and bottom edges,
    // front bottom — tall at the back, the face sloping down to the front; lofted across x.
    const housing = loftSection(
      [
        [-FACE.z, bottom],
        [-FACE.z, top],
        [FACE.z - 0.032, top],
        [FACE.z, bottom + FACE.rise],
        [FACE.z, bottom],
      ],
      0.03,
    );
    // The dial's pieces in the face's frame (x across, y up the slope, z out of it), then laid on it.
    const onFace = (g: G) => g.rotateX(FACE.tilt).translate(0, bottom + FACE.rise, FACE.z);
    const p = FACE.pivot;
    const ticks: G[] = [];
    for (let i = 0; i <= DIAL.divisions; i++) {
      const phi = DIAL.half - (2 * DIAL.half * i) / DIAL.divisions;
      const length = i % 10 === 0 ? 0.0055 : i % 5 === 0 ? 0.0042 : 0.0028;
      const r = SCALE_R - length / 2;
      ticks.push(
        onFace(
          box(i % 5 === 0 ? 0.0006 : 0.00045, length, 0.0003)
            .rotateZ(phi)
            .translate(-Math.sin(phi) * r, p + Math.cos(phi) * r, 0.00095),
        ),
      );
    }
    figures.forEach((text, n) => {
      const phi = DIAL.half - (2 * DIAL.half * n) / Math.max(1, figures.length - 1);
      const r = SCALE_R - 0.0098;
      for (const g of glyphs(text, 0.0042, 0.0003))
        ticks.push(onFace(g.translate(-Math.sin(phi) * r, p + Math.cos(phi) * r, 0.0008)));
    });
    for (const g of glyphs(unit, 0.0055, 0.0003))
      ticks.push(onFace(g.translate(0, p + 0.0095, 0.0008)));
    ticks.push(
      onFace(
        new THREE.TorusGeometry(SCALE_R, 0.00022, 3, 30, 2 * DIAL.half)
          .rotateZ(Math.PI / 2 - DIAL.half)
          .translate(0, p, 0.001),
      ),
    );
    const pieces: Partial<Record<Finish | 'body', G[]>> = {
      body: [housing],
      'dial-white': [onFace(box(0.054, 0.034, 0.0008, 0, 0.0205, 0.0004))],
      trim: [b.base, b.minus, ...ticks],
      steel: [alongZ(0.0028, 0.0028, FACE.z, FACE.z + 0.001, 16).translate(0, bottom + 0.004, 0)],
      'alarm-red': [b.plus],
      glass: [onFace(box(0.056, 0.033, 0.0005, 0, 0.0195, 0.0028))],
    };
    pieces.trim?.push(box(0.0042, 0.0006, 0.0004, 0, bottom + 0.004, FACE.z + 0.0012));
    if (needle) {
      const rest = dialNeedle([NOMINAL, h]).rotateZ(dialAngle(0));
      pieces.trim?.push(
        rest
          .rotateX(FACE.tilt)
          .translate(
            0,
            bottom + FACE.rise + Math.cos(FACE.tilt) * p,
            FACE.z + Math.sin(FACE.tilt) * p,
          ),
      );
    }
    return parts(pieces);
  },
);

/** A prism across x (`width`) of the convex `section` of [z, y] points, counter-clockwise seen from −x. */
function loftSection(section: readonly (readonly [number, number])[], width: number): G {
  const outline = section.map(([z, y]) => new THREE.Vector2(-z, y));
  return loft(
    () => outline,
    [
      [0, -width / 2],
      [0, width / 2],
    ],
  ).rotateY(Math.PI / 2);
}

/** The dial meters' scales by prop: figures every 10 divisions, and the unit. */
export const DIAL_METERS = {
  'part-dial-ammeter': { figures: ['0', '1', '2', '3'], unit: 'A' },
  'part-dial-voltmeter': { figures: ['0', '5', '10', '15'], unit: 'V' },
} as const satisfies Partial<Record<Prop, { figures: readonly string[]; unit: string }>>;

export const CIRCUIT_PROPS = {
  // The reagent cabinet as built, holding the circuit bench's parts (not an experiment's glassware).
  'parts-cabinet': REAGENT_PROPS['reagent-cabinet'],
  'part-resistor': resistor,
  'part-lamp': lamp,
  'part-switch': knifeSwitch,
  'part-cell': cell,
  'part-meter': meter,
  'part-rheostat': rheostat,
  'part-fuse': fuse,
  'part-capacitor': capacitor,
  'part-dial-ammeter': (size) =>
    dialMeterParts(size, DIAL_METERS['part-dial-ammeter'].figures, 'A', true),
  'part-dial-voltmeter': (size) =>
    dialMeterParts(size, DIAL_METERS['part-dial-voltmeter'].figures, 'V', true),
} satisfies Partial<Record<Prop, PropBuilder>>;
