import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { assemble, alongZ, glyphs, type Pieces } from './pilot';
import { box, type PropBuilder } from './parts';

// Phase N8d (mechanical-energy): the energy track's loose pieces as lab kit, each in its item's box —
// origin at the box's centre, floor at −h/2 — the track running along x (the far ramp at +x) and
// the face a student reads at +z: the cart's label plate, the bar's stamped weight, the card's
// printed side. Proportions are the bench rig's (`bench/energy-track.ts`): the cart's body 0.12 m
// long on four wheels of 0.012 m radius, its card flag 0.025 m wide; the bar 70 × 40 × 11 mm.
// The light gates, the timer and the motion sensor are the pilots' (`pilot.ts`).

/** The cart: the rig's own numbers, floor at the box's bottom. */
const CART = {
  length: 0.12,
  width: 0.08,
  height: 0.02,
  clearance: 0.016,
  wheel: 0.012,
  wheelWidth: 0.006,
  wheelX: 0.042,
  wheelZ: 0.043,
  flagWidth: 0.025,
  flagHeight: 0.06,
  flagThick: 0.002,
} as const;

/**
 * The cart at a box of `size`: a blue body with rounded, chamfered edges over four rubber-tyred
 * wheels on steel axles (aluminium hubs), the black card flag in a steel clip on top, and a label
 * plate on the front stamped with the mass in grams.
 */
export function cartPieces([, h = 0]: readonly number[]): Pieces {
  const C = CART;
  const y0 = -h / 2;
  const bodyTop = y0 + C.clearance + C.height;
  const wheelY = y0 + C.wheel;
  const wheels = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [sx * C.wheelX, sz * C.wheelZ]));
  const label = glyphs('250', 0.006, 0.0006).map((g) => g.translate(-0.03, y0 + 0.026, 0.0409));
  return {
    body: [
      slab(C.length, C.width, C.height, 0.008, 0.002).translate(0, y0 + C.clearance, 0),
      // the axle housings under the body
      ...[-1, 1].map((s) =>
        box(0.02, C.clearance - 0.004, C.width - 0.02, s * C.wheelX, y0 + C.wheel + 0.002),
      ),
    ],
    rubber: wheels.map(([x = 0, z = 0]) =>
      alongZ(C.wheel, C.wheel, z - C.wheelWidth / 2, z + C.wheelWidth / 2, 20).translate(
        x,
        wheelY,
        0,
      ),
    ),
    aluminium: [
      ...wheels.map(([x = 0, z = 0]) =>
        alongZ(
          0.006,
          0.006,
          z - C.wheelWidth / 2 - 0.0008,
          z + C.wheelWidth / 2 + 0.0008,
          12,
        ).translate(x, wheelY, 0),
      ),
      box(0.036, 0.01, 0.001, -0.03, y0 + 0.026, 0.0405), // the label plate
    ],
    steel: [
      ...[-1, 1].map((s) =>
        alongZ(0.0018, 0.0018, -C.wheelZ - 0.0035, C.wheelZ + 0.0035, 8).translate(
          s * C.wheelX,
          wheelY,
          0,
        ),
      ),
      box(0.03, 0.012, 0.012, 0, bodyTop + 0.006, 0), // the flag's clip
    ],
    trim: [box(C.flagWidth, C.flagHeight, C.flagThick, 0, bodyTop + C.flagHeight / 2, 0)],
    'display-dark': label,
  };
}

/** The steel bar: chamfered, its weight stamped on top (raised 0.4 mm, inside the box) with two
 * lines across it, the text reading from the front (+z). */
export function barPieces([w = 0, h = 0, d = 0]: readonly number[]): Pieces {
  const stamp = 0.0004;
  const top = h / 2;
  const text = glyphs('250', 0.012, stamp).map((g) =>
    g.rotateX(-Math.PI / 2).translate(0, top - stamp, 0),
  );
  return {
    body: [slab(w, d, h - stamp, 0.003, 0.0008).translate(0, -h / 2, 0)],
    trim: [
      ...text,
      ...[-1, 1].map((s) => box(0.0012, stamp, d - 0.01, s * (w / 2 - 0.007), top - stamp / 2, 0)),
    ],
  };
}

/**
 * A card sail: a thin stiff card (its faces ±x, across the cart's way) with a steel clip along its
 * foot for the flag, and its side in cm printed on the +x face, reading from there.
 */
export function sailPieces([t = 0, h = 0, d = 0]: readonly number[]): Pieces {
  const card = t - 0.001; // the printing and the clip stand 0.5 mm proud of each face
  const side = Math.round(d * 100);
  const text = glyphs(String(side), d * 0.3, 0.0004).map((g) =>
    g.rotateY(Math.PI / 2).translate(card / 2, 0, 0),
  );
  return {
    body: [box(card, h, d)],
    steel: [box(t, 0.018, Math.min(0.04, d * 0.4), 0, -h / 2 + 0.009, 0)],
    trim: text,
  };
}

const BUILDERS = {
  'energy-cart': cartPieces,
  'steel-bar': barPieces,
  'card-sail': sailPieces,
} satisfies Partial<Record<Prop, (size: readonly number[]) => Pieces>>;

export const MECHANICAL_ENERGY_PROPS = {
  'energy-cart': (size) => assemble(BUILDERS['energy-cart'](size)),
  'steel-bar': (size) => assemble(BUILDERS['steel-bar'](size)),
  'card-sail': (size) => assemble(BUILDERS['card-sail'](size)),
} satisfies Partial<Record<Prop, PropBuilder>>;
