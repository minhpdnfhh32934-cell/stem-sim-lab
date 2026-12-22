import type { SimulationModel } from '../SimulationModel';

// State slots.
const CLOCK = 0;
const SENSOR = 1; // the light sensor's position across the screen from the centre (m)
const INTENSITY = 2; // relative intensity there, I/I0
const SPACING = 3; // the fringe spacing i = λ·D/a (m)
const TEN = 4; // the width of 10 fringes, 10·i (m)
const WAVELENGTH = 5; // λ worked back from the fringes, i·a/D (m)

const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['wavelength', (l) => l >= 3.8e-7 && l <= 7.8e-7, 'from 380 to 780 nm (visible light)'],
  ['slitSeparation', (a) => a > 0 && a <= 0.005, 'above 0 and at most 5 mm'],
  ['slitWidth', (b) => b > 0 && b <= 0.001, 'above 0 and at most 1 mm'],
  ['screenDistance', (d) => d > 0 && d <= 5, 'above 0 and at most 5 m'],
  ['scanSpan', (s) => s > 0 && s <= 0.2, 'above 0 and at most 0.2 m'],
  ['scanTime', (t) => t > 0 && t <= 60, 'above 0 and at most 60 s'],
];

/**
 * The laser beam's 1/e² radius at the slits (m): an assumption — a small diode laser module's beam
 * is about 1 mm across there. Only the beam-offset mistake uses it.
 */
export const BEAM_RADIUS = 0.5e-3;

/**
 * Phase N8d, what the apparatus as set up does (each absent: as it should be), as [input, default,
 * accepts, rule]: `beamOffset` how far the beam's axis is from the middle between the slits (m, +
 * towards the slit at +a/2: the laser slid off its centre); `slitTilt` the angle (rad) the slit
 * card is turned from square to the beam, about the vertical; `laserForward` 1 the laser points at
 * the slits, 0 it is fitted the wrong way round, its beam leaving the other way.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['beamOffset', 0, (x) => Number.isFinite(x), 'a finite distance in m'],
  ['slitTilt', 0, (x) => Math.abs(x) < 1, 'an angle in rad within ±1 (about ±57°)'],
  ['laserForward', 1, (x) => x === 0 || x === 1, '1 (towards the slits) or 0 (turned away)'],
];

function setup(inputs: Readonly<Record<string, number>>, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Double slit setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Double slit input "${id}" must be ${rule}, got ${value}`);
  return value;
}

function slits(inputs: Readonly<Record<string, number>>) {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Double slit input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`Double slit input "${id}" must be ${rule}, got ${value}`);
  }
  const a = inputs.slitSeparation ?? NaN;
  const b = inputs.slitWidth ?? NaN;
  if (!(b < a)) throw new Error('Double slit: each slit must be narrower than their separation');
  if (setup(inputs, 'laserForward') === 0) {
    throw new Error(
      'Double slit: the laser is fitted the wrong way round — its beam leaves away from the slits, so no light reaches them or the screen',
    );
  }
  // The slit card turned by θ shows the beam a projected separation a·cos θ and width b·cos θ.
  const cos = Math.cos(setup(inputs, 'slitTilt'));
  const x = setup(inputs, 'beamOffset');
  if (Math.abs(x) - a / 2 > 2 * BEAM_RADIUS) {
    throw new Error(
      'Double slit: the beam misses both slits (it is more than two beam radii from the nearer), so no fringes form',
    );
  }
  // A Gaussian beam of 1/e² radius w lights the slit at ±a/2 with r ∝ exp(−2·(a/2 ∓ x)²/w²); r0 is
  // the same for a centred beam, so the pattern is scaled to be cos²(…) when it is centred.
  const w2 = BEAM_RADIUS * BEAM_RADIUS;
  return {
    lambda: inputs.wavelength ?? NaN,
    a,
    b,
    aEff: a * cos,
    bEff: b * cos,
    r1: Math.exp((-2 * (a / 2 - x) ** 2) / w2),
    r2: Math.exp((-2 * (a / 2 + x) ** 2) / w2),
    r0: Math.exp((-2 * (a / 2) ** 2) / w2),
    D: inputs.screenDistance ?? NaN,
    span: inputs.scanSpan ?? NaN,
    time: inputs.scanTime ?? NaN,
  };
}

type Slits = ReturnType<typeof slits>;

/** Relative intensity at y on the screen: two-slit fringes under one slit's diffraction envelope. */
export function fringeIntensity(s: Slits, y: number): number {
  const phase = (Math.PI * s.aEff * y) / (s.lambda * s.D);
  const spread = (Math.PI * s.bEff * y) / (s.lambda * s.D);
  const envelope = spread === 0 ? 1 : (Math.sin(spread) / spread) ** 2;
  // Both slits lit alike: cos²φ. Lit unequally (r1, r2): the fringes keep their places and lose
  // contrast, I ∝ r1 + r2 + 2·√(r1·r2)·cos 2φ.
  const fringes =
    s.r1 === s.r2
      ? Math.cos(phase) ** 2
      : (s.r1 + s.r2 + 2 * Math.sqrt(s.r1 * s.r2) * Math.cos(2 * phase)) / (4 * s.r0);
  return fringes * envelope;
}

/** The pattern for these inputs (validated), for the renderer: I/I0 at y (m). */
export function doubleSlitPattern(inputs: Readonly<Record<string, number>>): (y: number) => number {
  const s = slits(inputs);
  return (y) => fringeIntensity(s, y);
}

function derive(state: Float64Array, s: Slits, t: number): void {
  const y = -s.span / 2 + (s.span * t) / s.time;
  const i = (s.lambda * s.D) / s.aEff;
  state[CLOCK] = t;
  state[SENSOR] = y;
  state[INTENSITY] = fringeIntensity(s, y);
  state[SPACING] = i;
  state[TEN] = 10 * i;
  state[WAVELENGTH] = (i * s.a) / s.D;
}

/**
 * Young's double slit with a laser — a simplified teaching model (KNTT Vật lí 11, bài 12). Light
 * of `wavelength` λ (m) passes two slits `slitSeparation` a apart, each `slitWidth` b wide, onto a
 * screen `screenDistance` D away. Far-field (Fraunhofer) and small angles: the bright fringes are
 * i = λ·D/a apart, and the intensity across the screen is I/I0 = cos²(π·a·y/(λD)) ×
 * [sin(π·b·y/(λD))/(π·b·y/(λD))]². The run: a light sensor crosses the screen, `scanSpan` m centred
 * on the central fringe, in `scanTime` s, reading the intensity where it is. In closed form.
 * Monochromatic coherent light, ideal slits, a flat screen.
 *
 * Phase N8d setup inputs, each optional (absent: as it should be; SETUP): `beamOffset` (the beam
 * off the middle: the slits lit unequally by a Gaussian beam, the fringes keep their places and
 * lose contrast), `slitTilt` (the slit card off square: separation and width × cos θ, so i =
 * λD/(a·cos θ) while λ worked back with the label's a is λ/cos θ), `laserForward` (0: fitted the
 * wrong way round, refused with the reason).
 *
 * Variables: `clock` t (s), `sensor` y (m), `intensity` I/I0, `fringeSpacing` i (m), `tenFringes`
 * 10·i (m), `wavelengthFromFringes` i·a/D (m).
 */
export const doubleSlitModel: SimulationModel = {
  id: 'optics.double-slit',
  inputs: ['wavelength', 'slitSeparation', 'slitWidth', 'screenDistance', 'scanSpan', 'scanTime'],
  variables: [
    'clock',
    'sensor',
    'intensity',
    'fringeSpacing',
    'tenFringes',
    'wavelengthFromFringes',
  ],
  predictions: ['fringeSpacing', 'tenFringes', 'wavelengthFromFringes', 'spacingSlope'],

  init(inputs, state) {
    state.fill(0);
    derive(state, slits(inputs), 0);
  },

  step(state, dt, inputs) {
    const s = slits(inputs);
    const t0 = state[CLOCK] ?? 0;
    const t1 = Math.min(t0 + dt, s.time);
    derive(state, s, t1);
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= (inputs.scanTime ?? NaN),

  /** The theory: i = λD/a, 10·i, λ, and the slope λ/a of i against D. */
  predict(inputs) {
    const s = slits(inputs);
    // The slits as they stand: a card turned off square has the separation a·cos θ.
    const i = (s.lambda * s.D) / s.aEff;
    return {
      fringeSpacing: i,
      tenFringes: 10 * i,
      wavelengthFromFringes: s.lambda,
      spacingSlope: s.lambda / s.aEff,
    };
  },
};
