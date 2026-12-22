import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { alongX, alongZ, assemble, glyphs, type Pieces } from './pilot';
import { box, drum, type PropBuilder } from './parts';

// Phase N8d, liquid pressure: the probe and the U-tube manometer as school kit, each in its item's
// box (origin at the centre, floor at −h/2), the face a student reads at +z.
//  - The probe: a thistle funnel closed by a stretched rubber membrane at the bottom, a steel rod
//    up from its neck, a red depth stop with a thumbscrew (to the front), a hose barb with its
//    rubber tube near the top.
//  - The manometer (the board lies along x, as its item's box does; set on the tank it is turned
//    a quarter about z, so the bend at −x ends at the bottom): a white board with an aluminium edge
//    top and bottom, a glass U-tube with water in it, a scale between its limbs (0 in the middle,
//    a tick each centimetre, figures every 5 cm), a rubber sleeve on the open limb for the tube to
//    the probe, two studs behind for its stand.

type G = THREE.BufferGeometry;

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

/** The probe: 0.05 × 0.3 × 0.05 m, the funnel's mouth on the floor. */
export const PROBE_LAYOUT = {
  /** The funnel's mouth radius, and the membrane's height above the floor. */
  mouth: 0.021,
  membrane: 0.0045,
  /** The depth stop's collar, its height above the floor. */
  stop: { r: 0.0095, y0: 0.18, y1: 0.196 },
} as const;

const probe = ([, h = 0]: readonly number[]): Pieces => {
  const y0 = -h / 2;
  const { mouth, membrane, stop } = PROBE_LAYOUT;
  const barbY = y0 + 0.27;
  return {
    // The rod, up from the funnel's neck to the top cap.
    body: [drum(0.0035, 0.0035, y0 + 0.058, y0 + 0.3, 12)],
    glass: [
      // The thistle funnel: a bell from its mouth up to a neck, and the neck's bead.
      drum(mouth, 0.0055, y0 + 0.009, y0 + 0.052, 28, true),
      drum(0.0055, 0.0055, y0 + 0.052, y0 + 0.064, 12),
    ],
    rubber: [
      // The band that holds the membrane on the mouth, the membrane across it, and the hose.
      drum(mouth + 0.0015, mouth + 0.0015, y0, y0 + 0.009, 28, true),
      drum(mouth + 0.0005, mouth + 0.0005, y0 + membrane - 0.0006, y0 + membrane + 0.0006, 28),
      alongX(0.0052, 0.0052, 0.011, 0.0245, 12).translate(0, barbY, 0),
    ],
    steel: [
      // The collar where the neck meets the rod, the barb, the top cap.
      drum(0.0065, 0.0065, y0 + 0.058, y0 + 0.068, 16),
      alongX(0.0032, 0.0032, 0.003, 0.014, 10).translate(0, barbY, 0),
      drum(0.0075, 0.0075, y0 + 0.29, y0 + 0.3, 16),
      alongZ(0.0035, 0.0035, 0.009, 0.0185, 10).translate(0, y0 + (stop.y0 + stop.y1) / 2, 0),
    ],
    // The depth stop: a red collar with a thumbscrew's head to the front.
    'alarm-red': [
      drum(stop.r, stop.r, y0 + stop.y0, y0 + stop.y1, 20),
      alongZ(0.0065, 0.0065, 0.0185, 0.0225, 14).translate(0, y0 + (stop.y0 + stop.y1) / 2, 0),
    ],
  };
};

/** The manometer's layout (m): the board 0.5 × 0.16, the limbs 0.06 apart, the bend at −x. */
export const MANOMETER_LAYOUT = {
  limbY: 0.03,
  bendX: -0.2,
  /** Where the levels rest, x. */
  rest: 0,
  tubeZ: 0.0035,
  tubeR: 0.0055,
} as const;

const manometer = ([w = 0, h = 0]: readonly number[]): Pieces => {
  const { limbY, bendX, rest, tubeZ, tubeR } = MANOMETER_LAYOUT;
  const face = 0.002;
  const inner = tubeR - 0.0012;
  // The U: two limbs along x, joined by a half turn at −x.
  const limb = (y: number, x0: number, x1: number, r: number) =>
    alongX(r, r, x0, x1, 14).translate(0, y, tubeZ);
  const bend = (r: number) =>
    new THREE.TorusGeometry(limbY, r, 8, 24, Math.PI)
      .rotateZ(Math.PI / 2)
      .translate(bendX, 0, tubeZ);
  // The scale between the limbs: a tick each centimetre, a long one each 5 cm with its figure.
  const marks: G[] = [];
  for (let cm = -17; cm <= 23; cm++) {
    const long = cm % 5 === 0;
    marks.push(
      box(0.0012, long ? 0.012 : 0.007, 0.0006, cm / 100, long ? 0.0135 : 0.0115, face + 0.0003),
    );
  }
  for (let cm = -15; cm <= 20; cm += 5) {
    for (const g of glyphs(String(Math.abs(cm)), 0.009, 0.0006))
      marks.push(g.translate(cm / 100, -0.006, face));
  }
  return {
    body: [box(w, 0.148, 0.012, 0, 0, -0.004)],
    aluminium: [
      box(w, 0.006, 0.014, 0, h / 2 - 0.003, -0.003),
      box(w, 0.006, 0.014, 0, -h / 2 + 0.003, -0.003),
    ],
    glass: [
      limb(limbY, bendX, w / 2 - 0.02, tubeR),
      limb(-limbY, bendX, w / 2 - 0.02, tubeR),
      bend(tubeR),
    ],
    // The water: in the bend and up both limbs to the level at rest.
    'inlay-cyan': [limb(limbY, bendX, rest, inner), limb(-limbY, bendX, rest, inner), bend(inner)],
    rubber: [
      // The sleeve on the open limb, its tube to the probe's rod going on from it.
      alongX(tubeR + 0.001, tubeR + 0.001, w / 2 - 0.05, w / 2 - 0.0005, 14).translate(
        0,
        limbY,
        tubeZ,
      ),
    ],
    trim: marks,
    steel: [
      // The studs behind the board for its stand.
      alongZ(0.0045, 0.0045, -0.01, -0.0035, 12).translate(-0.12, 0, 0),
      alongZ(0.0045, 0.0045, -0.01, -0.0035, 12).translate(0.12, 0, 0),
    ],
  };
};

export const LIQUID_PRESSURE_PROPS = {
  'thistle-probe': sized([0.05, 0.3, 0.05], probe),
  'u-tube-manometer': sized([0.5, 0.16, 0.02], manometer),
} satisfies Partial<Record<Prop, PropBuilder>>;
