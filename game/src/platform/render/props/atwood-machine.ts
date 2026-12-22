import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, drum, sphere, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, glyphs, type Pieces, revolve, slottedDisc, tube } from './pilot';

// Phase N8d: the Atwood machine's pieces as school lab kit, each in its item's box — origin at the
// box's centre, floor at −h/2 — with the face a student works at +z (so every `fit.yaw` is 0):
// the pulley's axle end and nut (the rotary sensor goes on it), the right-hand mass's label, the
// pad's gate LED. The pair hangs the right-hand mass (card, peg, trim screw) at +x, facing the
// student; hung round, the rider would be on the left.
//
//   atwood-pulley  [0.13, 0.13, 0.03]   grooved aluminium wheel on a bearing, fork bracket, clamp
//   atwood-string  [0.06, 0.02, 0.06]   a hank of string on a spool, both ends with a hook
//   atwood-masses  [0.10, h, 0.05]      the pair of brass masses (100, 150, 200 g: h 40, 55, 70 mm)
//   atwood-rider   [0.044, t, 0.044]    a slotted brass rider lying flat (5, 10, 20, 40 g)
//   atwood-pad     [0.12, 0.09, 0.12]   rubber pad on a pole clamp, the light gate 5 cm above it

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at the size `nominalOf(size)` gives, scaled uniformly into the size asked. */
function scaled(
  nominalOf: (size: readonly number[]) => readonly number[],
  build: (nominal: readonly number[]) => Pieces,
): PropBuilder {
  return (size) => {
    const nominal = nominalOf(size);
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build(nominal));
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

// ---- pulley [0.13, 0.13, 0.03] --------------------------------------------------------------

/** The wheel's profile about its axle, [radius, thickness position]: hub, thin web, grooved rim. */
const WHEEL_PROFILE: readonly (readonly [number, number])[] = [
  [0.004, -0.004],
  [0.009, -0.004],
  [0.009, -0.0012],
  [0.044, -0.0012],
  [0.044, -0.004],
  [0.0535, -0.004],
  [0.0535, -0.0018],
  [0.0485, 0],
  [0.0535, 0.0018],
  [0.0535, 0.004],
  [0.044, 0.004],
  [0.044, 0.0012],
  [0.009, 0.0012],
  [0.009, 0.004],
  [0.004, 0.004],
];

/** The wheel's centre below the box's middle (m). */
const AXLE_Y = -0.01;

/**
 * The pulley: a light aluminium wheel (V groove, lightened web) on a ball bearing and a steel axle
 * with hex nuts, between the two plates of a fork whose clamp block takes the stand's top arm and
 * its thumbscrew. The axle's front end (+z) is where the rotary sensor fits.
 */
const atwoodPulley = (): Pieces => {
  const wheel = revolve(WHEEL_PROFILE, 40).rotateX(Math.PI / 2);
  const plates = [-1, 1].flatMap((s) => [
    box(0.014, 0.064, 0.003, 0, AXLE_Y + 0.032, s * 0.0095),
    alongZ(0.0085, 0.0085, s * 0.0095 - 0.0015, s * 0.0095 + 0.0015, 20).translate(0, AXLE_Y, 0),
  ]);
  return {
    // The bracket: the plates and the clamp block on the arm.
    body: [...plates, box(0.032, 0.017, 0.026, 0, 0.0555, 0)],
    aluminium: [wheel.translate(0, AXLE_Y, 0)],
    steel: [
      alongZ(0.003, 0.003, -0.014, 0.0145, 12).translate(0, AXLE_Y, 0),
      alongZ(0.0075, 0.0075, -0.0046, 0.0046, 20).translate(0, AXLE_Y, 0), // the bearing
      alongZ(0.0055, 0.0055, 0.0115, 0.015, 6).translate(0, AXLE_Y, 0), // hex nuts
      alongZ(0.0055, 0.0055, -0.015, -0.0115, 6).translate(0, AXLE_Y, 0),
      alongX(0.002, 0.002, 0.016, 0.024, 8).translate(0, 0.0555, 0), // the clamp's screw
    ],
    trim: [alongX(0.0065, 0.0065, 0.024, 0.03, 12).translate(0, 0.0555, 0)], // its thumb knob
  };
};

// ---- string [0.06, 0.02, 0.06] --------------------------------------------------------------

/** A hank of string wound on a spool lying flat, its two ends trailing, a small steel hook on each. */
const atwoodString = (): Pieces => {
  const wound = [-0.0045, 0, 0.0045].map((y) =>
    new THREE.TorusGeometry(0.0188, 0.0009, 5, 28).rotateX(Math.PI / 2).translate(0, y, 0),
  );
  const end = (s: number) =>
    tube(
      [
        v(s * 0.0195, 0.002, 0),
        v(s * 0.0222, 0, s * 0.012),
        v(s * 0.0236, -0.004, s * 0.019),
        v(s * 0.024, -0.0078, s * 0.0235),
      ],
      0.0007,
      5,
    );
  return {
    body: [drum(0.0185, 0.0185, -0.007, 0.007, 24), ...wound, end(1), end(-1)],
    'wood-light': [
      drum(0.0225, 0.0225, -0.01, -0.0085, 24),
      drum(0.0225, 0.0225, 0.0085, 0.01, 24),
      drum(0.0036, 0.0036, -0.0085, 0.0085, 10),
    ],
    'seat-white': [drum(0.0201, 0.0201, -0.002, 0.002, 24)], // the paper band round the hank
    steel: [1, -1].map((s) =>
      new THREE.TorusGeometry(0.0025, 0.0007, 6, 12)
        .rotateX(Math.PI / 2)
        .translate(s * 0.024, -0.0085, s * 0.0255),
    ),
  };
};

// ---- masses [0.1, h, 0.05] ------------------------------------------------------------------

const MASS = { x: 0.0285, radius: 0.0185 } as const;

/** The mass in grams a pair of this height is (40, 55, 70 mm: 100, 150, 200 g). */
const gramsOf = (h: number) => Math.round((h - 0.04) / 0.015) * 50 + 100;

/**
 * A matched pair of brass masses side by side, a hook's eye on top of each; the right-hand one (+x)
 * carries the trim screw in its top, the peg for the rider below it and the 2 cm card on its
 * flank; each has a label tab with its mass on the front.
 */
const atwoodMasses = ([, h = 0]: readonly number[]): Pieces => {
  const { x: x0, radius: r } = MASS;
  const yb = -h / 2 + 0.012;
  const yt = h / 2 - 0.0125;
  const tall = yt - yb;
  const mid = (yb + yt) / 2;
  const tab = Math.min(0.012, tall - 0.004);
  const body: G[] = [];
  const steel: G[] = [];
  const trim: G[] = [];
  const white: G[] = [];
  for (const s of [-1, 1]) {
    const cx = s * x0;
    body.push(
      drum(r - 0.0015, r, yb, yb + 0.0025, 28).translate(cx, 0, 0),
      drum(r, r, yb + 0.0025, yt - 0.0025, 28).translate(cx, 0, 0),
      drum(r, r - 0.0015, yt - 0.0025, yt, 28).translate(cx, 0, 0),
    );
    trim.push(
      ...[yb + 0.004, yt - 0.004].map((y) =>
        new THREE.TorusGeometry(r + 0.0001, 0.0004, 4, 28).rotateX(Math.PI / 2).translate(cx, y, 0),
      ),
      ...glyphs(String(gramsOf(h)), Math.min(0.007, tab - 0.003), 0.0004).map((g) =>
        g.translate(cx, mid, r + 0.0007),
      ),
    );
    white.push(box(0.02, tab, 0.003, cx, mid, r - 0.0008));
    steel.push(
      drum(0.0035, 0.0035, yt, yt + 0.002, 12).translate(cx, 0, 0), // the hook's neck and eye
      new THREE.TorusGeometry(0.004, 0.0009, 6, 16).translate(cx, yt + 0.006, 0),
    );
  }
  // The right-hand mass: trim screw, peg, card.
  steel.push(
    drum(0.0045, 0.0045, yt, yt + 0.003, 16).translate(x0, 0, 0.009),
    drum(0.0032, 0.0032, -h / 2, yb + 0.002, 10).translate(x0, 0, 0),
    box(0.0035, 0.006, 0.008, x0 + r - 0.0012, yb + 0.003, 0),
    drum(0.002, 0.002, -h / 2 + 0.008, yb + 0.002, 8).translate(-x0, 0, 0), // the left one's stud
  );
  trim.push(
    box(0.0008, 0.0006, 0.007, x0, yt + 0.0032, 0.009),
    box(0.0025, 0.02, 0.026, x0 + r + 0.0003, -h / 2 + 0.01, 0),
  );
  return { body, steel, trim, 'seat-white': white };
};

// ---- riders [0.044, t, 0.044] ---------------------------------------------------------------

/** The mass in grams a rider of this thickness is (3, 5, 9, 17 mm: 5, 10, 20, 40 g). */
const riderGrams = (t: number) => {
  const thick = [0.003, 0.005, 0.009, 0.017];
  const nearest = thick.reduce(
    (best, value, i) => (Math.abs(value - t) < Math.abs((thick[best] ?? 0) - t) ? i : best),
    0,
  );
  return [5, 10, 20, 40][nearest] ?? 5;
};

/** A slotted brass rider lying flat, its slot towards the student (+z), its mass engraved on top. */
const atwoodRider = ([w = 0, t = 0]: readonly number[]): Pieces => {
  const engraved = 0.0006;
  const disc = t - engraved;
  return {
    body: slottedDisc(w / 2 - 0.0003, disc, 0.007, 28).map((g) =>
      g.rotateX(Math.PI / 2).translate(0, -t / 2 + disc / 2, 0),
    ),
    trim: glyphs(String(riderGrams(t)), 0.011, engraved).map((g) =>
      g.rotateX(-Math.PI / 2).translate(0, t / 2 - engraved, -0.004),
    ),
  };
};

// ---- landing pad and light gate [0.12, 0.09, 0.12] ------------------------------------------

/** The pad's top (where the mass lands) and the gate's beam, in the box's frame (m). */
export const PAD_LAYOUT = {
  top: -0.01,
  beam: 0.04,
  radius: 0.04,
} as const;

/**
 * The pad: a rubber disc with a ring on a steel arm to a pole clamp at the back (−z), its thumbscrew
 * and index mark; on the same clamp a post up to the light gate — a dark fork opening towards the
 * student, its emitter and receiver lenses facing each other across the gap 5 cm above the pad,
 * the LED and lead socket on the front of one arm. Two leads (red: the pad's contact, black: the
 * gate) run from the post to banana plugs at the front corners.
 */
const atwoodPad = (): Pieces => {
  const P = PAD_LAYOUT;
  const arm = (s: number) => box(0.012, 0.012, 0.1, s * 0.046, 0.039, 0);
  const floor = -0.0405; // the leads lie on the floor of the box, plugs 3.5 mm over it
  const lead = (s: number) =>
    tube(
      [
        v(s * 0.008, -0.012, -0.054),
        v(s * 0.03, -0.03, -0.056),
        v(s * 0.052, floor, -0.05),
        v(s * 0.056, floor, 0),
        v(s * 0.0545, floor, 0.03),
      ],
      0.0016,
      6,
    );
  const plug = (s: number) =>
    alongZ(0.0035, 0.0035, 0.03, 0.044, 12).translate(s * 0.0545, floor, 0);
  const pin = (s: number) => alongZ(0.002, 0.002, 0.044, 0.052, 8).translate(s * 0.0545, floor, 0);
  // The emitter (−x) and receiver (+x) lenses in bright bezels on the arms' inner faces, at the beam.
  const mirror = (g: G, s: number) => (s < 0 ? g.rotateY(Math.PI) : g);
  const lens = (s: number) => mirror(alongX(0.0035, 0.0035, 0.039, 0.0398, 14), s);
  const bezel = (s: number) => mirror(alongX(0.005, 0.005, 0.0392, 0.04, 16), s);
  return {
    // The fork, its post down to the clamp, the clamp block.
    body: [
      arm(-1),
      arm(1),
      box(0.104, 0.012, 0.012, 0, 0.039, -0.054),
      box(0.014, 0.066, 0.012, 0, 0.0, -0.054),
      box(0.03, 0.036, 0.012, 0, -0.027, -0.054),
    ],
    rubber: [drum(P.radius, P.radius, -0.035, P.top, 32)],
    steel: [
      box(0.016, 0.01, 0.026, 0, -0.03, -0.043), // the arm from the clamp to the pad
      alongX(0.002, 0.002, 0.015, 0.024, 8).translate(0, -0.027, -0.054), // clamp screw
      drum(P.radius - 0.004, P.radius - 0.004, P.top, P.top + 0.0004, 32), // the strike ring
      pin(-1),
      pin(1),
      alongZ(0.0045, 0.0045, 0.05, 0.0525, 16).translate(0.046, 0.039, 0), // the lead's socket
    ],
    trim: [
      alongX(0.0055, 0.0055, 0.024, 0.03, 12).translate(0, -0.027, -0.054), // the screw's knob
      lead(-1),
      plug(-1), // black: the gate's lead
    ],
    'alarm-red': [lead(1), plug(1), box(0.01, 0.002, 0.002, 0.016, -0.0155, -0.0475)],
    'display-dark': [lens(-1), lens(1)].map((g) => g.translate(0, P.beam, 0)),
    aluminium: [bezel(-1), bezel(1)].map((g) => g.translate(0, P.beam, 0)),
    'led-red': [sphere(0.0035, -0.046, 0.039, 0.0505, 10)],
  };
};

export const ATWOOD_PROPS = {
  'atwood-pulley': scaled(() => [0.13, 0.13, 0.03], atwoodPulley),
  'atwood-string': scaled(() => [0.06, 0.02, 0.06], atwoodString),
  'atwood-masses': scaled((size) => [0.1, size[1] ?? 0.04, 0.05], atwoodMasses),
  'atwood-rider': scaled((size) => [0.044, size[1] ?? 0.003, 0.044], atwoodRider),
  'atwood-pad': scaled(() => [0.12, 0.09, 0.12], atwoodPad),
} as const satisfies Partial<Record<Prop, PropBuilder>>;
