import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, type Pieces } from './pilot';

// Phase N8d, electric-field: the field probe (the display itself is a bench model,
// bench/field-display.ts). The probe is drawn in its item's box — origin at the box's centre,
// floor at −h/2 — with the face a student reads at +z: the centre-zero meter and the zero screw,
// and its sensing head on a boom at −z, towards the display's screen when it is clipped the right
// way round. Clipped the other way round (half a turn, `PieceState.quarter` 2) the head faces the
// student and the meter reads −E — the model's `probeSense`.

const DIVISIONS = 10; // meter ticks each side of 0
const HALF = (55 * Math.PI) / 180; // the needle's travel each side of 0 (rad)

/** The ticks of the centre-zero meter: ±10 divisions, long at 0 and every 5, on a face at z. */
function meterTicks(z: number, cy: number, radius: number): THREE.BufferGeometry[] {
  return Array.from({ length: 2 * DIVISIONS + 1 }, (_, i) => {
    const n = i - DIVISIONS;
    const long = n === 0 ? 0.0045 : n % 5 === 0 ? 0.0036 : 0.0024;
    const a = (n / DIVISIONS) * HALF; // from straight up, + to the right
    return box(0.0006, long, 0.0004, 0, radius - long / 2, 0)
      .rotateZ(-a)
      .translate(0, cy, z);
  });
}

/** The field probe: carriage on the rail, yellow housing with meter and zero screw, sensing boom. */
const fieldProbe = ([, h = 0]: readonly number[]): Pieces => {
  const y0 = -h / 2;
  const top = y0 + 0.046; // the housing's top
  const cy = 0.0045; // the meter's centre height
  const front = 0.045; // the housing's front face (+z)
  return {
    // The housing, yellow, on the carriage.
    body: [slab(0.054, 0.06, top - (y0 + 0.0125), 0.006, 0.0015).translate(0, y0 + 0.0125, 0.015)],
    aluminium: [
      // the carriage and its lip on the rail's back edge
      slab(0.058, 0.05, 0.0125, 0.004, 0.001).translate(0, y0, 0.015),
      box(0.058, 0.005, 0.004, 0, y0 + 0.0025, 0.042),
      // the boom's head: a thin sensing plate
      alongZ(0.009, 0.009, -0.0535, -0.05, 24).translate(0, cy, 0),
    ],
    steel: [
      // the boom and the zero screw
      alongZ(0.002, 0.002, -0.05, -0.015, 10).translate(0, cy, 0),
      drum(0.0045, 0.0045, top, top + 0.0035, 16).translate(0.016, 0, 0.032),
      alongZ(0.0028, 0.0028, front, front + 0.0016, 12).translate(0.0185, y0 + 0.017, 0),
    ],
    trim: [
      // the meter's bezel, ticks and needle with its hub; the screw's slot; the thumbscrew's head
      new THREE.TorusGeometry(0.0172, 0.0022, 6, 36).translate(0, cy, front + 0.0015),
      ...meterTicks(front + 0.0027, cy, 0.0145),
      box(0.0008, 0.0135, 0.0004, 0, 0.0065 + cy, front + 0.0028),
      alongZ(0.0016, 0.0016, front + 0.0027, front + 0.0034, 12).translate(0, cy, 0),
      box(0.0075, 0.0007, 0.0006, 0.016, top + 0.0035, 0.032),
      alongX(0.0055, 0.0055, 0.029, 0.0299, 12).translate(0, y0 + 0.006, 0.015),
      // the sensing direction arrow on the housing's top, pointing to −z
      box(0.003, 0.0004, 0.022, -0.012, top + 0.0002, 0.012),
      new THREE.ConeGeometry(0.0045, 0.008, 3)
        .rotateX(-Math.PI / 2)
        .translate(-0.012, top - 0.002, -0.007),
    ],
    'dial-white': [alongZ(0.0148, 0.0148, front, front + 0.0022, 36).translate(0, cy, 0)],
    glass: [alongZ(0.0148, 0.0148, front + 0.0034, front + 0.0042, 36).translate(0, cy, 0)],
    // two pads under the carriage, on the rail
    rubber: [-1, 1].map((s) => box(0.012, 0.0015, 0.03, s * 0.016, y0 + 0.00075, 0.015)),
  };
};

export const ELECTRIC_FIELD_PROPS = {
  'field-probe': sized([0.06, 0.05, 0.12], fieldProbe),
} satisfies Partial<Record<Prop, PropBuilder>>;

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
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
