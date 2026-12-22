import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, revolve } from './pilot';

// Phase N8d (buoyancy): the pieces of the density-and-buoyancy rig as school lab kit, each in its
// item's box — origin at the box's centre, floor at −h/2 — with the face a student reads at +z:
// the cube's engraved edge, the force sensor's LCD, tare screw and buttons, the bottle's label (the
// data logger is shared kit, drawn by elec-data-logger). The cube and the bottle take the item's own
// colour on their body (the cube's material, the bottle's label).

const TAU = Math.PI * 2;

// ---- the solid cube, edge e (20, 30 or 40 mm) -------------------------------------------------

/**
 * A solid cube of edge `e` with softened edges, a threaded hole in its top face (a steel ring
 * round a dark bore) for the sensor's rod, and its edge in mm engraved on its front.
 */
export function cubePieces(e: number): Pieces {
  const k = 0.0004; // the engraving's depth: the body is that much inside the box
  const hole = e * 0.13;
  return {
    body: [slab(e - 2 * k, e - 2 * k, e - k, e * 0.06, e * 0.03).translate(0, -e / 2, 0)],
    'display-dark': [drum(hole, hole, e / 2 - k, e / 2, 20)],
    steel: [
      new THREE.TorusGeometry(hole + 0.0004, k / 2, 6, 24)
        .rotateX(Math.PI / 2)
        .translate(0, e / 2 - k / 2, 0),
    ],
    trim: glyphs(String(Math.round(e * 1000)), e * 0.3, k).map((g) =>
      g.translate(0, -e * 0.05, e / 2 - k),
    ),
  };
}

// ---- the force sensor [0.12, 0.05, 0.035] ----------------------------------------------------

/**
 * The force sensor: a case with the LCD window (its zero digits) and two buttons on its front, the
 * tare screw (a slotted head) at its right, the lead's socket on its left end, a stud on top for
 * the carriage; below, the hex nut, the rigid 3 mm rod and the hook's eye.
 */
function forceSensor(): Pieces {
  const face = 0.015;
  return {
    body: [slab(0.108, 0.03, 0.024, 0.004, 0.0015).translate(0, -0.005, 0)],
    'display-dark': [
      box(0.046, 0.014, 0.0008, -0.026, 0.0085, face + 0.0004),
      alongX(0.0025, 0.0025, -0.0589, -0.0584, 12).translate(0, 0.007, 0),
      box(0.007, 0.0012, 0.0004, 0.043, 0, 0.0167),
    ],
    'led-red': glyphs('000', 0.0085, 0.0004).map((g) => g.translate(-0.026, 0.0085, face + 0.0008)),
    trim: [0.012, 0.025].map((x) => alongZ(0.004, 0.004, face, 0.0172, 16).translate(x, 0.011, 0)),
    steel: [
      alongZ(0.0045, 0.0045, face, 0.0165, 18).translate(0.043, 0, 0),
      alongX(0.0045, 0.0045, -0.0585, -0.054, 14).translate(0, 0.007, 0),
      drum(0.004, 0.004, 0.019, 0.025, 16),
      drum(0.005, 0.005, -0.0085, -0.005, 6),
      drum(0.0015, 0.0015, -0.0172, -0.0085, 10),
      new THREE.TorusGeometry(0.003, 0.0006, 6, 16).translate(0, -0.02, 0),
    ],
  };
}

// ---- the 1 L bottle [0.07, 0.2, 0.07] ---------------------------------------------------------

/**
 * A 1 L laboratory bottle: a clear glass shell (shoulder, neck and lip) holding its liquid up to
 * the shoulder, a paper label band (the item's colour) between two ink rings and a blue ribbed
 * screw cap.
 */
function bottle(): Pieces {
  const glass: [number, number][] = [
    [0.0005, -0.1],
    [0.03, -0.1],
    [0.033, -0.097],
    [0.033, 0.025],
    [0.03, 0.045],
    [0.0125, 0.063],
    [0.0125, 0.082],
    [0.0145, 0.082],
    [0.0145, 0.086],
    [0.0005, 0.086],
  ];
  const liquid: [number, number][] = [
    [0.0005, -0.0975],
    [0.0295, -0.0975],
    [0.0315, -0.095],
    [0.0315, 0.03],
    [0.0005, 0.03],
  ];
  const ring = (y: number) =>
    new THREE.TorusGeometry(0.0337, 0.0004, 4, 36).rotateX(Math.PI / 2).translate(0, y, 0);
  const ribs = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * TAU;
    return box(0.0016, 0.0145, 0.0016, 0, 0.0915, 0.0168).rotateY(a);
  });
  return {
    glass: [revolve(glass, 28)],
    acrylic: [revolve(liquid, 28)],
    body: [drum(0.0334, 0.0334, -0.062, -0.003, 28)],
    trim: [ring(-0.05), ring(-0.044)],
    'sign-blue': [drum(0.0165, 0.0165, 0.082, 0.1, 24), ...ribs],
  };
}

export const BUOYANCY_PROPS = {
  'buoyancy-cube': (size: readonly number[]) => assemble(cubePieces(Math.min(...size))),
  'force-sensor': () => assemble(forceSensor()),
  'liquid-bottle': () => assemble(bottle()),
} satisfies Partial<Record<Prop, PropBuilder>>;
