import type * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, drum, part, type PropBuilder, type PropPart, sphere } from './parts';
import { alongX, alongZ, glyphs, type Pieces } from './pilot';

// Phase N8d, the AC generator's pieces as school lab kit: the magnet pairs (0.05, 0.2, 0.5 T), the
// tapped coil and the geared motor (the voltage sensor and the data logger are shared kit, drawn by
// elec-voltage-sensor and elec-data-logger). Each in its item's box — origin at the box's centre,
// floor at −h/2 — with the face a student reads or works at +z: the pair's label inside its yoke,
// the motor's speed knob. Exceptions (the rigs need them so): the magnet pair's poles face each
// other across x (N red at −x, S blue at +x) with the yoke's back bar at −z, so its opening is the
// student's side; the coil's loop is in the x–y plane (face-on to ±z) and its spindle runs up y at
// x = z = 0; the motor's shaft and belt pulley are at its +x end. The bench rig
// (bench/ac-generator.ts) draws the pair at THREE times the item's size (its pole faces are then
// 0.12 m tall, the model's `POLE_HEIGHT`) and the coil at its own size (the loop is √A = 0.1 m).

type G = THREE.BufferGeometry;

/** The scale at which the bench rig draws the magnet pair (its poles then 0.12 m tall). */
export const RIG_MAGNET_SCALE = 3;

/** The coil's layout in its box: the loop's centre height and the heights of its fittings. */
export const COIL_LAYOUT = {
  /** The loop (centre line 0.1 m square: the model's area 0.01 m²) centred at this height. */
  loopY: 0.008,
  /** The loop's centre-line side. */
  side: 0.1,
  /** The lower slip ring, the upper one, and the belt pulley under them (centres). */
  ringLow: -0.0555,
  ringHigh: -0.0515,
  pulley: -0.062,
} as const;

/** The pole faces' height in the item's own size (×RIG_MAGNET_SCALE in the rig). */
export const POLE_FACE = 0.04;

/** The pieces of a model, by finish (as in props/pilot.ts). */
const merge = (pieces: Pieces): PropPart[] =>
  Object.entries(pieces)
    .filter(([, list]) => list.length > 0)
    .map(([finish, list]) => part(finish as keyof Pieces, true, list));

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
function sized(
  nominal: readonly number[],
  build: (size: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = merge(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/**
 * `text` engraved flat on the x–y plane, centred, `height` tall, `t` out of it: digits, a point and
 * a T — what a magnet's label says ("0.2 T").
 */
export function fieldLabel(text: string, height: number, t: number): G[] {
  const w = height * 0.55;
  const s = height * 0.13;
  const pitch = w * 1.4;
  return Array.from(text).flatMap((ch, i) => {
    const x = (i - (text.length - 1) / 2) * pitch;
    if (ch === '.') return [box(s * 1.2, s * 1.2, t, x, -height / 2 + s * 0.6, t / 2)];
    if (ch === 'T')
      return [box(w, s, t, x, height / 2 - s / 2, t / 2), box(s, height, t, x, 0, t / 2)];
    return glyphs(ch, height, t).map((g) => g.translate(x, 0, 0));
  });
}

// ---- magnet pair [0.1, 0.06, 0.06] ----------------------------------------------------------

/**
 * A magnet pair: a steel yoke — a back bar at −z joining two arms — with a flat pole piece on each
 * arm, N (red, the body) at −x facing S (blue) at +x across the gap; on the bar's face towards the
 * student a white label with the field in tesla; two rivets on the arms, rubber feet.
 */
export function magnetPieces(label: string): Pieces {
  const y0 = -0.03;
  const arm = (s: number) => box(0.012, 0.058, 0.06, s * 0.044, y0 + 0.029 + 0.0005, 0);
  const rivet = (s: number) =>
    drum(0.0028, 0.0028, 0.0283, 0.0297, 10).translate(s * 0.044, 0, -0.01);
  const pole = (s: number) => box(0.01, 0.04, 0.0515, s * 0.033, 0, 0.00425);
  return {
    body: [pole(-1)],
    'sign-blue': [pole(1)],
    steel: [
      box(0.1, 0.058, 0.0085, 0, y0 + 0.029 + 0.0005, -0.02575),
      arm(-1),
      arm(1),
      rivet(-1),
      rivet(1),
      rivet(-1).translate(0, 0, 0.022),
      rivet(1).translate(0, 0, 0.022),
    ],
    rubber: [-1, 1].map((s) => box(0.012, 0.002, 0.05, s * 0.044, y0 + 0.001, 0)),
    'seat-white': [box(0.04, 0.018, 0.0008, 0, 0.002, -0.0215 + 0.0004)],
    trim: fieldLabel(label, 0.009, 0.0006).map((g) => g.translate(0, 0.002, -0.0215 + 0.0008)),
  };
}

// ---- tapped generator coil [0.15, 0.13, 0.03] -----------------------------------------------

/**
 * The tapped coil: a square winding (copper, the body) on a black bobbin with flanges, a steel
 * spindle through its middle with a collar at the top, two brass slip rings and a belt pulley at
 * its foot, and a terminal strip at +x with ten sockets, one per 50 turns, on its front.
 */
export function coilPieces(): Pieces {
  const L = COIL_LAYOUT;
  const cy = L.loopY;
  const half = L.side / 2;
  const winding: G[] = [
    box(0.11, 0.01, 0.02, 0, cy + half, 0),
    box(0.11, 0.01, 0.02, 0, cy - half, 0),
    box(0.01, 0.09, 0.02, -half, cy, 0),
    box(0.01, 0.09, 0.02, half, cy, 0),
  ];
  const flanges: G[] = [-1, 1].flatMap((sz) => [
    box(0.114, 0.014, 0.002, 0, cy + half, sz * 0.0115),
    box(0.114, 0.014, 0.002, 0, cy - half, sz * 0.0115),
    box(0.014, 0.09, 0.002, -half, cy, sz * 0.0115),
    box(0.014, 0.09, 0.002, half, cy, sz * 0.0115),
  ]);
  const sockets = Array.from({ length: 10 }, (_, i) =>
    alongZ(0.0028, 0.0028, 0.008, 0.0125, 10).translate(0.066, cy - 0.04 + i * (0.08 / 9), 0),
  );
  return {
    body: winding,
    trim: [...flanges, box(0.016, 0.1, 0.018, 0.066, cy, -0.001)],
    steel: [
      drum(0.003, 0.003, -0.065, 0.065, 12),
      drum(0.0055, 0.0055, cy + half - 0.007, 0.065, 14),
      ...sockets,
    ],
    brass: [
      drum(0.011, 0.011, L.ringLow - 0.002, L.ringLow + 0.002, 24),
      drum(0.011, 0.011, L.ringHigh - 0.002, L.ringHigh + 0.002, 24),
    ],
    aluminium: [drum(0.0145, 0.0145, L.pulley - 0.003, L.pulley + 0.003, 28)],
  };
}

// ---- geared motor [0.1, 0.08, 0.08] ---------------------------------------------------------

/** The motor shaft's height above its box's centre (the belt runs at this height). */
export const MOTOR_SHAFT_Y = 0.0185;
/** The belt pulley's centre along x, and its radius. */
export const MOTOR_PULLEY = { x: 0.042, radius: 0.0095 } as const;

/**
 * The geared motor: a dark pedestal on an aluminium base plate carrying the can and its aluminium
 * gearbox, the shaft with a brass belt pulley at +x; on the pedestal's front a speed knob with six
 * marks (0.5…3 turns a second) and a pilot lamp; a brass belt-tension thumbscrew beside it.
 */
export function motorPieces(): Pieces {
  const y = MOTOR_SHAFT_Y;
  const knobY = -0.018;
  const marks = Array.from({ length: 6 }, (_, i) => {
    const a = ((-125 + i * 50) * Math.PI) / 180;
    return box(0.0016, 0.004, 0.0006)
      .rotateZ(-a)
      .translate(Math.sin(a) * 0.0145 - 0.025, knobY + Math.cos(a) * 0.0145, 0.0253);
  });
  return {
    body: [
      box(0.056, 0.036, 0.05, -0.022, -0.018, 0),
      alongX(0.018, 0.018, -0.05, 0, 24).translate(0, y, 0),
    ],
    aluminium: [
      box(0.1, 0.004, 0.08, 0, -0.038, 0),
      box(0.036, 0.04, 0.05, 0.018, y, 0),
      alongZ(0.012, 0.012, 0.025, 0.0335, 24).translate(-0.025, knobY, 0),
      // The motor's rocker switch, a small part on the body beside the knob.
      box(0.008, 0.012, 0.004, -0.0, -0.022, 0.027),
    ],
    steel: [alongX(0.0025, 0.0025, 0.036, 0.047, 10).translate(0, y, 0)],
    brass: [
      alongX(MOTOR_PULLEY.radius, MOTOR_PULLEY.radius, 0.038, 0.046, 24).translate(0, y, 0),
      alongZ(0.0055, 0.0055, 0.03, 0.039, 14).translate(0.03, -0.029, 0),
    ],
    'seat-white': [...marks, box(0.0018, 0.008, 0.0006, -0.025, knobY + 0.005, 0.034)],
    'led-red': [sphere(0.0022, -0.01, -0.01, 0.0253, 10)],
  };
}

const MAGNET_LABELS = { '005': '0.05T', '02': '0.2T', '05': '0.5T' } as const;

export const AC_GENERATOR_PROPS = {
  'magnet-pair-005': sized([0.1, 0.06, 0.06], () => magnetPieces(MAGNET_LABELS['005'])),
  'magnet-pair-02': sized([0.1, 0.06, 0.06], () => magnetPieces(MAGNET_LABELS['02'])),
  'magnet-pair-05': sized([0.1, 0.06, 0.06], () => magnetPieces(MAGNET_LABELS['05'])),
  'generator-coil': sized([0.15, 0.13, 0.03], coilPieces),
  'generator-motor': sized([0.1, 0.08, 0.08], motorPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
