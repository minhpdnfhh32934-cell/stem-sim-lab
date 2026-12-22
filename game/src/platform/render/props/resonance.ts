import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { box, drum, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';

// Phase N8d (resonance): the forced-oscillation kit as school lab kit — the signal generator, the
// spring with its 250 g brass mass, the three damping cards, the 0.3 m scale (the vibration
// generator is shared kit, drawn by standing-wave's vibration-generator). Each in its item's box
// (origin at the box's centre, floor at −h/2), the face a student works at +z: the signal
// generator's panel (display, knob, OUT and SYNC sockets, power rocker). The spring hangs along the item's axis (eye at the top, mass at the
// foot); the scale's graduated face is its +y face (it stands on edge on its mount, that face
// towards the mass). The stand itself is drawn by the bench rig (`bench/resonance-rig.ts`).

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** A model built at its item's own size: every part inside the box it is given. */
function at(build: (size: readonly number[]) => Pieces): PropBuilder {
  return (size) => assemble(build(size));
}

/** Signal generator, 0.24 × 0.10 × 0.18: display, knob with its scale, OUT and SYNC sockets, rocker. */
function signalGenerator(): Pieces {
  const y0 = -0.05;
  const face = 0.075; // the body's front
  const knob = { x: 0.045, y: 0.0 };
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = (-135 + i * 27) * (Math.PI / 180); // 270° of the scale, from the lower left
    return box(
      0.0016,
      0.0042,
      0.0006,
      knob.x + 0.028 * Math.sin(a),
      knob.y - 0.028 * Math.cos(a),
      face + 0.0018,
    );
  });
  const socket = (x: number, r: number) =>
    alongZ(r, r, face + 0.0015, face + 0.0036, 20).translate(x, -0.028, 0);
  return {
    body: [slab(0.236, 0.15, 0.088, 0.008, 0.002).translate(0, y0 + 0.005, 0)],
    rubber: [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => drum(0.008, 0.008, y0, y0 + 0.005, 12).translate(sx * 0.1, 0, sz * 0.06)),
    ),
    aluminium: [
      box(0.226, 0.07, 0.0015, 0, -0.004, face + 0.00075), // the front panel
      alongZ(0.014, 0.014, face + 0.0125, face + 0.0145, 24).translate(knob.x, knob.y, 0), // knob cap
      socket(-0.07, 0.0065),
    ],
    'display-dark': [box(0.07, 0.026, 0.001, -0.07, 0.012, face + 0.002)],
    'led-red': [
      ...glyphs('15', 0.016, 0.0006).map((g) => g.translate(-0.0775, 0.012, face + 0.0025)),
      box(0.0016, 0.0016, 0.0006, -0.0775, 0.0036, face + 0.0025), // the decimal point
      new THREE.SphereGeometry(0.002, 10, 6).translate(0.098, 0.024, face + 0.0017),
    ],
    trim: [
      alongZ(0.02, 0.018, face + 0.0015, face + 0.0145, 32).translate(knob.x, knob.y, 0), // knob
      socket(-0.045, 0.0055),
      box(0.014, 0.022, 0.008, 0.098, 0.0, face + 0.0055), // power rocker
      ...Array.from({ length: 8 }, (_, i) =>
        box(0.1, 0.0006, 0.003, 0.0, y0 + 0.093 + 0.0003, -0.05 + i * 0.01),
      ),
    ],
    'alarm-red': [
      alongZ(0.0042, 0.0042, face + 0.0036, face + 0.0052, 16).translate(-0.07, -0.028, 0),
    ],
    steel: [alongZ(0.003, 0.003, face + 0.0036, face + 0.0052, 12).translate(-0.045, -0.028, 0)],
    'seat-white': [
      ...ticks,
      box(0.0022, 0.012, 0.0006, knob.x, knob.y + 0.007, face + 0.0145), // the knob's pointer
      box(0.004, 0.004, 0.0006, 0.098, 0.006, face + 0.0097), // the rocker's I
      box(0.0042, 0.0009, 0.0006, -0.07, -0.0145, face + 0.0018), // the OUT socket's mark
    ],
  };
}

/** Spring and mass, a cylinder 0.05 × 0.35: an eye at the top, a steel coil, a 250 g brass mass at the foot. */
function drivenSpring(): Pieces {
  const coilTop = 0.12;
  const coilFoot = -0.115;
  const turns = 10;
  const steps = turns * 16;
  const R = 0.016;
  const coil = [
    v(0, coilFoot - 0.006, 0),
    ...Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * turns * TAU;
      return v(R * Math.cos(a), coilFoot + ((coilTop - coilFoot) * i) / steps, R * Math.sin(a));
    }),
    v(0, coilTop + 0.008, 0),
  ];
  // The eye: a ring of wire in the x–y plane, its foot on the stalk's top (0.1475), its top 0.163.
  const eyeY = 0.1475 + 0.0075;
  const eye = Array.from({ length: 21 }, (_, i) => {
    const a = (i / 20) * TAU;
    return v(0.0075 * Math.sin(a), eyeY - 0.0075 * Math.cos(a), 0);
  });
  return {
    // the brass mass (radius 24.5 mm), chamfered at both ends, with the neck it hangs by
    body: [
      drum(0.0215, 0.0245, -0.175, -0.172, 32),
      drum(0.0245, 0.0245, -0.172, -0.128, 32),
      drum(0.0245, 0.0215, -0.128, -0.125, 32),
      drum(0.007, 0.007, -0.125, -0.12, 16),
    ],
    steel: [
      tube(coil, 0.0016, 5),
      tube(eye, 0.0012, 5),
      tube([v(0, coilTop + 0.008, 0), v(0, 0.1475, 0)], 0.0012, 5),
    ],
    trim: [alongX(0.0035, 0.0035, -0.0247, 0.0247).translate(0, -0.15, 0)], // the cross-pin for the card
    aluminium: [
      // two bands round the mass
      ...[-0.16, -0.14].map((y) => drum(0.025, 0.025, y - 0.0008, y + 0.0008, 32)),
    ],
  };
}

/** `0.05`, `0.1`, `0.2` set in plain figures: a dot between the digits. */
function zetaLabel(text: string, height: number, z: number): THREE.BufferGeometry[] {
  const pitch = height * 0.55 * 1.4;
  const width = (text.length - 1) * pitch;
  return Array.from({ length: text.length }, (_, i) => text.charAt(i)).flatMap((ch, i) => {
    const x = -width / 2 + i * pitch;
    if (ch === '.')
      return [
        box(height * 0.13, height * 0.13, 0.0003, x, -height / 2 + height * 0.07, z + 0.00015),
      ];
    return glyphs(ch, height, 0.0003).map((g) => g.translate(x, 0, z));
  });
}

/** A damping card, hanging from its clip: w × 0.08 × 3 mm, its ζ in figures on the front (+z). */
const dampingCard =
  (zeta: string): PropBuilder =>
  ([w = 0.07, h = 0.08, d = 0.003]) =>
    assemble({
      body: [box(w, h - 0.014, d - 0.0006, 0, -0.007, 0)],
      steel: [box(0.022, 0.016, d, 0, h / 2 - 0.008, 0)], // the clip's jaws
      trim: [
        box(0.016, 0.003, d * 0.5, 0, h / 2 - 0.0145, 0),
        ...zetaLabel(zeta, 0.012, (d - 0.0006) / 2).map((g) => g.translate(0, -0.016, 0)),
      ],
    });

/** The 0.3 m scale, 0.3 × 0.008 × 0.035: cm and 5 mm ticks and figures on its +y face, a red 0 at the middle. */
function verticalScale([w = 0.3, h = 0.008, d = 0.035]: readonly number[]): Pieces {
  const edge = d / 2;
  const surface = h / 2 - 0.0006; // the strip's graduated face; the engraving stands 0.6 mm on it
  const face = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2);
  const ticks: THREE.BufferGeometry[] = [];
  for (let i = -29; i <= 29; i++) {
    if (i === 0) continue;
    const long = i % 2 === 0; // every 10 mm long, every 5 mm short (the 0.5/1/2 mm edges are not drawn)
    ticks.push(
      box(
        0.0006,
        0.0006,
        long ? 0.012 : 0.006,
        i * 0.005,
        surface + 0.0003,
        edge - (long ? 0.006 : 0.003),
      ),
    );
  }
  const figures = [-10, -5, 5, 10].flatMap((cm) =>
    glyphs(String(Math.abs(cm)), 0.006, 0.0004).map((g) =>
      face(g).translate(cm * 0.01, surface, -0.004),
    ),
  );
  return {
    body: [box(w, 0.0024, d, 0, surface - 0.0012, 0)],
    trim: [...ticks, ...figures],
    'alarm-red': [box(0.002, 0.0006, 0.026, 0, surface + 0.0003, 0)], // the 0, level with the mass at rest
    steel: [box(0.03, h, 0.02, 0, 0, -edge + 0.01)], // the clip's block, at the back
  };
}

export const RESONANCE_PROPS = {
  'signal-generator': at(signalGenerator),
  'driven-spring': at(drivenSpring),
  'damping-card-small': dampingCard('0.05'),
  'damping-card-medium': dampingCard('0.1'),
  'damping-card-large': dampingCard('0.2'),
  'resonance-scale': at(verticalScale),
} satisfies Partial<Record<Prop, PropBuilder>>;
