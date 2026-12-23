import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, drum, type PropBuilder, rod, sphere } from './parts';
import { alongZ, assemble, type Pieces } from './pilot';

// Phase N8d: the whirling bung's pieces as school lab kit, each in its item's box — origin at the
// box's centre, floor at −h/2 — with the face a student works at +z (the camera's lens). The bungs
// and the hanger are drawn upright (the way they hang); the string as a hank on a spool and the
// clip lying flat (as they are set down). Exactly one body part each (the item's colour and look);
// the rest by finish. The stopwatch and the slotted mass are shared kit, drawn by elec-stopwatch
// and slotted-mass.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at `nominal`, scaled uniformly to the box asked (by the smallest ratio). */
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

/** An arc of wire (radius `r`, thickness `wire`) in the x–z plane about (cx, cz), from `from`
 * radians (0 at +x, towards +z) through `span`, at height y. */
const wireArc = (
  cx: number,
  cz: number,
  r: number,
  wire: number,
  from: number,
  span: number,
  y: number,
) =>
  new THREE.TorusGeometry(r, wire, 5, 12, span)
    .rotateZ(from)
    .rotateX(Math.PI / 2)
    .translate(cx, y, cz);

/** A straight wire along x at z, from x0 to x1, at height y. */
const wireX = (wire: number, x0: number, x1: number, z: number, y: number) =>
  rod(wire, v(x0, y, z), v(x1, y, z), 5);

// ---- the rubber bung ------------------------------------------------------------------------

/**
 * A rubber bung of the item's own diameter and height: a tapered plug, its wide end down, the hole
 * for the string dark through the top. (Its diameter tells the three masses apart.)
 */
const rubberBung: PropBuilder = (size) => {
  const [w = 0.034, h = 0.036] = size;
  const r = w / 2;
  const pieces: Pieces = {
    body: [drum(r, r * 0.8, -h / 2, h / 2 - 0.0003, 28)],
    'display-dark': [drum(r * 0.17, r * 0.17, h / 2 - 0.0004, h / 2, 12)],
  };
  return assemble(pieces);
};

// ---- the nylon string -----------------------------------------------------------------------

/** The string as a hank wound on a small spool lying flat, its loose end trailing round it. */
const whirlString = (): Pieces => {
  const wind = (y: number) =>
    new THREE.TorusGeometry(0.0204, 0.0008, 5, 28).rotateX(Math.PI / 2).translate(0, y, 0);
  return {
    body: [
      drum(0.0198, 0.0198, -0.0075, 0.0075, 28),
      wind(-0.005),
      wind(0),
      wind(0.005),
      rod(0.0006, v(0.0204, 0.0, 0.0), v(0.0235, 0.0, 0.009), 5),
      rod(0.0006, v(0.0235, 0.0, 0.009), v(0.0185, 0.0, 0.0195), 5),
      new THREE.TorusGeometry(0.0028, 0.0006, 5, 12)
        .rotateX(Math.PI / 2)
        .translate(0.0172, 0, 0.0215),
    ],
    'wood-light': [
      drum(0.0115, 0.0115, -0.01, 0.01, 20),
      drum(0.0245, 0.0245, -0.01, -0.0075, 28),
      drum(0.0245, 0.0245, 0.0075, 0.01, 28),
    ],
  };
};

// ---- the 100 g hanger -----------------------------------------------------------------------

/** The hanger: a round flange on the floor, the stem the slotted masses slip onto, a collar and
 * an eye at the top for the string's lower end. */
const whirlHanger = (): Pieces => ({
  body: [drum(0.0195, 0.0195, -0.05, -0.0455, 32), drum(0.0026, 0.0026, -0.0455, 0.03, 12)],
  steel: [
    drum(0.0042, 0.0042, 0.028, 0.0335, 14),
    new THREE.TorusGeometry(0.0055, 0.0013, 6, 18).translate(0, 0.0405, 0),
    drum(0.0055, 0.0055, -0.0455, -0.043, 14),
  ],
  trim: [drum(0.0188, 0.0188, -0.0495, -0.0485, 32)],
});

// ---- the marker clip ------------------------------------------------------------------------

/** A paper clip lying flat: two nested loops of wire along x, the outer rounded at +x, the inner
 * at −x, the free ends turned in. */
const markerClip = (): Pieces => {
  const wire = 0.0005;
  const y = -0.0043;
  const HALF = Math.PI;
  return {
    body: [
      wireX(wire, -0.0115, 0.0105, 0.004, y),
      wireArc(0.0105, 0, 0.004, wire, -HALF / 2, HALF, y),
      wireX(wire, -0.0095, 0.0105, -0.004, y),
      wireArc(-0.0095, -0.0015, 0.0025, wire, HALF / 2, HALF, y),
      wireX(wire, -0.0095, 0.0075, 0.001, y),
      wireArc(0.0075, 0.0, 0.001, wire, -HALF / 2, HALF, y),
      wireX(wire, -0.0045, 0.0075, -0.001, y),
    ],
  };
};

// ---- the overhead camera --------------------------------------------------------------------

/** A small camera on a boom with a clamp at −x for the guard rail, its lens at +z. */
const overheadCamera = (): Pieces => ({
  body: [box(0.036, 0.028, 0.05, 0.03, -0.006, -0.002)],
  aluminium: [
    box(0.02, 0.05, 0.026, -0.038, 0, 0),
    alongZ(0.0105, 0.0105, 0.023, 0.0275, 18).translate(0.03, -0.006, 0),
  ],
  steel: [
    rod(0.004, v(-0.03, 0.012, 0), v(0.03, 0.012, 0), 10),
    sphere(0.007, 0.03, 0.012, 0, 12),
    drum(0.0035, 0.0035, -0.03, 0, 10).translate(-0.038, 0, 0),
  ],
  trim: [drum(0.009, 0.009, -0.03, -0.026, 16).translate(-0.038, 0, 0)],
  'display-dark': [alongZ(0.008, 0.008, 0.0275, 0.0293, 18).translate(0.03, -0.006, 0)],
  'alarm-red': [sphere(0.0019, 0.043, 0.003, 0.0235, 8)],
});

export const CIRCULAR_MOTION_PROPS = {
  'rubber-bung': rubberBung,
  'whirl-string': sized([0.05, 0.02, 0.05], whirlString),
  'whirl-hanger': sized([0.04, 0.1, 0.04], whirlHanger),
  'marker-clip': sized([0.03, 0.01, 0.01], markerClip),
  'overhead-camera': sized([0.1, 0.06, 0.06], overheadCamera),
} satisfies Partial<Record<Prop, PropBuilder>>;
