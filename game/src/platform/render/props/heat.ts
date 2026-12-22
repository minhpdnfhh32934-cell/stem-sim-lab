import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder, sphere } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, revolve, tube } from './pilot';

// Phase N8d (heat batch): the pieces of the specific heat, latent heat, Boyle's and Charles's
// experiments as school lab kit — each in its item's box, origin at the box's centre, floor at
// −h/2, the face a student reads or works at +z: the supply's display, knob and posts, the
// joulemeter's display with its input and output sockets (left to right) and zero knob, the
// thermometer's and the balance's displays, the gauge's dial, the syringe's and the ruler's scales,
// the thermostat's display and knob. Their scales are flat quads (two triangles a mark), so a
// ruler's 500 marks cost 1000 triangles. Every model is built once per size and shared by every
// copy (props/index.ts); nothing allocates after that.

type G = THREE.BufferGeometry;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;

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

/** A mark: its centre x, y, width, height and its turn about z (rad). */
type Mark = readonly [number, number, number, number, number?];

/** Flat marks in the plane z, facing +z: a scale's ticks, two triangles each. */
export function marks(list: readonly Mark[], z: number): G {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  list.forEach(([cx, cy, w, h, angle = 0], i) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (const [x, y] of [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ] as const) {
      positions.push(cx + x * c - y * s, cy + x * s + y * c, z);
      normals.push(0, 0, 1);
    }
    indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Engraved figures at (x, y, z), `height` tall. */
const figures = (text: string, height: number, x: number, y: number, z: number): G[] =>
  glyphs(text, height, 0.0004).map((g) => g.translate(x, y, z));

/** A solid ring about y: radii r0 to r1, from y0 to y1. */
const ring = (r0: number, r1: number, y0: number, y1: number, segments = 24): G =>
  revolve(
    [
      [r0, y0],
      [r1, y0],
      [r1, y1],
      [r0, y1],
    ],
    segments,
  );

/** The same ring about z (a bezel, a collar on a front face), from z0 to z1, centred (x, y). */
const ringZ = (r0: number, r1: number, z0: number, z1: number, x: number, y: number, n = 24): G =>
  ring(r0, r1, 0, z1 - z0, n)
    .rotateX(Math.PI / 2)
    .translate(x, y, z0);

/** A tick's mark on a dial centred (cx, cy): at radius r, `length` long, at angle a (rad). */
const radial = (cx: number, cy: number, r: number, length: number, a: number, w = 0.0008): Mark => [
  cx + r * Math.cos(a),
  cy + r * Math.sin(a),
  w,
  length,
  a - Math.PI / 2,
];

/** The four rubber feet of an instrument case, `inset` in from its corners, `height` tall. */
const feet = (w: number, d: number, y0: number, inset: number, height = 0.003): G[] =>
  [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      drum(0.005, 0.005, y0, y0 + height, 12).translate(
        sx * (w / 2 - inset),
        0,
        sz * (d / 2 - inset),
      ),
    ),
  );

// ---- beaker of water [0.07, 0.1, 0.07] --------------------------------------------------------

/** A glass beaker with a spout-less rim and graduations, water in it to 65 mm, a white label. */
function waterBeaker([, h = 0]: readonly number[]): Pieces {
  const R = 0.034;
  const y0 = -h / 2;
  const level = y0 + 0.003 + 0.065;
  const ticks: Mark[] = Array.from({ length: 6 }, (_, i) => [
    0.0015,
    y0 + 0.016 + i * 0.012,
    i % 2 === 0 ? 0.006 : 0.004,
    0.0007,
  ]);
  return {
    body: [
      ring(R - 0.0016, R, y0 + 0.003, h / 2 - 0.0006, 28),
      drum(R, R, y0, y0 + 0.003, 28),
      ring(R - 0.0016, R + 0.0008, h / 2 - 0.0036, h / 2, 28),
    ],
    acrylic: [drum(R - 0.0019, R - 0.0019, y0 + 0.003, level, 28)],
    trim: [marks(ticks, R + 0.0003)],
    'dial-white': [box(0.005, 0.026, 0.0006, -0.0025, y0 + 0.052, R)],
  };
}

// ---- immersion heater [0.03, 0.18, 0.03] ------------------------------------------------------

/** A sheathed element bent in a U, its gland nut and handle, red band and a short lead. */
function immersionHeater([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const bend = y0 + 0.0092;
  const gland = y0 + 0.115;
  const top = y0 + 0.18;
  const lead = [
    v(0, top - 0.002, 0),
    v(0.0065, top - 0.003, 0),
    v(0.0112, top - 0.009, 0),
    v(0.0118, top - 0.02, 0),
    v(0.0118, top - 0.034, 0),
  ];
  return {
    body: [
      drum(0.0032, 0.0032, bend, gland, 12).translate(-0.006, 0, 0),
      drum(0.0032, 0.0032, bend, gland, 12).translate(0.006, 0, 0),
      new THREE.TorusGeometry(0.006, 0.0032, 8, 16, Math.PI).rotateZ(Math.PI).translate(0, bend, 0),
    ],
    steel: [drum(0.0095, 0.0095, gland - 0.006, gland, 20)],
    brass: [drum(0.0105, 0.0105, gland, gland + 0.008, 6)],
    trim: [drum(0.0105, 0.0095, gland + 0.008, top - 0.012, 20)],
    rubber: [drum(0.0105, 0.0065, top - 0.012, top, 16), tube(lead, 0.0019, 6)],
    'alarm-red': [
      drum(0.0108, 0.0108, y0 + 0.15, y0 + 0.154, 20),
      sphere(0.0028, 0.0118, top - 0.0368, 0, 8),
    ],
  };
}

// ---- heater supply [0.16, 0.08, 0.12] ---------------------------------------------------------

/** The supply's power settings, on its scale (W), and the knob's angle for a setting. */
export const SUPPLY_SETTINGS = [20, 30, 40, 50, 60] as const;
const supplyAngle = (watts: number) => (135 - ((watts - 20) / 40) * 90) * RAD;

/** A low-voltage supply: display, power knob with its scale, red and black posts, a rocker. */
function heaterSupply([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const face = 0.0455; // the front panel's face: the knob stands 13 mm out of it, inside the box
  const mid = y0 + 0.04;
  const knob = [-0.04, mid - 0.014] as const;
  const angle = supplyAngle(40);
  const scale: Mark[] = SUPPLY_SETTINGS.map((w) =>
    radial(knob[0], knob[1], 0.0185, 0.0035, supplyAngle(w)),
  );
  const [redY, blackY] = [mid + 0.012, mid - 0.012];
  const postX = 0.05;
  return {
    body: [slab(0.156, 0.104, 0.07, 0.008, 0.003).translate(0, y0 + 0.006, -0.008)],
    aluminium: [box(0.15, 0.06, 0.0015, 0, mid, face - 0.00075)],
    'display-dark': [box(0.058, 0.022, 0.0008, -0.034, mid + 0.013, face + 0.0004)],
    'led-red': figures('40', 0.012, -0.034, mid + 0.013, face + 0.0008),
    trim: [
      alongZ(0.012, 0.011, face, face + 0.013, 20).translate(knob[0], knob[1], 0),
      box(0.014, 0.022, 0.006, 0.012, mid, face + 0.003),
      alongZ(0.0055, 0.0055, face, face + 0.0035, 16).translate(postX, blackY, 0),
      marks(scale, face + 0.0001),
      ...figures('20', 0.0045, knob[0] - 0.02, knob[1] - 0.016, face),
      ...figures('60', 0.0045, knob[0] + 0.02, knob[1] - 0.016, face),
      ...figures('+', 0.005, postX, mid + 0.021, face),
      ...figures('-', 0.005, postX, mid - 0.003, face),
    ],
    steel: [redY, blackY].map((y) =>
      alongZ(0.0034, 0.0034, face, face + 0.0065, 12).translate(postX, y, 0),
    ),
    'alarm-red': [
      alongZ(0.0055, 0.0055, face, face + 0.0035, 16).translate(postX, redY, 0),
      box(0.0022, 0.007, 0.0008, 0, 0, face + 0.0132)
        .rotateZ(angle - Math.PI / 2)
        .translate(knob[0] + 0.0105 * Math.cos(angle), knob[1] + 0.0105 * Math.sin(angle), 0),
      box(0.004, 0.004, 0.0012, 0.012, mid + 0.006, face + 0.0066),
    ],
    rubber: feet(0.156, 0.104, y0, 0.012, 0.006).map((g) => g.translate(0, 0, -0.008)),
  };
}

// ---- joulemeter [0.12, 0.07, 0.1] -------------------------------------------------------------

/** The joulemeter's sockets (x, y on its front): input left, output right; the zero knob between. */
export const JOULEMETER_LAYOUT = {
  face: 0.0375,
  inputs: [-0.047, -0.035] as const,
  outputs: [0.035, 0.047] as const,
  knob: 0.009,
} as const;

/** An energy meter: a count in its window, IN sockets left, OUT right, an arrow, a zero knob. */
function joulemeter([, h = 0]: readonly number[]): Pieces {
  const L = JOULEMETER_LAYOUT;
  const y0 = -h / 2;
  const row = y0 + 0.016;
  const caseFront = L.face - 0.0012; // the front plate's back, the case's front
  const arrow: Mark[] = [
    [-0.015, row, 0.02, 0.0016],
    [-0.0065, row + 0.0032, 0.0075, 0.0016, -Math.PI / 4],
    [-0.0065, row - 0.0032, 0.0075, 0.0016, Math.PI / 4],
  ];
  const sockets = [...L.inputs, ...L.outputs];
  return {
    body: [
      slab(0.116, caseFront + 0.0495, 0.06, 0.006, 0.002).translate(
        0,
        y0 + 0.004,
        (caseFront - 0.0495) / 2,
      ),
    ],
    aluminium: [box(0.112, 0.05, 0.0012, 0, y0 + 0.032, L.face - 0.0006)],
    'display-dark': [box(0.062, 0.02, 0.0008, 0, y0 + 0.046, L.face + 0.0004)],
    'led-red': figures('0000', 0.011, 0, y0 + 0.046, L.face + 0.0008),
    trim: [
      marks(arrow, L.face + 0.0001),
      alongZ(0.0075, 0.007, L.face, L.face + 0.009, 20).translate(L.knob, row, 0),
      alongZ(0.0052, 0.0052, L.face, L.face + 0.0035, 14).translate(L.inputs[1], row, 0),
      alongZ(0.0052, 0.0052, L.face, L.face + 0.0035, 14).translate(L.outputs[1], row, 0),
      ...figures('0', 0.005, L.knob, row + 0.0125, L.face),
      ...figures('-', 0.005, L.inputs[1], row + 0.0115, L.face),
      ...figures('-', 0.005, L.outputs[1], row + 0.0115, L.face),
    ],
    steel: sockets.map((x) =>
      alongZ(0.0024, 0.0024, L.face, L.face + 0.0055, 10).translate(x, row, 0),
    ),
    'alarm-red': [
      alongZ(0.0052, 0.0052, L.face, L.face + 0.0035, 14).translate(L.inputs[0], row, 0),
      alongZ(0.0052, 0.0052, L.face, L.face + 0.0035, 14).translate(L.outputs[0], row, 0),
      box(0.0018, 0.005, 0.0008, L.knob, row + 0.0035, L.face + 0.0092),
      ...figures('+', 0.005, L.inputs[0], row + 0.0115, L.face),
      ...figures('+', 0.005, L.outputs[0], row + 0.0115, L.face),
    ],
    rubber: feet(0.116, 0.09, y0, 0.012),
  };
}

// ---- electronic thermometer [0.03, 0.26, 0.03] -----------------------------------------------

/** A digital probe thermometer: a steel stem, a handle with its display and buttons. */
function labThermometer([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const handle = y0 + 0.15;
  return {
    steel: [
      drum(0.0025, 0.0025, y0 + 0.0025, handle - 0.01, 10),
      sphere(0.0025, 0, y0 + 0.0025, 0, 8),
      drum(0.0042, 0.008, handle - 0.012, handle, 14),
    ],
    body: [box(0.026, 0.1, 0.02, 0, handle + 0.05, 0)],
    'display-dark': [box(0.018, 0.022, 0.0008, 0, y0 + 0.226, 0.01 + 0.0004)],
    'led-red': figures('20', 0.011, 0, y0 + 0.226, 0.01 + 0.0008),
    trim: [alongZ(0.0045, 0.0045, 0.01, 0.0125, 14).translate(0, y0 + 0.2, 0)],
    'alarm-red': [alongZ(0.0035, 0.0035, 0.01, 0.0122, 14).translate(0, y0 + 0.185, 0)],
    rubber: [drum(0.0105, 0.0085, handle + 0.1, handle + 0.11, 16)],
  };
}

// ---- electronic balance [0.12, 0.03, 0.12] ---------------------------------------------------

/** A top-pan balance: a case with a display and two buttons in front, the steel pan on its post. */
function electronicBalance([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const front = 0.054; // the case's front face: the buttons stand 2.5 mm out of it
  return {
    body: [slab(0.116, 0.112, 0.018, 0.012, 0.004).translate(0, y0 + 0.002, -0.002)],
    'display-dark': [box(0.05, 0.008, 0.0008, -0.012, y0 + 0.011, front + 0.0004)],
    'led-red': figures('000', 0.0055, -0.012, y0 + 0.011, front + 0.0008),
    trim: [alongZ(0.0035, 0.0035, front, front + 0.0025, 12).translate(0.033, y0 + 0.011, 0)],
    'alarm-red': [
      alongZ(0.0035, 0.0035, front, front + 0.0025, 12).translate(0.045, y0 + 0.011, 0),
    ],
    steel: [
      drum(0.006, 0.006, y0 + 0.02, y0 + 0.024, 14).translate(0, 0, -0.01),
      drum(0.042, 0.042, y0 + 0.024, y0 + 0.027, 32).translate(0, 0, -0.01),
    ],
    glass: [drum(0.004, 0.004, y0 + 0.02, y0 + 0.0212, 12).translate(-0.045, 0, -0.045)],
    rubber: feet(0.116, 0.112, y0, 0.012, 0.002).map((g) => g.translate(0, 0, -0.002)),
  };
}

// ---- gas syringe [0.035, 0.16, 0.035] ---------------------------------------------------------

/** The barrel's bottom (where the nozzle's shoulder ends) and the length that holds 60 mL (m). */
export const SYRINGE_SCALE = { from: 0.03, length: 0.12, volume: 60 } as const;

/**
 * A glass gas syringe: a nozzle with its collar, the barrel's shoulder, a wall with a flange at its
 * open top; a scale from the nozzle up in `step` mL, long every 10 mL, figured every 10.
 */
function gasSyringe([, h = 0]: readonly number[], step: number): Pieces {
  const S = SYRINGE_SCALE;
  const y0 = -h / 2;
  const top = y0 + 0.152;
  const unit = S.length / S.volume; // m a mL
  const z = 0.0148;
  const ticks: Mark[] = [];
  for (let ml = 0; ml <= S.volume; ml += step) {
    const long = ml % 10 === 0;
    ticks.push([0.0015, y0 + S.from + ml * unit, long ? 0.0055 : 0.0035, 0.0006]);
  }
  const numbers = [10, 20, 30, 40, 50, 60].flatMap((ml) =>
    figures(String(ml), 0.0035, -0.0042, y0 + S.from + ml * unit, 0.0147),
  );
  return {
    body: [
      drum(0.0028, 0.0045, y0, y0 + 0.02, 16),
      drum(0.0045, 0.0146, y0 + 0.02, y0 + S.from, 24),
      ring(0.0128, 0.0146, y0 + S.from, top, 28),
      ring(0.0128, 0.0172, top, top + 0.004, 28),
    ],
    steel: [ring(0.0035, 0.0056, y0 + 0.007, y0 + 0.012, 14)],
    trim: [marks(ticks, z), ...numbers],
  };
}

// ---- syringe piston [0.028, 0.15, 0.028] ------------------------------------------------------

/** The piston: a cruciform rod, a ribbed rubber head at the foot, a flat thumb pad on top. */
function syringePiston([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const rod0 = y0 + 0.012;
  const rod1 = h / 2 - 0.004;
  const mid = (rod0 + rod1) / 2;
  return {
    body: [
      box(0.0022, rod1 - rod0, 0.0125, 0, mid, 0),
      box(0.0125, rod1 - rod0, 0.0022, 0, mid, 0),
      drum(0.0135, 0.0135, rod1, h / 2, 24),
    ],
    rubber: [
      drum(0.0125, 0.0125, y0, y0 + 0.012, 24),
      drum(0.0132, 0.0132, y0 + 0.001, y0 + 0.003, 24),
      drum(0.0132, 0.0132, y0 + 0.006, y0 + 0.008, 24),
    ],
    trim: [drum(0.0128, 0.0128, y0 + 0.012, y0 + 0.0135, 24)],
  };
}

// ---- volume stop [0.045, 0.01, 0.045] ---------------------------------------------------------

/** A red collar for the barrel with a boss and a knurled thumbscrew to the front, a white index. */
function volumeStop([, h = 0]: readonly number[]): Pieces {
  return {
    body: [ring(0.0152, 0.0185, -h / 2, h / 2, 28), box(0.012, h * 0.8, 0.0025, 0, 0, 0.01975)],
    steel: [alongZ(0.0045, 0.0045, 0.021, 0.0225, 14), alongZ(0.0022, 0.0022, 0.0185, 0.021, 8)],
    'dial-white': [box(0.0012, 0.0006, 0.005, 0, h / 2 - 0.0003, -0.0165)],
  };
}

// ---- pressure gauge [0.13, 0.13, 0.05] --------------------------------------------------------

/** The gauge's dial: 0 at the lower left, 300 kPa at the lower right, 270° round (angles, rad). */
export const GAUGE_DIAL = { full: 300, start: 225 * RAD, sweep: 270 * RAD } as const;
/** The needle's angle for a pressure (kPa). */
export const gaugeAngle = (kPa: number) =>
  GAUGE_DIAL.start -
  (GAUGE_DIAL.sweep * Math.min(Math.max(kPa, 0), GAUGE_DIAL.full)) / GAUGE_DIAL.full;

/** A Bourdon gauge: a steel bezel round a white dial under glass, the needle at the room's 101 kPa. */
function pressureGauge([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const cy = 0.009;
  const D = GAUGE_DIAL;
  const ticks: Mark[] = [];
  for (let k = 0; k <= D.full; k += 10) {
    ticks.push(
      radial(
        0,
        cy,
        0.0425,
        k % 50 === 0 ? 0.008 : 0.004,
        gaugeAngle(k),
        k % 50 === 0 ? 0.0014 : 0.0008,
      ),
    );
  }
  const numbers = [0, 50, 100, 150, 200, 250, 300].flatMap((k) => {
    const a = gaugeAngle(k);
    return figures(String(k), 0.0045, 0.03 * Math.cos(a), cy + 0.03 * Math.sin(a), 0.0146);
  });
  const hose = [
    v(0, y0 + 0.016, -0.003),
    v(0, y0 + 0.009, -0.003),
    v(0.008, y0 + 0.0042, -0.003),
    v(0.03, y0 + 0.004, -0.003),
    v(0.06, y0 + 0.004, -0.003),
  ];
  return {
    body: [alongZ(0.0545, 0.0545, -0.02, 0.014, 40).translate(0, cy, 0)],
    steel: [
      ringZ(0.0475, 0.0555, 0.014, 0.022, 0, cy, 40),
      alongZ(0.004, 0.004, 0.0145, 0.0185, 12).translate(0, cy, 0),
    ],
    'dial-white': [alongZ(0.0475, 0.0475, 0.0138, 0.0145, 40).translate(0, cy, 0)],
    glass: [alongZ(0.0476, 0.0476, 0.0212, 0.0218, 40).translate(0, cy, 0)],
    trim: [
      marks(ticks, 0.0146),
      ...numbers,
      alongX(0.005, 0.005, 0.0545, 0.0605, 14).translate(0, cy - 0.01, -0.003),
    ],
    'alarm-red': [
      box(0.0018, 0.046, 0.0006, 0, 0.011, 0.0152)
        .rotateZ(gaugeAngle(101.3) - Math.PI / 2)
        .translate(0, cy, 0),
    ],
    brass: [drum(0.0075, 0.0075, y0, y0 + 0.02, 6).translate(0, 0, -0.003)],
    rubber: [tube(hose, 0.0038, 8)],
  };
}

// ---- air-column tube [0.012, 0.24, 0.012] -----------------------------------------------------

/**
 * A thin glass tube sealed at its foot, a bead of liquid `column` above the foot (the column's
 * length at 20 °C, on the label), a white label band near its open top, a flared lip.
 */
function columnTube([, h = 0]: readonly number[], column: number): Pieces {
  const y0 = -h / 2;
  const foot = y0 + 0.004;
  const top = h / 2;
  return {
    body: [
      ring(0.0044, 0.0055, foot + 0.0015, top - 0.003, 16),
      sphere(0.0055, 0, foot + 0.0055, 0, 12),
      ring(0.0044, 0.0059, top - 0.003, top, 16),
    ],
    amber: [drum(0.0043, 0.0043, foot + column, foot + column + 0.004, 14)],
    'dial-white': [ring(0.0055, 0.0059, top - 0.036, top - 0.012, 16)],
  };
}

// ---- ruler [0.25, 0.03, 0.006] ---------------------------------------------------------------

/**
 * A 0.25 m ruler lying along x with its 0 at the −x end (clipped upright with the end down): a
 * steel-edged white strip, 1 mm ticks along its top edge (long every 5 mm, longest every 10) with
 * figures every 5 cm, 0.5 mm ticks above the steel edge.
 */
function columnRuler([w = 0, h = 0]: readonly number[]): Pieces {
  const x0 = -w / 2;
  const z = 0.0016;
  const top = h / 2;
  const coarse: Mark[] = [];
  for (let mm = 0; mm <= 250; mm++) {
    const length = mm % 10 === 0 ? 0.009 : mm % 5 === 0 ? 0.006 : 0.004;
    // The marks on the ends are half as wide, so they stay on the strip.
    const edge = mm === 0 ? 1 : mm === 250 ? -1 : 0;
    coarse.push([
      x0 + mm * 0.001 + edge * 0.0001,
      top - length / 2,
      edge === 0 ? 0.0004 : 0.0002,
      length,
    ]);
  }
  const fine: Mark[] = [];
  for (let half = 0; half <= 500; half++) {
    const length = half % 10 === 0 ? 0.005 : 0.0028;
    const edge = half === 0 ? 1 : half === 500 ? -1 : 0;
    fine.push([
      x0 + half * 0.0005 + edge * 0.00005,
      -top + 0.0012 + length / 2,
      edge === 0 ? 0.0002 : 0.0001,
      length,
    ]);
  }
  const numbers = [0, 5, 10, 15, 20, 25].flatMap((cm) =>
    figures(
      String(cm),
      0.0055,
      x0 + cm * 0.01 + (cm === 0 ? 0.003 : cm === 25 ? -0.004 : 0),
      top - 0.0155,
      z,
    ),
  );
  return {
    body: [box(w, h, 0.003, 0, 0, 0)],
    steel: [box(w, 0.0012, 0.0032, 0, -top + 0.0006, 0)],
    trim: [marks(coarse, z), marks(fine, z), ...numbers],
  };
}

// ---- bath thermostat [0.12, 0.1, 0.1] ---------------------------------------------------------

/** The thermostat's settings (°C) and the knob's angle for each. */
export const THERMOSTAT_SETTINGS = [0, 40, 60, 80] as const;
const thermostatAngle = (celsius: number) => (150 - (celsius / 80) * 120) * RAD;

/** A bath controller: a display and a knob with its scale, two sockets, a rocker, the probe on top. */
function bathThermostat([, h = 0]: readonly number[]): Pieces {
  const y0 = -h / 2;
  const face = 0.0375; // the front plate's face: the knob stands 12 mm out of it, inside the box
  const caseFront = face - 0.0012;
  const knob = [0.027, y0 + 0.038] as const;
  const scale: Mark[] = THERMOSTAT_SETTINGS.map((c) =>
    radial(knob[0], knob[1], 0.0225, 0.004, thermostatAngle(c)),
  );
  const numbers = THERMOSTAT_SETTINGS.flatMap((c) => {
    const a = thermostatAngle(c);
    return figures(
      String(c),
      0.0042,
      knob[0] + 0.0305 * Math.cos(a),
      knob[1] + 0.0305 * Math.sin(a),
      face,
    );
  });
  const set = thermostatAngle(60);
  const cable = [
    v(-0.04, y0 + 0.097, -0.03),
    v(-0.04, y0 + 0.094, -0.04),
    v(-0.04, y0 + 0.08, -0.0475),
  ];
  return {
    body: [
      slab(0.116, caseFront + 0.0495, 0.09, 0.008, 0.003).translate(
        0,
        y0 + 0.004,
        (caseFront - 0.0495) / 2,
      ),
    ],
    aluminium: [box(0.11, 0.07, 0.0012, 0, y0 + 0.049, face - 0.0006)],
    'display-dark': [box(0.04, 0.018, 0.0008, -0.03, y0 + 0.066, face + 0.0004)],
    'led-red': figures('60', 0.0105, -0.03, y0 + 0.066, face + 0.0008),
    trim: [
      alongZ(0.0165, 0.0155, face, face + 0.012, 24).translate(knob[0], knob[1], 0),
      marks(scale, face + 0.0001),
      ...numbers,
      alongZ(0.005, 0.005, face, face + 0.003, 14).translate(-0.04, y0 + 0.025, 0),
      alongZ(0.005, 0.005, face, face + 0.003, 14).translate(-0.026, y0 + 0.025, 0),
    ],
    steel: [
      alongZ(0.0016, 0.0016, face, face + 0.0045, 8).translate(-0.0425, y0 + 0.025, 0),
      alongZ(0.0016, 0.0016, face, face + 0.0045, 8).translate(-0.0375, y0 + 0.025, 0),
      alongZ(0.0016, 0.0016, face, face + 0.0045, 8).translate(-0.0285, y0 + 0.025, 0),
      alongZ(0.0016, 0.0016, face, face + 0.0045, 8).translate(-0.0235, y0 + 0.025, 0),
      alongZ(0.0028, 0.0028, -0.03, 0.04, 12).translate(-0.04, y0 + 0.097, 0),
    ],
    'alarm-red': [
      box(0.0025, 0.012, 0.0008, 0, 0, face + 0.0115)
        .rotateZ(set - Math.PI / 2)
        .translate(knob[0] + 0.007 * Math.cos(set), knob[1] + 0.007 * Math.sin(set), 0),
      box(0.012, 0.016, 0.005, -0.045, y0 + 0.044, face + 0.0025),
    ],
    rubber: [...feet(0.116, 0.09, y0, 0.012), tube(cable, 0.0022, 6)],
  };
}

export const HEAT_PROPS = {
  'water-beaker': sized([0.07, 0.1, 0.07], waterBeaker),
  'immersion-heater': sized([0.03, 0.18, 0.03], immersionHeater),
  'heater-supply': sized([0.16, 0.08, 0.12], heaterSupply),
  joulemeter: sized([0.12, 0.07, 0.1], joulemeter),
  'lab-thermometer': sized([0.03, 0.26, 0.03], labThermometer),
  'electronic-balance': sized([0.12, 0.03, 0.12], electronicBalance),
  'gas-syringe': sized([0.035, 0.16, 0.035], (size) => gasSyringe(size, 1)),
  'gas-syringe-coarse': sized([0.035, 0.16, 0.035], (size) => gasSyringe(size, 2)),
  'syringe-piston': sized([0.028, 0.15, 0.028], syringePiston),
  'volume-stop': sized([0.045, 0.01, 0.045], volumeStop),
  'pressure-gauge': sized([0.13, 0.13, 0.05], pressureGauge),
  'gas-column-tube-8': sized([0.012, 0.24, 0.012], (size) => columnTube(size, 0.08)),
  'gas-column-tube-10': sized([0.012, 0.24, 0.012], (size) => columnTube(size, 0.1)),
  'gas-column-tube-12': sized([0.012, 0.24, 0.012], (size) => columnTube(size, 0.12)),
  'column-ruler': sized([0.25, 0.03, 0.006], columnRuler),
  'bath-thermostat': sized([0.12, 0.1, 0.1], bathThermostat),
} satisfies Partial<Record<Prop, PropBuilder>>;
