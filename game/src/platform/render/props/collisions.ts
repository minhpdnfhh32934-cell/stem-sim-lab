import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { box, rod, type PropBuilder } from './parts';
import { alongX, alongZ, assemble, type Pieces, tube } from './pilot';

// Phase N8d (collisions): the air-track collision experiment's own pieces as school lab kit — the
// launcher's spring, glider A and glider B, and the four bumpers — each in its item's box (origin
// at the box's centre, floor at −h/2). Fronts: a student reads the face at +z (the launcher's speed
// scale, the gliders' letters). Exceptions, where the working end is where the track's mounts need
// it: glider A's bumper holder at its +x end (towards B), glider B's at −x (towards A), a bumper's
// working face and its loop or pad at +x with its stem at −x; the launcher's plunger at +x.
// The gate, timer, foot, masses and motion sensor are the pilots' (props/pilot.ts).

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** A model designed at its item's nominal size (the item's box), scaled uniformly to a size asked. */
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

// ---- the gliders [0.2, 0.06, 0.1] -----------------------------------------------------------

/** A thin bar on the glider's +z skirt face (a stroke of its letter), turned by `angle` about z. */
const stroke = (w: number, h: number, x: number, y: number, angle = 0) =>
  box(w, h, 0.001).rotateZ(angle).translate(x, y, 0.0475);

/** The letter A in strokes, 0.02 m tall, centred at (x, y). */
const letterA = (x: number, y: number) => [
  stroke(0.0025, 0.0215, x - 0.0042, y, 0.2),
  stroke(0.0025, 0.0215, x + 0.0042, y, -0.2),
  stroke(0.0075, 0.002, x, y - 0.0035),
];

/** The letter B in strokes, 0.02 m tall, centred at (x, y). */
const letterB = (x: number, y: number) => [
  stroke(0.0025, 0.02, x - 0.0036, y),
  stroke(0.0075, 0.002, x, y + 0.009),
  stroke(0.0075, 0.002, x, y),
  stroke(0.0075, 0.002, x, y - 0.009),
  stroke(0.0022, 0.0085, x + 0.0036, y + 0.0045),
  stroke(0.0022, 0.0085, x + 0.0036, y - 0.0045),
];

/**
 * A collision glider: an aluminium sleeve (its deck on top, its skirts astride the track, the
 * deck's underside at y 0), the black 0.1 m card on top in two clips, a mass peg out of each skirt
 * at x −0.04, 0 and 0.04, its letter in white on the front skirt; at the end towards its partner
 * the holder of one half of the bumper (a steel plate with its socket), at the other a rubber stop.
 * `holderAt` is the sign of x of the holder's end.
 */
export function collisionGliderPieces(letter: 'A' | 'B', holderAt: 1 | -1): Pieces {
  const s = holderAt;
  return {
    body: [
      box(0.196, 0.004, 0.094, 0, 0.002, 0),
      box(0.196, 0.032, 0.004, 0, -0.014, 0.045),
      box(0.196, 0.032, 0.004, 0, -0.014, -0.045),
    ],
    trim: [box(0.1, 0.026, 0.002, 0, 0.017, 0)],
    aluminium: [-1, 1].map((k) => box(0.008, 0.008, 0.008, k * 0.046, 0.008, 0)),
    steel: [
      ...[-0.04, 0, 0.04].flatMap((x) => [
        alongZ(0.003, 0.003, 0.047, 0.0495, 12).translate(x, 0, 0),
        alongZ(0.003, 0.003, -0.0495, -0.047, 12).translate(x, 0, 0),
      ]),
      // The bumper's holder: a plate across the end with a round socket for the bumper's stem.
      box(0.004, 0.03, 0.04, s * 0.096, -0.012, 0),
      s > 0
        ? alongX(0.006, 0.006, 0.088, 0.0995, 16).translate(0, -0.012, 0)
        : alongX(0.006, 0.006, -0.0995, -0.088, 16).translate(0, -0.012, 0),
    ],
    'display-dark': [
      s > 0
        ? alongX(0.0042, 0.0042, 0.0985, 0.0999, 16).translate(0, -0.012, 0)
        : alongX(0.0042, 0.0042, -0.0999, -0.0985, 16).translate(0, -0.012, 0),
    ],
    rubber: [box(0.003, 0.012, 0.03, -s * 0.0985, -0.012, 0)],
    'dial-white': letter === 'A' ? letterA(0, -0.017) : letterB(0, -0.017),
  };
}

// ---- the launcher's spring [0.06, 0.03, 0.03] -----------------------------------------------

/**
 * The launcher spring: a barrel with a thumb knob at −x, the coil spring out of it with its
 * plunger and cap at +x (the end that pushes glider A), and on the front (+z) a white speed scale
 * with four notch ticks (0.2, 0.3, 0.4, 0.5 m/s).
 */
function launcherPieces(): Pieces {
  const turns = 7;
  const per = 12;
  const R = 0.0075;
  const coil: THREE.Vector3[] = [v(-0.004, 0, 0)];
  for (let i = 0; i <= turns * per; i++) {
    const a = (i / per) * TAU;
    coil.push(v(-0.002 + (0.026 * i) / (turns * per), R * Math.cos(a), R * Math.sin(a)));
  }
  return {
    body: [alongX(0.012, 0.012, -0.024, -0.004, 24)],
    trim: [
      alongX(0.0145, 0.0145, -0.03, -0.024, 24),
      // One tick a notch: 0.2, 0.3, 0.4 and 0.5 m/s.
      ...[0, 1, 2, 3].map((i) => box(0.0007, 0.0065, 0.0004, -0.0205 + i * 0.0045, 0, 0.0124)),
    ],
    steel: [tube(coil, 0.0012, 5), alongX(0.0025, 0.0025, 0.022, 0.027, 10)],
    aluminium: [alongX(0.009, 0.009, 0.027, 0.0295, 20)],
    'dial-white': [box(0.019, 0.009, 0.001, -0.0135, 0, 0.0119)],
  };
}

// ---- the bumpers [0.03, 0.04, 0.05] ---------------------------------------------------------

/** A bumper's stem into the glider's socket (−x) and the aluminium flange that seats against it. */
const bumperStem = (): Pieces => ({
  steel: [alongX(0.003, 0.003, -0.015, -0.006, 12)],
  aluminium: [alongX(0.0068, 0.0068, -0.007, -0.0055, 16)],
});

/** An oval loop of wire in the x–z plane at height y, radii (rx, rz), centred at x = cx. */
function ovalLoop(
  cx: number,
  y: number,
  rx: number,
  rz: number,
  wire: number,
): THREE.BufferGeometry {
  const n = 28;
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const a = ((i % n) / n) * TAU;
    return v(cx + rx * Math.cos(a), y, rz * Math.sin(a));
  });
  return tube(points, wire, 5);
}

/** A steel loop bumper: three ovals of spring-steel wire stacked, tied by two struts at the tip. */
const loopBumper = (): Pieces => {
  const rx = 0.011;
  const cx = 0.002;
  return {
    body: [
      ...[-0.011, 0, 0.011].map((y) => ovalLoop(cx, y, rx, 0.02, 0.0016)),
      ...[-1, 1].map((k) =>
        rod(0.0016, v(cx + rx, -0.011, k * 0.003), v(cx + rx, 0.011, k * 0.003), 6),
      ),
    ],
    ...bumperStem(),
  };
};

/** A rubber pad on its aluminium plate, ribbed across its face. */
const padBumper = (): Pieces => ({
  body: [box(0.012, 0.034, 0.044, 0.002, 0, 0)],
  rubber: [-2, -1, 0, 1, 2].map((i) => box(0.002, 0.034, 0.0032, 0.0085, 0, i * 0.0085)),
  ...bumperStem(),
  trim: [box(0.003, 0.038, 0.048, -0.0055, 0, 0)],
});

/** A Velcro pad: a black backing with a field of small hooks on its face. */
const velcroBumper = (): Pieces => {
  const hooks = [-2, -1, 0, 1, 2].flatMap((row) =>
    Array.from({ length: 9 }, (_, i) =>
      box(0.0035, 0.0016, 0.0016, 0.0058, row * 0.006, (i - 4) * 0.0044),
    ),
  );
  return {
    body: [box(0.009, 0.034, 0.044, 0.0005, 0, 0)],
    rubber: hooks,
    ...bumperStem(),
    trim: [box(0.003, 0.038, 0.048, -0.0055, 0, 0)],
  };
};

export const COLLISION_PROPS = {
  'launcher-spring': sized([0.06, 0.03, 0.03], launcherPieces),
  'collision-glider-a': sized([0.2, 0.06, 0.1], () => collisionGliderPieces('A', 1)),
  'collision-glider-b': sized([0.2, 0.06, 0.1], () => collisionGliderPieces('B', -1)),
  'bumper-elastic': sized([0.03, 0.04, 0.05], loopBumper),
  'bumper-spring': sized([0.03, 0.04, 0.05], loopBumper),
  'bumper-pad': sized([0.03, 0.04, 0.05], padBumper),
  'bumper-velcro': sized([0.03, 0.04, 0.05], velcroBumper),
} satisfies Partial<Record<Prop, PropBuilder>>;
