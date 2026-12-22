import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongZ, assemble, glyphs, type Pieces, tube } from './pilot';

// Phase N8d: the pieces of the current balance (magnetic-force) as school lab kit, each in its
// item's box — origin at the box's centre, floor at −h/2 — with the face a student reads or works
// at +z: the balance's display and tare knob, the turntable's index mark, the magnet's N pole (red,
// the student's side when it is stood right; stood the other way round, the rig turns it half a
// turn), the loop's terminals, the supply's display, current knob and posts. The loop is as wide as
// its item's box (its bottom wire is the length L in the field); the others are drawn at their
// item's nominal size and scaled uniformly to any other.
//
// The rig (bench/magnet-benches.ts) draws the fitted magnet and loop from `magnetPieces` and
// `loopPieces`.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
function fitted(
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

/** Engraved figures lying flat on a top face, reading from the front (+z), centred at (x, y, z). */
const flat = (list: G[], x: number, y: number, z: number): G[] =>
  list.map((g) => g.rotateX(-Math.PI / 2).translate(x, y, z));

/** The 7-segment digits of `text` with a dot after the first, centred (a balance's reading). */
function reading(digits: number, height: number, t: number): { figures: G[]; dot: G } {
  const pitch = height * 0.55 * 1.4;
  const figures = glyphs('0'.repeat(digits), height, t);
  const dot = box(
    height * 0.13,
    height * 0.13,
    t,
    (1 - (digits - 1) / 2) * pitch - pitch / 2,
    -height / 2 + height * 0.065,
    t / 2,
  );
  return { figures, dot };
}

// ---- electronic balance [0.13, 0.045, 0.14] ---------------------------------------------------

/** The balance's layout: its case ends at z `front`, its pan's top is its box's top. */
export const BALANCE_LAYOUT = { front: 0.058, panTop: 0.0225, panRadius: 0.045, panZ: -0.02 };

/**
 * A top-pan balance: a case on four feet, the pan (aluminium) on its pillar over the back, the
 * display window on the case's top at the front with its figures (`digits` of them, a dot after the
 * first), the tare knob with its pointer on the front face and a power button beside it.
 */
function balancePieces(digits: number): Pieces {
  const y0 = -0.0225;
  const caseTop = y0 + 0.029;
  const { front, panTop, panRadius, panZ } = BALANCE_LAYOUT;
  const knobY = y0 + 0.016;
  const shown = reading(digits, 0.014, 0.0006);
  return {
    body: [slab(0.13, 0.128, 0.026, 0.008, 0.003).translate(0, y0 + 0.003, -0.006)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.007, 0.007, y0, y0 + 0.003, 12).translate(sx * 0.05, 0, sz * 0.05),
      ),
    ),
    aluminium: [
      drum(0.011, 0.011, caseTop, panTop - 0.004, 16).translate(0, 0, panZ),
      drum(panRadius, panRadius, panTop - 0.004, panTop, 36).translate(0, 0, panZ),
    ],
    'display-dark': [box(0.07, 0.0008, 0.022, -0.015, caseTop + 0.0004, 0.046)],
    'led-red': [
      ...flat(shown.figures, -0.015, caseTop + 0.0008, 0.046),
      ...flat([shown.dot], -0.015, caseTop + 0.0008, 0.046),
    ],
    trim: [alongZ(0.0075, 0.0068, front, front + 0.008, 24).translate(0.045, knobY, 0)],
    'seat-white': [
      box(0.0012, 0.005, 0.0006, 0.045, knobY + 0.003, front + 0.0083),
      box(0.05, 0.007, 0.0006, -0.01, y0 + 0.0215, front + 0.0003),
    ],
    'alarm-red': [box(0.012, 0.006, 0.002, -0.05, knobY, front + 0.001)],
  };
}

// ---- protractor turntable [0.08, 0.01, 0.08] --------------------------------------------------

/** The turntable's scale: a tick every 5°, long every 30°, from the index at +z. */
const TICK_STEP = 5;

/**
 * A round turntable: a plastic disc under a white scale ring with a tick every 5° (long every 30°:
 * 90°, 60°, 30° are marks), a steel centre boss, and a red index mark on the rim at the front (+z).
 */
function turntablePieces(): Pieces {
  const ticks: G[] = [];
  for (let a = 0; a < 360; a += TICK_STEP) {
    const long = a % 30 === 0;
    const length = long ? 0.008 : 0.0045;
    const r = 0.0355 - length / 2;
    ticks.push(
      box(long ? 0.0012 : 0.0007, 0.0005, length, 0, 0.00375, 0)
        .translate(0, 0, r)
        .rotateY((a * Math.PI) / 180),
    );
  }
  return {
    body: [drum(0.039, 0.039, -0.005, 0.002, 48)],
    'dial-white': [drum(0.0365, 0.0365, 0.002, 0.0035, 48)],
    trim: ticks,
    steel: [drum(0.011, 0.011, 0.0035, 0.005, 20)],
    'alarm-red': [box(0.004, 0.0016, 0.0025, 0, 0.0028, 0.0378)],
  };
}

// ---- U-magnet [0.05, 0.07, 0.06] --------------------------------------------------------------

/** The magnet's layout: the yoke's height, the gap between the poles (along z) and a pole's thickness. */
export const MAGNET_LAYOUT = { yoke: 0.012, gap: 0.03, pole: 0.012, height: 0.07 };

/** An N from three strokes in the x–y plane, `height` tall, z 0…t. */
function letterN(height: number, t: number): G[] {
  const w = height * 0.7;
  const s = height * 0.14;
  const lean = Math.atan2(w - s, height);
  return [
    box(s, height, t, -(w - s) / 2, 0, t / 2),
    box(s, height, t, (w - s) / 2, 0, t / 2),
    box(s, Math.hypot(w - s, height), t, 0, 0, t / 2).rotateZ(lean),
  ];
}

/**
 * A U-shaped magnet: a steel yoke along z under two pole plates facing each other across the gap
 * (the field runs along z), the N pole red at +z and the S pole blue at −z, each with its letter
 * engraved on its outer face, two bolts through the yoke.
 */
export function magnetPieces(): Pieces {
  const { yoke, gap, pole, height } = MAGNET_LAYOUT;
  const y0 = -height / 2;
  const reach = gap / 2 + pole; // the pole's outer face
  const yMid = y0 + yoke + (height - yoke) / 2;
  const letter = 0.02;
  const t = 0.0005;
  return {
    steel: [
      box(0.05, yoke, 2 * reach + 0.002, 0, y0 + yoke / 2, 0),
      ...[-1, 1].map((sx) =>
        drum(0.004, 0.004, y0 + yoke, y0 + yoke + 0.0015, 10).translate(sx * 0.016, 0, 0),
      ),
    ],
    body: [box(0.04, height - yoke, pole, 0, yMid, gap / 2 + pole / 2)],
    'sign-blue': [box(0.04, height - yoke, pole, 0, yMid, -(gap / 2 + pole / 2))],
    'seat-white': [
      ...letterN(letter, t).map((g) => g.translate(0, yMid, reach)),
      ...glyphs('5', letter, t).map((g) => g.rotateY(Math.PI).translate(0, yMid, -reach)),
    ],
  };
}

// ---- wire loop [L, 0.12, 0.01] -----------------------------------------------------------------

/** The loop's layout: its bottom wire's height in the box (the length L across the magnet's gap). */
export const LOOP_LAYOUT = { bottom: -0.055, eye: 0.0525 };

/**
 * A rectangular loop of copper wire (`width` L across: its bottom wire is the length in the field)
 * hanging from a white board with a hook eye on top and two terminals on its front, a red + and a
 * black −.
 */
export function loopPieces([width = 0.04]: readonly number[]): Pieces {
  const a = width / 2 - 0.004;
  const { bottom, eye } = LOOP_LAYOUT;
  const top = 0.036;
  const corner = 0.003;
  const path = [
    v(-a, top, 0),
    v(-a, bottom + corner, 0),
    v(-a + corner * 0.3, bottom + corner * 0.3, 0),
    v(-a + corner, bottom, 0),
    v(a - corner, bottom, 0),
    v(a - corner * 0.3, bottom + corner * 0.3, 0),
    v(a, bottom + corner, 0),
    v(a, top, 0),
  ];
  return {
    body: [tube(path, 0.0013, 6)],
    'seat-white': [box(width, 0.016, 0.008, 0, 0.04, 0)],
    steel: [new THREE.TorusGeometry(0.0065, 0.0007, 6, 16).translate(0, eye, 0)],
    'alarm-red': [alongZ(0.0024, 0.0024, 0.004, 0.0049, 12).translate(a, 0.04, 0)],
    trim: [alongZ(0.0024, 0.0024, 0.004, 0.0049, 12).translate(-a, 0.04, 0)],
  };
}

// ---- current-controlled supply [0.16, 0.1, 0.12] ----------------------------------------------

/**
 * The supply: a painted case on feet, vents on top; on its aluminium front the display window
 * (figures and A), the current knob with its pointer on 2 A and its 1, 2, 3 marks, the red + and
 * black − posts and the switch K's rocker.
 */
function supplyPieces(): Pieces {
  const y0 = -0.05;
  const face = 0.04;
  const panelY = y0 + 0.004 + 0.04;
  const post = (x: number, y: number) => [
    alongZ(0.0075, 0.0075, face, face + 0.003, 16).translate(x, y, 0),
    alongZ(0.0062, 0.0062, face + 0.003, face + 0.011, 16).translate(x, y, 0),
  ];
  const readout = glyphs('000A', 0.011, 0.0005);
  const knobX = 0.03;
  const knobY = -0.012;
  const marks = [
    ['1', -50],
    ['2', 0],
    ['3', 50],
  ] as const;
  return {
    body: [slab(0.156, 0.1, 0.08, 0.008, 0.003).translate(0, y0 + 0.004, -0.01)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        drum(0.007, 0.007, y0, y0 + 0.004, 12).translate(sx * 0.065, 0, sz * 0.04 - 0.01),
      ),
    ),
    aluminium: [box(0.15, 0.074, 0.0015, 0, panelY, face + 0.00075)],
    'display-dark': [box(0.056, 0.02, 0.001, -0.035, 0.018, face + 0.002)],
    'led-red': [
      ...readout.map((g) => g.translate(-0.037, 0.018, face + 0.0025)),
      box(0.0015, 0.0015, 0.0005, -0.0555, 0.0125, face + 0.0028),
    ],
    trim: [
      alongZ(0.0155, 0.0145, face + 0.0015, face + 0.0135, 32).translate(knobX, knobY, 0),
      ...post(-0.02, -0.032),
      ...Array.from({ length: 5 }, (_, i) =>
        box(0.05, 0.0006, 0.004, 0, y0 + 0.004 + 0.08 + 0.0003, -0.05 + i * 0.012),
      ),
    ],
    'alarm-red': [...post(-0.045, -0.032), box(0.013, 0.018, 0.005, 0.06, -0.03, face + 0.004)],
    'seat-white': [
      box(0.0014, 0.009, 0.0006, knobX, knobY + 0.009, face + 0.0138),
      ...marks.flatMap(([text, angle]) => {
        const r = 0.024;
        const rad = (angle * Math.PI) / 180;
        return glyphs(text, 0.006, 0.0005).map((g) =>
          g.translate(knobX + r * Math.sin(rad), knobY + r * Math.cos(rad), face + 0.0015),
        );
      }),
    ],
  };
}

export const MAGNETIC_FORCE_PROPS = {
  'top-pan-balance': fitted([0.13, 0.045, 0.14], () => balancePieces(3)),
  'top-pan-balance-fine': fitted([0.13, 0.045, 0.14], () => balancePieces(4)),
  'angle-turntable': fitted([0.08, 0.01, 0.08], turntablePieces),
  'u-magnet': fitted([0.05, 0.07, 0.06], magnetPieces),
  'wire-loop': (size) => assemble(loopPieces(size)),
  'current-supply': fitted([0.16, 0.1, 0.12], supplyPieces),
} satisfies Partial<Record<Prop, PropBuilder>>;
