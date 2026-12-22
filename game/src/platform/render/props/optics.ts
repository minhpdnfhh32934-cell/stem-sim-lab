import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { arc, loft, slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, revolve } from './pilot';

// Phase N8d: the pieces of the optics experiments (refraction, reflection, converging lens) as
// school optics kit, each in its item's box — origin at the box's centre, floor at −h/2 — with the
// face a student reads or works at +z: the ray box's slit, a slide's arrow. Exceptions (their
// working face follows the bench, where the rig draws them): the lens riders and the screen stand
// across the optical bench's rail, so their optical faces are ±x, the screen's white face
// towards −x, the lens (the lens centre where the red index is). The bench rigs draw fitted
// pieces themselves; these are the pieces in the cabinets, the hands, the inspect window and the
// studio.

type G = THREE.BufferGeometry;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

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

/**
 * Printed figures and a decimal point, `height` tall, standing `t` out of the x–y plane (z 0…t),
 * centred on x = 0: the labels on a lens's rider and a block's top.
 */
function figures(text: string, height: number, t: number): G[] {
  const pitch = height * 0.55 * 1.4;
  const advance = (ch: string) => (ch === '.' ? pitch * 0.5 : pitch);
  const total = Array.from(text).reduce((sum, ch) => sum + advance(ch), 0);
  const out: G[] = [];
  let x = -total / 2;
  for (const ch of text) {
    const centre = x + advance(ch) / 2;
    if (ch === '.') {
      out.push(box(height * 0.14, height * 0.14, t, centre, -height / 2 + height * 0.07, t / 2));
    } else {
      out.push(...glyphs(ch, height, t).map((g) => g.translate(centre, 0, 0)));
    }
    x += advance(ch);
  }
  return out;
}

/** Figures lying flat on a face looking up (+y), their top towards −z, centred at (x, y, z). */
const lying = (text: string, height: number, t: number, x: number, y: number, z: number): G[] =>
  figures(text, height, t).map((g) => g.rotateX(-Math.PI / 2).translate(x, y, z));

// ---- ray box [0.08, 0.05, 0.04] -------------------------------------------------------------

/**
 * A ray box: a lamp in a black housing on four rubber feet, its slit plate on the front (+z) with
 * the red filter showing in the slit, the lamp's turret and cap on top, vents along the sides, the
 * stop's knob on its +x side with its marks, the cable's strain relief at the back.
 */
export function rayBoxPieces(): Pieces {
  const y0 = -0.025;
  const front = 0.0195;
  const housingTop = y0 + 0.002 + 0.032;
  const slitY = y0 + 0.002 + 0.016;
  return {
    body: [
      // The housing's front is 1.5 mm behind the slit plate's face.
      slab(0.074, 0.034, 0.032, 0.004, 0.0015).translate(0, y0 + 0.002, front - 0.0015 - 0.017),
      drum(0.011, 0.0105, housingTop - 0.001, housingTop + 0.007, 24).translate(0, 0, -0.004),
    ],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.0045, 0.0045, y0, y0 + 0.002, 12).translate(sx * 0.03, 0, sz * 0.011),
      ),
    ),
    steel: [
      // The slit plate across the front, the vented cap on the turret, the stop's knob and screw.
      box(0.07, 0.028, 0.0015, 0, slitY, front - 0.00075),
      drum(0.0115, 0.0115, housingTop + 0.006, housingTop + 0.009, 24).translate(0, 0, -0.004),
      alongX(0.0065, 0.0065, 0.036, 0.0395, 16).translate(0, slitY - 0.001, -0.004),
      alongX(0.0025, 0.0025, 0.0395, 0.0399, 8).translate(0, slitY - 0.001, -0.004),
    ],
    'display-dark': [
      box(0.0042, 0.026, 0.0006, 0, slitY, front - 0.0015 - 0.0003),
      // Vents: slots along the top of the housing and down its sides.
      ...[-0.026, -0.016, 0.016, 0.026].map((x) =>
        box(0.003, 0.0004, 0.014, x, housingTop + 0.0001, -0.007),
      ),
      ...[-1, 1].flatMap((s) =>
        [-0.01, -0.004, 0.002].map((z) =>
          box(0.0004, 0.014, 0.0016, s * 0.0369, y0 + 0.014, z - 0.005),
        ),
      ),
    ],
    'alarm-red': [box(0.0016, 0.024, 0.0004, 0, slitY, front - 0.0007)],
    trim: [
      // The stop's marks on the side (20°, 40°, 60°, 80°) round the knob, and its pointer.
      ...[0, 1, 2, 3].map((i) => {
        const a = (-60 + i * 40) * DEG;
        return box(
          0.0004,
          0.0016,
          0.0016,
          0.03705,
          slitY - 0.001 + Math.sin(a) * 0.01,
          -0.004 + Math.cos(a) * 0.01,
        );
      }),
      box(0.0004, 0.0012, 0.006, 0.0396, slitY - 0.001, -0.001),
      alongZ(0.0042, 0.0042, -0.0199, -0.0155, 12).translate(0.024, y0 + 0.011, 0),
    ],
  };
}

// ---- protractor discs [0.26, 0.004, 0.26] ---------------------------------------------------

/**
 * A protractor disc, lying flat (its top at y +0.002): ticks every 5° round the rim, longer every
 * 10°, figures 30, 60, 90 in each quadrant (from the normal), the normal across it and the
 * dashed line of the block's flat face (refraction, with the block's outline) or of the mirror's
 * face (reflection, with the small scale round its centre).
 */
export function discPieces(mirror: boolean): Pieces {
  const R = 0.13;
  const top = 0.002;
  const ink = 0.0004;
  const ticks: G[] = [];
  for (let a = 0; a < 360; a += 5) {
    const long = a % 10 === 0;
    const length = long ? 0.012 : 0.006;
    ticks.push(
      box(0.0008, ink, length, 0, top - ink / 2, -(R - 0.0035 - length / 2)).rotateY(a * DEG),
    );
  }
  // The figures every 30° round the rim, counted from the normal (0 at the normal, 90 along the
  // face's line, each side), at 0.104 m from the centre.
  const figuresOn: G[] = [];
  for (let d = 0; d < 360; d += 30) {
    const fromNormal = Math.min(d % 180, 180 - (d % 180));
    for (const g of lying(String(fromNormal), 0.007, ink, 0, top - ink, -(R - 0.026))) {
      figuresOn.push(g.rotateY(d * DEG));
    }
  }
  // The normal runs front to back (z); the line of the flat face or the mirror's face across it
  // (x) is dashed.
  const lines: G[] = [box(0.0012, ink, 2 * (R - 0.02), 0, top - ink / 2, 0)];
  const grey: G[] = [];
  for (let i = 0; i < 12; i++) {
    const x = -(R - 0.03) + (i * 2 * (R - 0.03)) / 11;
    grey.push(box(0.009, ink, 0.0016, x, top - ink / 2, 0));
  }
  if (mirror) {
    // The scale round the centre that the mirror's pointer reads: a thin ring and a tick each 5°.
    grey.push(
      revolve(
        [
          [0.03, top - ink],
          [0.0306, top - ink],
          [0.0306, top],
          [0.03, top],
        ],
        48,
      ),
    );
    for (let a = -20; a <= 20; a += 5) {
      grey.push(box(0.0006, ink, 0.0035, 0, top - ink / 2, 0.0335).rotateY(a * DEG));
    }
  } else {
    // The block's outline: a half circle of radius 0.05 on the front (+z) side of the flat face.
    const n = 24;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-Math.PI / 2 + (Math.PI * i) / n, -Math.PI / 2 + (Math.PI * (i + 1)) / n];
      const [px, pz, qx, qz] = [
        0.05 * Math.sin(a),
        0.05 * Math.cos(a),
        0.05 * Math.sin(b),
        0.05 * Math.cos(b),
      ];
      grey.push(
        box(0.0008, ink, Math.hypot(qx - px, qz - pz), 0, top - ink / 2, 0)
          .rotateY(Math.atan2(qx - px, qz - pz))
          .translate((px + qx) / 2, 0, (pz + qz) / 2),
      );
    }
  }
  return {
    body: [drum(R, R - 0.0005, -0.002, top - ink, 72)],
    trim: [...ticks, ...figuresOn, ...lines],
    aluminium: grey,
  };
}

// ---- semicircular blocks [0.1, 0.02, 0.05] --------------------------------------------------

const halfDisc = (radius: number) => (inset: number) =>
  arc(inset, 0, radius - 2 * inset, -Math.PI / 2, Math.PI / 2, 32);

/**
 * A half-disc solid of `radius` and `thick`, its flat face on the back (−z) at z = −radius/2,
 * the curved face to the front, its base at y = −thick/2, edges chamfered by `bevel`.
 */
function halfDiscSolid(radius: number, thick: number, bevel: number): G {
  return loft(halfDisc(radius), [
    [bevel, 0],
    [0, bevel],
    [0, thick - bevel],
    [bevel, thick],
  ])
    .rotateX(-Math.PI / 2)
    .rotateY(-Math.PI / 2)
    .translate(0, -thick / 2, -radius / 2);
}

/**
 * A polished block: clear (the body is the item's glass), its flat face to the back, the label
 * (n) printed on top near the flat face, the normal as a hairline from the centre of the flat face,
 * a small bar marking that centre.
 */
export function solidBlockPieces(label: string): Pieces {
  const top = 0.01;
  return {
    body: [halfDiscSolid(0.05, 0.02, 0.0015)],
    trim: [
      ...lying(label, 0.008, 0.0004, 0, top - 0.0004, -0.012),
      box(0.0006, 0.0004, 0.03, 0, top - 0.0002, 0.005),
      box(0.012, 0.0004, 0.0006, 0, top - 0.0002, -0.025 + 0.0003),
    ],
  };
}

/**
 * A thin-walled cell of water: the walls (the body, the item's glass) and the water in them, a
 * little below the rim, the label on the top face and the filling cap at the back.
 */
export function waterCellPieces(label: string): Pieces {
  const top = 0.01;
  return {
    body: [halfDiscSolid(0.05, 0.02, 0.0015)],
    // Walls 2 mm thick, the water 1.5 mm below the rim: its flat face 1 mm from the wall's.
    glass: [halfDiscSolid(0.048, 0.0165, 0.001).translate(0, 0.00025, 0)],
    trim: [
      ...lying(label, 0.008, 0.0004, 0, top - 0.0004, -0.012),
      box(0.0006, 0.0004, 0.03, 0, top - 0.0002, 0.005),
      // The filling cap in the wall's thickness at the back, on the top.
      drum(0.004, 0.004, top - 0.0004, top, 16).translate(0.03, 0, -0.019),
    ],
  };
}

// ---- plane mirror on a turntable [0.1, 0.055, 0.06] -----------------------------------------

/**
 * The mirror: a turntable (its rim marked every 5° over α = 0…15°), a clip with two posts holding
 * the plate, the plate (a clear glass back, its silvered face on the front, +z, through the
 * turntable's centre) and the white pointer along the normal over the fixed scale.
 */
export function pivotMirrorPieces(): Pieces {
  const y0 = -0.0275;
  const table = 0.005;
  const base = y0 + table;
  const plateBottom = base + 0.004;
  const plateHeight = 0.044;
  const marks: G[] = [];
  for (let a = -15; a <= 15; a += 5) {
    marks.push(box(0.0008, 0.0004, 0.004, 0, base + 0.0002, 0.0225).rotateY(a * DEG));
  }
  const middle = plateBottom + plateHeight / 2;
  return {
    body: [
      drum(0.027, 0.026, y0, base, 48),
      box(0.098, 0.004, 0.012, 0, base + 0.002, -0.007),
      ...[-1, 1].map((s) => box(0.004, plateHeight + 0.002, 0.009, s * 0.0478, middle, -0.0045)),
    ],
    mirror: [box(0.092, plateHeight, 0.005, 0, middle, -0.0025)],
    steel: [
      // The silvered face on the front of the glass, and the turntable's knurled tab on its rim.
      box(0.09, plateHeight - 0.002, 0.0006, 0, middle, 0.0003),
      drum(0.004, 0.004, y0, base, 10).translate(-0.0235, 0, 0.0125),
    ],
    'seat-white': [box(0.003, 0.0008, 0.021, 0, base + 0.0004, 0.0145)],
    trim: marks,
  };
}

// ---- object slide [0.05, 0.05, 0.006] -------------------------------------------------------

/**
 * The object: a dark slide with a translucent arrow window (3 cm tall, its foot on the middle
 * of the slide, the arrow facing +z), a steel edge, a tab to hold it by and the foot that goes in
 * the bench's lips.
 */
export function objectSlidePieces(): Pieces {
  const t = 0.0035;
  const front = t / 2;
  const foot = -0.0105;
  // The arrow: a shaft and a triangular head, 3 cm from the foot to the tip, 16 mm across.
  const head = loft(
    () => [new THREE.Vector2(-0.008, 0), new THREE.Vector2(0.008, 0), new THREE.Vector2(0, 0.011)],
    [
      [0, 0],
      [0, 0.0006],
    ],
  ).translate(0, foot + 0.019, front - 0.0001);
  return {
    body: [box(0.05, 0.043, t, 0, -0.0035, 0), box(0.02, 0.006, 0.0025, 0, -0.022, 0)],
    acrylic: [box(0.005, 0.019, 0.0006, 0, foot + 0.0095, front), head],
    steel: [
      box(0.05, 0.0012, 0.004, 0, 0.018, 0),
      ...[-1, 1].map((s) => box(0.0012, 0.043, 0.004, s * 0.0244, -0.0035, 0)),
      box(0.024, 0.006, 0.0014, 0, 0.0215, 0),
      // Four rivets through the slide, heads on its face.
      ...[-1, 1].flatMap((s) =>
        [0.0125, -0.0165].map((y) =>
          alongZ(0.0015, 0.0015, front, front + 0.0005, 12).translate(s * 0.0205, y, 0),
        ),
      ),
    ],
    // A scale beside the arrow, a tick every 5 mm from its foot to its tip.
    aluminium: Array.from({ length: 7 }, (_, i) =>
      box(i % 2 === 0 ? 0.005 : 0.003, 0.0004, 0.0004, 0.0125, foot + i * 0.005, front + 0.0002),
    ),
  };
}

// ---- lenses on riders [0.056, 0.15, 0.05] ---------------------------------------------------

/**
 * A biconvex crown-glass lens (aperture 40 mm, n = 1.52, R = 2(n − 1)·f) on a rider: a base with
 * the red index on its front (+z) face at the lens's plane (x = 0) and the label of f, a post up
 * to the ring that holds the lens, the ring's height screw (a knurled wheel), the clamp screw.
 * The lens's axis is x; the rider stands on the rail along x.
 */
export function lensRiderPieces(f: number, label: string): Pieces {
  const y0 = -0.075;
  const baseTop = y0 + 0.018;
  const centre = 0.043;
  const ringR = 0.022;
  const R = 2 * 0.52 * f;
  const sag = R - Math.sqrt(R * R - 0.02 * 0.02);
  const edge = 0.0016;
  // The lens in profile: (radius, along the axis), turned about y, then laid along x.
  const steps = 8;
  const profile: (readonly [number, number])[] = [[0.0001, -(edge / 2 + sag)]];
  for (let i = 1; i <= steps; i++) {
    const r = (0.02 * i) / steps;
    profile.push([r, -(edge / 2 + sag * (1 - (i / steps) ** 2))]);
  }
  for (let i = steps; i >= 1; i--) {
    const r = (0.02 * i) / steps;
    profile.push([r, edge / 2 + sag * (1 - (i / steps) ** 2)]);
  }
  profile.push([0.0001, edge / 2 + sag]);
  const lens = revolve(profile, 40)
    .rotateZ(-Math.PI / 2)
    .translate(0, centre, 0);
  const wheel = Array.from({ length: 18 }, (_, i) =>
    box(0.0014, 0.0032, 0.0012)
      .translate(0.0072, 0, 0)
      .rotateY((i / 18) * TAU)
      .translate(0, y0 + 0.0415, 0),
  );
  return {
    body: [
      slab(0.054, 0.046, 0.018, 0.004, 0.0015).translate(0, y0, 0),
      drum(0.0035, 0.0035, baseTop, centre - ringR - 0.0005, 12),
    ],
    glass: [lens],
    trim: [
      new THREE.TorusGeometry(ringR, 0.0025, 8, 40).rotateY(Math.PI / 2).translate(0, centre, 0),
      // f on the label, printed on the rider's front face.
      ...figures(label, 0.007, 0.0004).map((g) => g.translate(-0.0135, y0 + 0.009, 0.0233)),
    ],
    steel: [
      // The height screw: a knurled wheel on the post with its axle; the clamp screw's head.
      drum(0.0068, 0.0068, y0 + 0.0395, y0 + 0.0435, 20),
      ...wheel,
      drum(0.0022, 0.0022, y0 + 0.0435, y0 + 0.0475, 8),
      alongZ(0.0042, 0.0042, 0.023, 0.0245, 12).translate(0.018, y0 + 0.009, 0),
    ],
    'dial-white': [box(0.0215, 0.0095, 0.0004, -0.0135, y0 + 0.009, 0.0231)],
    'alarm-red': [box(0.0014, 0.015, 0.0004, 0, y0 + 0.009, 0.0231)],
  };
}

// ---- white screen on a rider [0.06, 0.2, 0.16] ----------------------------------------------

/**
 * The screen: a base on the rail with the red index on its front (+z) face in the plane of the
 * card, a post, a black frame and the white card whose face looks towards −x (the lens), the
 * reading selector on the base.
 */
export function lensScreenPieces(): Pieces {
  const y0 = -0.1;
  const baseTop = y0 + 0.018;
  const cardX = -0.026; // the card's white face, where the red index stands
  const frameBottom = -0.05;
  const frameTop = 0.099;
  const frameSide = 0.075;
  const bar = 0.012;
  const depth = 0.008;
  const frameX = -0.0235; // the frame's bars: x −0.0275 … −0.0195, its lip 1.2 mm proud of the card
  const innerHeight = frameTop - frameBottom - 2 * bar;
  const centreY = (frameBottom + frameTop) / 2;
  return {
    body: [
      slab(0.054, 0.046, 0.018, 0.004, 0.0015).translate(0, y0, 0),
      // The post behind the frame, from the base up to the frame's lower bar.
      drum(0.0055, 0.0055, baseTop, frameBottom + 0.001, 12).translate(frameX, 0, 0),
    ],
    trim: [
      // The frame: four bars round the card.
      box(depth, bar, 2 * frameSide, frameX, frameBottom + bar / 2, 0),
      box(depth, bar, 2 * frameSide, frameX, frameTop - bar / 2, 0),
      ...[-1, 1].map((s) =>
        box(depth, innerHeight, bar, frameX, centreY, s * (frameSide - bar / 2)),
      ),
      // A selector knob on the base for the reading's resolution.
      drum(0.0065, 0.0065, baseTop, baseTop + 0.006, 16).translate(0.0135, 0, 0.012),
    ],
    'seat-white': [box(0.001, innerHeight, 2 * (frameSide - bar), cardX + 0.0005, centreY, 0)],
    'alarm-red': [
      box(0.0014, 0.014, 0.0004, cardX, y0 + 0.009, 0.0231),
      box(0.0008, 0.0006, 0.005, 0.0135, baseTop + 0.0062, 0.0155),
    ],
  };
}

/** Every prop of the optics experiments, by the name an item's `visual.prop` gives. */
export const OPTICS_PROPS = {
  'optics-ray-box': sized([0.08, 0.05, 0.04], rayBoxPieces),
  'optics-disc-refraction': sized([0.26, 0.004, 0.26], () => discPieces(false)),
  'optics-disc-mirror': sized([0.26, 0.004, 0.26], () => discPieces(true)),
  'optics-block-water': sized([0.1, 0.02, 0.05], () => waterCellPieces('1.33')),
  'optics-block-acrylic': sized([0.1, 0.02, 0.05], () => solidBlockPieces('1.49')),
  'optics-block-crown': sized([0.1, 0.02, 0.05], () => solidBlockPieces('1.52')),
  'optics-block-flint': sized([0.1, 0.02, 0.05], () => solidBlockPieces('1.62')),
  'optics-pivot-mirror': sized([0.1, 0.055, 0.06], pivotMirrorPieces),
  'optics-object-slide': sized([0.05, 0.05, 0.006], objectSlidePieces),
  'optics-lens-f10': sized([0.056, 0.15, 0.05], () => lensRiderPieces(0.1, '0.10')),
  'optics-lens-f15': sized([0.056, 0.15, 0.05], () => lensRiderPieces(0.15, '0.15')),
  'optics-lens-f20': sized([0.056, 0.15, 0.05], () => lensRiderPieces(0.2, '0.20')),
  'optics-lens-screen': sized([0.06, 0.2, 0.16], lensScreenPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
