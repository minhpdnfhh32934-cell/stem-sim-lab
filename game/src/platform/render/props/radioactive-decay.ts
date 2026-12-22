import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, drum, type PropBuilder, rod, sphere } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';

// Phase N8d: the radioactive-decay experiment's pieces as school lab kit, each in its item's box —
// origin at the box's centre, floor (or the tube's back) at −h/2. The Geiger–Müller tube stands
// upright with its window at +y (the bench's mount tilts it 90° about z, so its window then faces
// −x, towards the source); the counter's face (display, lamp, BACKGROUND knob, sockets, rocker)
// at +z; the generator bottle's radiation label at +x (its open side: the bench's holder faces
// +x, towards the tube); the tongs lie along x, hinged at −x and their jaws at +x.

type G = THREE.BufferGeometry;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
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

/** The Geiger–Müller tube: a steel shell with a rimmed end window (mica) at +y, a black cap, a connector. */
const gmTube = (): Pieces => {
  const window = [
    drum(0.0092, 0.0092, 0.0462, 0.0468, 20), // the anode's disc seen through the window
  ];
  return {
    // the shell (the item's colour)
    body: [drum(0.0105, 0.0105, -0.03, 0.046, 24)],
    steel: [
      drum(0.0109, 0.0109, 0.043, 0.05, 24, true), // the window's rim
      drum(0.0109, 0.0109, -0.03, -0.025, 24), // a flange where the cap meets the shell
      drum(0.005, 0.005, -0.05, -0.0485, 12), // the connector's barrel
    ],
    brass: [...window, drum(0.0015, 0.0015, -0.05, -0.0485, 8)],
    acrylic: [drum(0.0085, 0.0085, 0.0469, 0.0472, 20)], // the thin mica window
    trim: [drum(0.0108, 0.0108, -0.049, -0.025, 24)], // the black cap
    // a printed label band round the shell
    'dial-white': [drum(0.01055, 0.01055, -0.012, 0.006, 24, true)],
  };
};

/** The counter's knob on the front at (x, y): its skirt, a pointer and the scale's ticks. */
function knob(x: number, y: number, pieces: Pieces): void {
  const z0 = 0.0505;
  pieces.trim?.push(alongZ(0.0115, 0.0095, z0, 0.0578).translate(x, y, 0));
  pieces.steel?.push(alongZ(0.0075, 0.0075, 0.0578, 0.0588, 16).translate(x, y, 0));
  // the pointer, straight up
  pieces['dial-white']?.push(box(0.0013, 0.0078, 0.0004, x, y + 0.0045, 0.0592));
  // four ticks of the scale (0 … 3 clicks) on the panel round it, the 0 and the 3 engraved
  for (let k = 0; k < 4; k++) {
    const a = (-135 + 90 * k) * DEG;
    pieces['dial-white']?.push(
      box(0.0012, 0.0045, 0.0004, 0, 0, 0)
        .rotateZ(-a)
        .translate(x + 0.0165 * Math.sin(a), y + 0.0165 * Math.cos(a), z0 + 0.0002),
    );
  }
  for (const [k, digit] of [
    [0, '0'],
    [3, '3'],
  ] as const) {
    const a = (-135 + 90 * k) * DEG;
    pieces['dial-white']?.push(
      ...glyphs(digit, 0.0055, 0.0004).map((g) =>
        g.translate(x + 0.0215 * Math.sin(a), y + 0.0215 * Math.cos(a), z0),
      ),
    );
  }
}

/** A socket on the front at (x, y): a steel nut with a coloured ring and a dark hole. */
function socket(x: number, y: number, ring: 'alarm-red' | 'trim', pieces: Pieces): void {
  pieces.steel?.push(alongZ(0.0068, 0.0068, 0.0505, 0.0535, 6).translate(x, y, 0)); // a hex nut
  pieces[ring]?.push(alongZ(0.0052, 0.0052, 0.0535, 0.0555, 16).translate(x, y, 0));
  pieces['display-dark']?.push(alongZ(0.0032, 0.0032, 0.0555, 0.0558, 12).translate(x, y, 0));
}

/** The counter (scaler): a case with the display, count lamp, BACKGROUND knob, two sockets and a rocker. */
const scaler = (): Pieces => {
  const pieces: Pieces = {
    body: [box(0.16, 0.082, 0.11, 0, 0, -0.005)],
    trim: [
      box(0.15, 0.072, 0.0005, 0, 0, 0.05025), // the front panel
      // four feet are rubber; the vents on top are slots in a black strip
      ...[-0.04, -0.028, -0.016, -0.004, 0.008].map((z) => box(0.12, 0.0015, 0.005, 0, 0.0412, z)),
    ],
    steel: [],
    'dial-white': [
      box(0.14, 0.0055, 0.0004, 0, -0.0355, 0.0507), // the label strip under the sockets
    ],
    'display-dark': [
      box(0.076, 0.026, 0.0005, -0.033, 0.016, 0.05075), // the display's window
    ],
    'led-red': [
      ...glyphs('0000', 0.015, 0.0004).map((g) => g.translate(-0.033, 0.016, 0.0512)),
      sphere(0.0045, 0.054, 0.024, 0.0525), // the count lamp
    ],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => box(0.014, 0.004, 0.014, sx * 0.065, -0.043, sz * 0.04)),
    ),
    'alarm-red': [
      box(0.012, 0.008, 0.004).rotateX(-0.25).translate(0.03, -0.026, 0.0545), // the rocker's lit half
    ],
  };
  // the lamp's bezel and the rocker's frame
  pieces.steel?.push(alongZ(0.0065, 0.0065, 0.0505, 0.0522, 16).translate(0.054, 0.024, 0));
  pieces.trim?.push(box(0.017, 0.012, 0.0035, 0.03, -0.026, 0.0523));
  knob(0.054, -0.008, pieces);
  socket(-0.06, -0.022, 'alarm-red', pieces);
  socket(-0.03, -0.022, 'trim', pieces);
  return pieces;
};

/** A trefoil: three 60° sectors round a hub, flat in the y–z plane on the +x side, at (0, y0, 0). */
function trefoil(y0: number, radius: number, x0: number, x1: number): G[] {
  const sectors = [0, 1, 2].map((k) =>
    new THREE.CylinderGeometry(radius, radius, x1 - x0, 14, 1, false, k * 120 * DEG, 60 * DEG)
      .rotateZ(-Math.PI / 2)
      .translate((x0 + x1) / 2, y0, 0),
  );
  return [...sectors, alongX(radius * 0.18, radius * 0.18, x0, x1, 12).translate(0, y0, 0)];
}

/** The generator: a sealed bottle of amber liquid in a black foot, a yellow cap, a label on +x. */
const generator = (): Pieces => ({
  body: [drum(0.0085, 0.0085, 0.0235, 0.03, 20), drum(0.0095, 0.0095, 0.0262, 0.0286, 20)], // cap with a lip
  glass: [
    drum(0.0135, 0.0135, -0.028, 0.014, 24),
    drum(0.0135, 0.0065, 0.014, 0.02, 24),
    drum(0.0065, 0.0065, 0.02, 0.0245, 16),
  ],
  'reagent-amber': [drum(0.0125, 0.0125, -0.0265, 0.003, 24)],
  steel: [drum(0.0141, 0.0141, -0.03, -0.0275, 24)], // the foot
  // the label band round the bottle, and the radiation trefoil on its +x side
  'hazard-yellow': [drum(0.0137, 0.0137, -0.016, 0, 24, true)],
  trim: trefoil(-0.008, 0.005, 0.012, 0.014),
});

/** One arm of the tongs, in the x–z plane at y 0, on the side `s` (+1 front, −1 back) of the hinge. */
function arm(s: number): G {
  return tube(
    [
      v(-0.112, 0, s * 0.0015),
      v(-0.06, 0, s * 0.0058),
      v(0.0, 0, s * 0.0098),
      v(0.07, 0, s * 0.0105),
      v(0.108, 0, s * 0.0075),
      v(0.119, 0, s * 0.0042),
    ],
    0.0018,
    8,
  );
}

/** The source tongs: two steel arms hinged at −x, black grips, a brass pivot, rubber jaws at +x. */
const tongs = (): Pieces => ({
  body: [arm(1), arm(-1)],
  trim: [1, -1].map((s) => rod(0.0027, v(-0.114, 0, s * 0.0017), v(-0.066, 0, s * 0.0058), 10)), // the grips
  brass: [
    drum(0.0032, 0.0032, -0.0075, 0.0075, 14).translate(-0.1, 0, 0), // the pivot's rivet
    drum(0.0048, 0.0048, 0.0075, 0.0085, 14).translate(-0.1, 0, 0),
  ],
  rubber: [1, -1].map((s) => box(0.014, 0.007, 0.0034, 0.111, 0, s * 0.0051)), // the jaws' pads
});

export const RADIOACTIVE_DECAY_PROPS = {
  'gm-tube': sized([0.022, 0.1, 0.022], gmTube),
  'scaler-counter': sized([0.16, 0.09, 0.12], scaler),
  'pa-generator': sized([0.03, 0.06, 0.03], generator),
  'source-tongs': sized([0.24, 0.02, 0.03], tongs),
} satisfies Partial<Record<Prop, PropBuilder>>;
