import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder, sphere } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, revolve, slottedDisc, tube } from './pilot';

// Phase N8d (batch mech-a): the pieces of free-fall, hookes-law and inclined-plane as school lab
// kit, in the style of pilot.ts — each in its item's box (origin at its centre, floor at −h/2),
// the face a student reads or works at +z: the electromagnet's lamp, the data logger's screen and
// sockets, the ramp support's thumbscrew side. Exceptions, where the piece lies as it is read:
// the rule's scales and the slotted masses' figures are on their top faces (the figures' tops
// towards −z, so they read from the student's side); the spring hangs along y with its tag to +z.
// The rigs (towerModel, hookeModel, bench/incline-ramp) draw what is fitted; these are the pieces
// loose — in their cabinets, in the hand, in the inspect window and the studio.

type G = THREE.BufferGeometry;

const TAU = Math.PI * 2;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at its item's `nominal` size, scaled uniformly to the size asked. */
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

/** `text` flat on a top face at height `top`, centred at (x, z): figures' tops towards −z. */
const onTop = (text: string, height: number, t: number, x: number, top: number, z: number): G[] =>
  glyphs(text, height, t).map((g) => g.rotateX(-Math.PI / 2).translate(x, top, z));

/** A flat mark `w` (x) by `len` (z) lying face up at height `y`, centred at (x, z). */
const mark = (w: number, len: number, x: number, y: number, z: number): G =>
  new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2).translate(x, y, z);

/** A ring of `count` ridges (a knurled wheel) of radius `r` about y, from y0 to y1. */
const ridges = (count: number, r: number, y0: number, y1: number): G[] =>
  Array.from({ length: count }, (_, i) =>
    box(0.0016, y1 - y0, 0.0012)
      .translate(r, (y0 + y1) / 2, 0)
      .rotateY((i / count) * TAU),
  );

// ---- free fall: the electromagnet [0.05, 0.035, 0.045] and the steel ball -------------------

/**
 * The electromagnet: a red painted coil housing on a steel pole whose centre is dark, a lamp and a
 * label on its front (+z), the carriage's locking knob out of its −x side, the cable's gland at the
 * back, a brushed plate on top.
 */
const electromagnet = (): Pieces => {
  const y0 = -0.0175;
  return {
    body: [slab(0.044, 0.043, 0.0285, 0.006, 0.002).translate(0, y0 + 0.006, 0)],
    steel: [drum(0.015, 0.015, y0 + 0.0004, y0 + 0.006, 32)],
    'display-dark': [drum(0.0075, 0.0075, y0, y0 + 0.0004, 20)],
    trim: [
      alongX(0.0065, 0.0065, -0.025, -0.02, 16).translate(0, y0 + 0.02, 0.003),
      alongZ(0.0045, 0.0045, -0.0225, -0.0185, 14).translate(0, y0 + 0.017, 0),
    ],
    aluminium: [box(0.034, 0.0008, 0.028, 0, 0.017, 0)],
    'seat-white': [box(0.016, 0.008, 0.0004, -0.007, y0 + 0.018, 0.0217)],
    'led-red': [sphere(0.0033, 0.011, y0 + 0.02, 0.019, 12)],
  };
};

/** The 50 mm steel ball: one polished sphere. */
const dropBall = (): Pieces => ({ body: [sphere(0.025, 0, 0, 0, 48)] });

// ---- Hooke's law: spring, hanger, masses, rule, vane -----------------------------------------

/**
 * A spring [0.04, 0.2, 0.04] hanging along y: 14 turns of round wire (radius 17.5 mm, wire 2 mm)
 * closing into an eye at each end (the stand's hook and the hanger go in them), a paper tag on a
 * loop of thread at +z where its k is written.
 */
const springCoil = (): Pieces => {
  const R = 0.0175;
  const turns = 14;
  const per = 12;
  const n = turns * per;
  const low = -0.075;
  const high = 0.075;
  const helix = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / per) * TAU;
    return v(R * Math.cos(a), low + ((high - low) * i) / n, R * Math.sin(a));
  });
  const eye = 0.0075;
  const eyeTop = high + 0.012;
  // The last turn of the coil runs in to the eye's near point (the ring's bottom, for the top eye).
  const connect = (sign: 1 | -1) =>
    tube(
      [
        v(R, sign * high, 0),
        v(0.011, sign * (high + 0.003), 0),
        v(0.004, sign * (high + 0.0045), 0),
        v(0, sign * (eyeTop - eye), 0),
      ],
      0.002,
      6,
    );
  const ring = (sign: 1 | -1) =>
    new THREE.TorusGeometry(eye, 0.002, 6, 16).translate(0, sign * eyeTop, 0);
  return {
    body: [tube(helix, 0.002, 6)],
    steel: [connect(1), connect(-1), ring(1), ring(-1)],
    'seat-white': [box(0.01, 0.018, 0.0006, 0, 0.012, 0.0185)],
    trim: [box(0.0006, 0.012, 0.0006, 0, 0.027, 0.0185)],
  };
};

/**
 * The slotted hanger [0.03, 0.11, 0.03]: a base disc, a stem for the slotted masses with a pointer
 * collar (its red pointer out to the rule) and an eye at the top for the spring's lower loop.
 */
const slottedHanger = (): Pieces => ({
  body: [drum(0.0145, 0.0145, -0.055, -0.052, 32), drum(0.0145, 0.011, -0.052, -0.049, 32)],
  steel: [
    drum(0.0025, 0.0025, -0.049, 0.036, 10),
    drum(0.0065, 0.0065, 0.025, 0.033, 16),
    drum(0.0042, 0.0025, 0.033, 0.0375, 12),
    new THREE.TorusGeometry(0.0055, 0.0014, 6, 16).translate(0, 0.0422, 0),
    ...[-0.04, -0.03, -0.02, -0.01, 0, 0.01].map((y) => drum(0.0031, 0.0031, y, y + 0.0007, 10)),
  ],
  'alarm-red': [box(0.008, 0.0025, 0.0025, 0.0104, 0.029, 0)],
});

/** The figure on a slotted mass by its width: 50 g … 2 kg, as its item is (0.05 … 0.075 m). */
const MASS_FIGURES: Readonly<Record<number, string>> = {
  50: '50',
  55: '100',
  60: '200',
  65: '500',
  70: '1000',
  75: '2000',
};

/**
 * A slotted mass of the item's size [d, h, d]: a brass disc 8 mm thick, its slot from the centre
 * out to the rim (+z) for the hanger's stem, its mass in grams engraved on the top face beside the
 * slot. Also drawn by the lever balance's rig (bench/lever-balance.ts) for the masses it stacks.
 */
export function slottedMassPieces(size: readonly number[]): Pieces {
  const [d = 0.05, h = 0.008] = size;
  const r = d / 2 - 0.0001;
  const t = h - 0.001; // the figure stands 0.4 mm out of the top face, inside the item's box
  const disc = slottedDisc(r, t, 0.007, 36).map((g) => g.rotateX(Math.PI / 2));
  const figure = MASS_FIGURES[Math.round(d * 1000)] ?? '';
  return {
    body: disc,
    trim: figure ? onTop(figure, 0.007, 0.0004, 0, t / 2 - 0.0001, -0.012) : [],
  };
}

const slottedMass: PropBuilder = (size) => assemble(slottedMassPieces(size));

/**
 * The 0.7 m rule lying flat, its scale up: the 1 mm graduation along the front (+z) edge, the 1 cm
 * one down its middle with figures every 10 cm, the 5 mm one along the back edge; the 0 a red line
 * across the left end; a hole near the other end to hang it by.
 */
const metreRule = ([w = 0.7, h = 0.01, d = 0.035]: readonly number[]): Pieces => {
  const x0 = -w / 2 + 0.0004;
  const top = h / 2 - 0.0008; // the printed face: 0.2 mm over the body, 0.6 mm under the box's top
  const front = d / 2 - 0.0005;
  const ticks: G[] = [];
  for (let i = 1; i < 700; i++) {
    const len = i % 10 === 0 ? 0.006 : i % 5 === 0 ? 0.0045 : 0.003;
    ticks.push(mark(0.0004, len, x0 + i * 0.001, top, front - len / 2));
  }
  for (let j = 1; j < 140; j++) {
    const len = j % 2 === 0 ? 0.006 : 0.004;
    ticks.push(mark(j % 2 === 0 ? 0.0007 : 0.0005, len, x0 + j * 0.005, top, -front + len / 2));
  }
  for (let k = 1; k < 70; k++) {
    const len = k % 5 === 0 ? 0.01 : 0.006;
    ticks.push(mark(0.0006, len, x0 + k * 0.01, top, 0.001));
  }
  const figures = Array.from({ length: 7 }, (_, n) =>
    onTop(String((n + 1) * 10), 0.0048, 0.0006, x0 + (n + 1) * 0.1 - 0.009, top, -0.0078),
  ).flat();
  figures.push(...onTop('0', 0.0048, 0.0006, x0 + 0.007, top, -0.0078));
  return {
    body: [slab(w, d, h - 0.001, 0.002, 0.0008).translate(0, -h / 2, 0)],
    trim: [...ticks, ...figures],
    'alarm-red': [mark(0.0008, d - 0.002, x0, top, 0)],
    steel: [drum(0.0048, 0.0048, top - 0.0003, top + 0.0004, 18).translate(w / 2 - 0.02, 0, 0)],
    'display-dark': [
      drum(0.003, 0.003, top - 0.0003, top + 0.0006, 14).translate(w / 2 - 0.02, 0, 0),
    ],
  };
};

/**
 * A card damping vane standing on its edge, `w` wide by 80 mm, 3 mm thick: a steel eyelet at the
 * top (the hanger's clip goes through it) and a printed band across its face.
 */
const dampingVane = ([w = 0.05, h = 0.08, d = 0.003]: readonly number[]): Pieces => ({
  body: [box(w, h, d - 0.0002)],
  steel: [
    alongZ(0.0045, 0.0045, -d / 2 + 0.00005, d / 2 - 0.00005, 16).translate(0, h / 2 - 0.009, 0),
  ],
  'display-dark': [alongZ(0.0022, 0.0022, -d / 2, d / 2, 12).translate(0, h / 2 - 0.009, 0)],
  'alarm-red': [box(w - 0.008, 0.008, d, 0, -h / 2 + 0.014, 0)],
  trim: [box(w - 0.008, 0.002, d, 0, -h / 2 + 0.005, 0)],
});

// ---- inclined plane: support, foot, strips, stop, block, plates, logger ---------------------

/**
 * The ramp support [0.06, 0.06, 0.16]: a boss at the back (−z) with the stand's rod through it
 * (the dark hole on top) and a thumbscrew out of its +x side, a cross rod out to +z with a rubber
 * cap — what the ramp's raised side rests on — and a red index on the boss's front.
 */
const rampSupport = (): Pieces => {
  const y0 = -0.03;
  const cy = y0 + 0.017; // the boss's centre
  const bz = -0.05;
  return {
    body: [box(0.034, 0.034, 0.034, 0, cy, bz)],
    steel: [
      alongZ(0.006, 0.006, bz, 0.07, 18).translate(0, cy, 0),
      alongX(0.0025, 0.0025, 0.017, 0.022, 8).translate(0, cy, bz),
      drum(0.0105, 0.0105, y0 + 0.034, y0 + 0.0345, 20).translate(0, 0, bz),
    ],
    rubber: [alongZ(0.0068, 0.0068, 0.07, 0.078, 16).translate(0, cy, 0)],
    trim: [alongX(0.011, 0.011, 0.022, 0.03, 18).translate(0, cy, bz)],
    'display-dark': [drum(0.0085, 0.0085, y0 + 0.0343, y0 + 0.0348, 18).translate(0, 0, bz)],
    'alarm-red': [box(0.012, 0.003, 0.0016, 0, cy, bz + 0.0178)],
  };
};

/**
 * The ramp base's levelling foot [0.05, 0.035, 0.03]: a rubber pad on the bench, a knurled wheel
 * on the threaded stem, a hex lock nut, and the bracket plate (two screws) that bolts under the
 * base board.
 */
const inclineFoot = (): Pieces => ({
  body: [
    drum(0.0115, 0.0115, -0.0135, -0.0085, 24),
    drum(0.0115, 0.0098, -0.0085, -0.0073, 24),
    ...ridges(18, 0.0116, -0.0135, -0.0087),
  ],
  rubber: [drum(0.0123, 0.0108, -0.0175, -0.0135, 24)],
  steel: [
    drum(0.004, 0.004, -0.0073, 0.0135, 12),
    ...[-0.002, 0.003, 0.008].map((y) =>
      new THREE.TorusGeometry(0.004, 0.0006, 4, 12).rotateX(Math.PI / 2).translate(0, y, 0),
    ),
    drum(0.0075, 0.0075, 0.0015, 0.0055, 6),
    ...[-1, 1].map((s) => drum(0.003, 0.003, 0.017, 0.0175, 10).translate(s * 0.019, 0, 0)),
  ],
  aluminium: [box(0.05, 0.0035, 0.026, 0, 0.01525, 0)],
});

/**
 * A rolled surface strip [0.06, 0.06, 0.15] lying on its side: the band wound on a cardboard core
 * (seen through the hole at each end), its free end running off flat along the floor towards +x.
 * The band takes its item's colour: Teflon, oiled metal, wood or dry steel.
 */
const surfaceStrip = (): Pieces => {
  const roll = revolve(
    [
      [0.012, -0.075],
      [0.029, -0.075],
      [0.029, 0.075],
      [0.012, 0.075],
    ],
    36,
  ).rotateX(Math.PI / 2);
  return {
    body: [roll, box(0.0295, 0.001, 0.15, 0.01475, -0.0295, 0)],
    'wood-light': [alongZ(0.012, 0.012, -0.0749, 0.0749, 18)],
    trim: [
      new THREE.TorusGeometry(0.0289, 0.0004, 4, 36).translate(0, 0, 0.0746),
      new THREE.TorusGeometry(0.0289, 0.0004, 4, 36).translate(0, 0, -0.0746),
    ],
  };
};

/**
 * The release stop [0.03, 0.03, 0.15]: a bar across the ramp's rails (the block waits against its
 * +x face), a clamp foot and thumbscrew at each end, and a red index tab hanging off its front end.
 */
const releaseStop = (): Pieces => {
  const feet = [-1, 1].map((s) => s * 0.058);
  return {
    body: [box(0.016, 0.014, 0.15, 0, -0.002, 0)],
    steel: [
      ...feet.map((z) => box(0.03, 0.006, 0.012, 0, -0.012, z)),
      ...feet.map((z) => drum(0.0025, 0.0025, 0.005, 0.0128, 8).translate(0, 0, z)),
    ],
    trim: feet.map((z) => drum(0.0068, 0.0068, 0.0128, 0.0148, 16).translate(0, 0, z)),
    'alarm-red': [box(0.0025, 0.012, 0.0025, 0, -0.003, 0.0737)],
  };
};

/**
 * The block [0.08, 0.04, 0.05]: a wooden carrier with grain on its top, a steel peg for the brass
 * plates, and on its underside the dark face pad held by a clip each side.
 */
const inclineBlock = (): Pieces => ({
  body: [slab(0.08, 0.046, 0.023, 0.004, 0.0015).translate(0, -0.017, 0)],
  trim: [
    slab(0.078, 0.048, 0.003, 0.004, 0.001).translate(0, -0.02, 0),
    ...[-0.016, -0.006, 0.008, 0.017].map((z) => box(0.07, 0.0003, 0.0008, 0, 0.00615, z)),
  ],
  steel: [
    drum(0.006, 0.006, 0.006, 0.0185, 16),
    drum(0.0075, 0.0075, 0.0185, 0.0199, 16),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => box(0.012, 0.012, 0.001, sx * 0.022, -0.011, sz * 0.0243)),
    ),
  ],
});

/** Brass plate engravings by thickness: 0.4, 0.5 and 1 kg, as their items are. */
const PLATE_FIGURES: readonly (readonly [number, string])[] = [
  [0.014, '400'],
  [0.02, '500'],
  [1, '1000'],
];

/**
 * A brass plate of the block's footprint, its thickness from its item: a slot from the middle out
 * to the front (+z) edge to slip over the peg, its mass in grams engraved at the back.
 */
const brassPlate: PropBuilder = (size) => {
  const [w = 0.078, h = 0.0126, d = 0.048] = size;
  const slot = 0.013;
  const side = (w - slot) / 2;
  const tall = h - 0.001; // the figure stands 0.4 mm out of the top face, inside the item's box
  const figure = PLATE_FIGURES.find(([limit]) => h < limit)?.[1] ?? '';
  return assemble({
    body: [
      box(side - 0.0002, tall, d - 0.0002, -(slot / 2 + side / 2), 0, 0),
      box(side - 0.0002, tall, d - 0.0002, slot / 2 + side / 2, 0, 0),
      box(slot, tall, d / 2 - 0.0002, 0, 0, -d / 4),
    ],
    trim: figure ? onTop(figure, 0.009, 0.0004, 0, tall / 2 - 0.0001, -d / 4) : [],
  });
};

export const MECH_A_PROPS = {
  electromagnet: sized([0.05, 0.035, 0.045], electromagnet),
  'drop-ball': sized([0.05, 0.05, 0.05], dropBall),
  'spring-coil': sized([0.04, 0.2, 0.04], springCoil),
  'slotted-hanger': sized([0.03, 0.11, 0.03], slottedHanger),
  'slotted-mass': slottedMass,
  'metre-rule': sized([0.7, 0.01, 0.035], metreRule),
  'damping-vane': (size) => assemble(dampingVane(size)),
  'ramp-support': sized([0.06, 0.06, 0.16], rampSupport),
  'incline-foot': sized([0.05, 0.035, 0.03], inclineFoot),
  'surface-strip': sized([0.06, 0.06, 0.15], surfaceStrip),
  'release-stop': sized([0.03, 0.03, 0.15], releaseStop),
  'incline-block': sized([0.08, 0.04, 0.05], inclineBlock),
  'brass-plate': brassPlate,
} satisfies Partial<Record<Prop, PropBuilder>>;
