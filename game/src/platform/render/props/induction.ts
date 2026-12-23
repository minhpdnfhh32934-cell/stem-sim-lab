import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces } from './pilot';

// Phase N8d (batch "induction"): the pieces of the electromagnetic-induction track as school lab
// kit, each in its item's box — origin at the box's centre, floor at −h/2 — with the face a student
// works at +z: the coil's turns label and terminals, the launcher's notch knob, the carriage's
// label. The magnet is drawn along x with its north half (red, at +x) leading, as the bench rig and
// the model have it: polarity 1 sends the north pole in first. The bench rig draws the carriage and
// the bar magnet from the same pieces (, ). The voltage sensor and the
// data logger are shared kit, drawn by elec-voltage-sensor and elec-data-logger.

type G = THREE.BufferGeometry;

/** A model designed at its item's `nominal` size, scaled uniformly to any size asked. */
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

/** A ring about the x axis (a spring's turn, a wire's ridge) at x. */
const ringX = (radius: number, tube: number, x: number, y = 0, z = 0, radial = 4, around = 20) =>
  new THREE.TorusGeometry(radius, tube, radial, around).rotateY(Math.PI / 2).translate(x, y, z);

/** The letter N as strokes in the x–y plane (like `glyphs`), `height` tall, `t` out of it. */
function letterN(height: number, t: number): G[] {
  const w = height * 0.55;
  const s = height * 0.15;
  const lean = Math.atan2(w - s, height);
  return [
    box(s, height, t, -w / 2 + s / 2, 0, t / 2),
    box(s, height, t, w / 2 - s / 2, 0, t / 2),
    box(s, Math.hypot(w - s, height), t, 0, 0, t / 2).rotateZ(lean),
  ];
}

/** Strokes lying on a top face (their reading direction +x, their top towards −z), at (x, y, z). */
const onTop = (strokes: G[], x: number, y: number, z: number) =>
  strokes.map((g) => g.rotateX(-Math.PI / 2).translate(x, y, z));

// ---- the bar magnet --------------------------------------------------------------------------

/** The bar magnet: a red north half at +x, a blue south half, a pale seam, N and S on its top. */
export const magnetPieces = (): Pieces => {
  const half = 0.0198;
  const top = 0.0073;
  return {
    body: [box(half, 2 * top, 2 * top, 0.0101, 0, 0)], // the item's own red: the north half
    'sign-blue': [box(half, 2 * top, 2 * top, -0.0101, 0, 0)],
    'seat-white': [
      box(0.0004, 2 * top + 0.0002, 2 * top + 0.0002, 0, 0, 0),
      ...onTop(letterN(0.0055, 0.0002), 0.0105, top, 0),
      ...onTop(glyphs('5', 0.0055, 0.0002), -0.0105, top, 0), // an S is a 5 in seven segments
    ],
  };
};

// ---- the magnet carriage ---------------------------------------------------------------------

/**
 * The carriage: a plate (the item's blue) on four rubber wheels with steel hubs and axles, a post
 * rising to a cradle of two steel rails between two uprights, a rubber bumper on its −x end for the
 * launcher's pad, a white label strip on its front. The cradle's rails top out at the box's top,
 * where the bar magnet lies.
 */
export const carriagePieces = (): Pieces => {
  const wheels = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      alongZ(0.005, 0.005, -0.0015, 0.0015, 14).translate(sx * 0.017, -0.015, sz * 0.0125),
    ),
  );
  const hubs = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      alongZ(0.0026, 0.0026, -0.002, 0.002, 10).translate(sx * 0.017, -0.015, sz * 0.0125),
    ),
  );
  return {
    body: [slab(0.046, 0.026, 0.008, 0.003, 0.001).translate(0, -0.0125, 0)],
    rubber: [...wheels, box(0.002, 0.008, 0.016, -0.024, -0.0085, 0)],
    steel: [
      ...hubs,
      ...[-1, 1].map((sx) =>
        alongZ(0.0012, 0.0012, -0.0125, 0.0125, 8).translate(sx * 0.017, -0.015, 0),
      ),
      drum(0.004, 0.0035, -0.0045, 0.008, 14),
      ...[-1, 1].map((sz) =>
        alongX(0.0015, 0.0015, -0.017, 0.017, 8).translate(0, 0.0185, sz * 0.006),
      ),
    ],
    trim: [
      ...[-1, 1].map((sx) => box(0.002, 0.012, 0.016, sx * 0.017, 0.014, 0)),
      box(0.036, 0.003, 0.004, 0, 0.0095, 0),
    ],
    'seat-white': [box(0.03, 0.004, 0.0006, 0, -0.0085, 0.0133)],
  };
};

// ---- the magnet launcher ---------------------------------------------------------------------

/**
 * The launcher: a clamp foot, a case (the item's colour) with a spring plunger out of its +x face
 * — a steel rod in five turns of spring, a rubber pad on its end — and the notch knob on its front
 * with three marks (0.2, 0.5, 1 m/s) and a pointer.
 */
const launcher = (): Pieces => {
  const y0 = -0.015;
  const axis = y0 + 0.004 + 0.01;
  const knob = { x: -0.011, y: axis };
  // A radial mark on the face at `deg` from straight up (clockwise seen from the front).
  const mark = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return box(0.0012, 0.0025, 0.0004)
      .rotateZ(-a)
      .translate(knob.x + 0.0082 * Math.sin(a), knob.y + 0.0082 * Math.cos(a), 0.0113);
  };
  return {
    body: [slab(0.026, 0.022, 0.02, 0.003, 0.001).translate(-0.009, y0 + 0.004, 0)],
    trim: [
      slab(0.04, 0.028, 0.004, 0.003, 0.001).translate(-0.005, y0, 0),
      alongZ(0.0065, 0.0065, 0.011, 0.0135, 20).translate(knob.x, knob.y, 0),
    ],
    steel: [
      alongX(0.003, 0.003, 0.004, 0.0215, 10).translate(0, axis, 0),
      ...[0.006, 0.009, 0.012, 0.015, 0.018].map((x) => ringX(0.0062, 0.0007, x, axis)),
    ],
    rubber: [alongX(0.0075, 0.0075, 0.0215, 0.0245, 16).translate(0, axis, 0)],
    aluminium: [alongZ(0.0045, 0.0045, 0.0135, 0.0145, 18).translate(knob.x, knob.y, 0)],
    'seat-white': [
      mark(-50),
      mark(0),
      mark(50),
      box(0.0012, 0.005, 0.0004, knob.x, knob.y + 0.0025, 0.0147),
    ],
  };
};

// ---- the search coils ------------------------------------------------------------------------

/** The winding's length along the axis by its turns (a look only, as the rig draws it). */
const WINDING: Readonly<Record<number, number>> = { 200: 0.036, 400: 0.05, 800: 0.064 };

/**
 * A coil of `turns` turns: a former with two cheeks and a copper winding along x (ridges for the
 * wire's layers, longer for more turns), its dark bore open at both ends, a white label with its
 * turns on the front, and a plate with a red and a black terminal post. The axis is along x, the
 * way the magnet goes.
 */
const searchCoil = (turns: number): Pieces => {
  const length = WINDING[turns] ?? 0.05;
  const half = length / 2;
  const y0 = -0.035;
  const ridges = Array.from({ length: 8 }, (_, i) => -half + ((i + 0.5) * length) / 8);
  return {
    body: [
      alongX(0.0262, 0.0262, -half, half, 28),
      ...ridges.map((x) => ringX(0.0262, 0.0006, x, 0, 0, 3, 24)),
    ],
    trim: [
      ...[-1, 1].map((s) => alongX(0.0295, 0.0295, s * half, s * (half + 0.002), 28)),
      slab(0.05, 0.044, 0.006, 0.004, 0.001).translate(0, y0, 0),
      drum(0.004, 0.004, y0 + 0.006, y0 + 0.014, 12).translate(0.016, 0, 0.018),
    ],
    'display-dark': [
      ...[-1, 1].map((s) => alongX(0.02, 0.02, s * (half + 0.002), s * (half + 0.0026), 24)),
    ],
    'alarm-red': [drum(0.004, 0.004, y0 + 0.006, y0 + 0.014, 12).translate(-0.016, 0, 0.018)],
    steel: [
      ...[-1, 1].map((s) =>
        drum(0.0045, 0.0045, y0 + 0.014, y0 + 0.0155, 12).translate(s * 0.016, 0, 0.018),
      ),
    ],
    'seat-white': [
      box(0.026, 0.012, 0.0012, 0, 0.0005, 0.0268),
      ...glyphs(String(turns), 0.0075, 0.0004).map((g) => g.translate(0, 0.0005, 0.0274)),
    ],
  };
};

export const INDUCTION_PROPS = {
  'bar-magnet': sized([0.04, 0.015, 0.015], magnetPieces),
  'magnet-carriage': sized([0.05, 0.04, 0.03], carriagePieces),
  'magnet-launcher': sized([0.05, 0.03, 0.03], launcher),
  'search-coil-200': sized([0.07, 0.07, 0.06], () => searchCoil(200)),
  'search-coil-400': sized([0.07, 0.07, 0.06], () => searchCoil(400)),
  'search-coil-800': sized([0.07, 0.07, 0.06], () => searchCoil(800)),
} satisfies Partial<Record<Prop, PropBuilder>>;
