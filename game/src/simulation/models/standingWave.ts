import type { SimulationModel } from '../SimulationModel';

// State slots.
const CLOCK = 0;
const FREQUENCY = 1; // the generator's frequency (Hz)
const AMPLITUDE = 2; // the string's largest swing, at an antinode (m)
const RESONANT = 3; // f_n = n·v/(2L) (Hz)
const SPEED = 4; // v = 2L·f_n/n (m/s)
const WAVELENGTH = 5; // λ_n = 2L/n (m)

const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['hangingMass', (m) => m > 0 && m <= 2, 'above 0 and at most 2 kg'],
  ['loops', (n) => Number.isInteger(n) && n >= 1 && n <= 8, 'a whole number from 1 to 8'],
  ['stringLength', (l) => l > 0 && l <= 3, 'above 0 and at most 3 m'],
  ['linearDensity', (u) => u > 0 && u <= 0.1, 'above 0 and at most 0.1 kg/m'],
  ['gravity', (g) => g > 0 && g <= 30, 'above 0 and at most 30 m/s²'],
  ['driveAmplitude', (a) => a > 0 && a <= 0.005, 'above 0 and at most 5 mm'],
  ['dampingRatio', (z) => z > 0 && z < 0.5, 'above 0 and below 0.5'],
  ['sweepTime', (t) => t > 0 && t <= 60, 'above 0 and at most 60 s'],
  ['holdTime', (t) => t >= 0 && t <= 60, 'from 0 to 60 s'],
];

/**
 * Phase N8d, what the apparatus as set up does (each absent: as it should be), as [input, default,
 * accepts, rule]:
 * - `pulleyHeight` h (m): the pulley's top above the spindle's height (the clamp not slid level).
 *   The string runs from the spindle to the pulley's top, √(L² + h²) long, not L.
 * - `hangerFree` 1 the hanger hangs free, 0 it rests on the bench (the pulley clamped turned back
 *   over the bench): the string is slack, T = 0.
 * - `vibratorClamp` 1 the generator's clamp screw tight, 0 loose: the case rocks on the bench, so
 *   the spindle end is a spring of stiffness `LOOSE_CLAMP` rather than a node.
 * - `driveLead` 1 the generator's lead is in the signal generator, 0 it is not: nothing drives
 *   the string.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  [
    'pulleyHeight',
    0,
    (h) => Number.isFinite(h) && Math.abs(h) < 0.5,
    'a height within 0.5 m of the spindle',
  ],
  ['hangerFree', 1, (x) => x === 0 || x === 1, '1 (hanging free) or 0 (resting on the bench)'],
  ['vibratorClamp', 1, (x) => x === 0 || x === 1, '1 (clamp tight) or 0 (clamp loose)'],
  ['driveLead', 1, (x) => x === 0 || x === 1, '1 (plugged in) or 0 (not plugged in)'],
];

/**
 * Stiffness (N/m) of a spindle end whose clamp is loose: an illustrative value, the case rocking
 * on the bench. A string whose end is held by a spring k behaves as if it were longer by T/k (to
 * first order, T ≪ k·L): that is its end correction.
 */
export const LOOSE_CLAMP = 500;

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Readonly<Record<string, number>>, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Standing wave setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Standing wave input "${id}" must be ${rule}, got ${value}`);
  return value;
}

function string(inputs: Readonly<Record<string, number>>) {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Standing wave input "${id}" is missing`);
    if (!accepts(value))
      throw new Error(`Standing wave input "${id}" must be ${rule}, got ${value}`);
  }
  // A hanger resting on the bench leaves the string slack: no tension, no wave.
  const tension =
    setup(inputs, 'hangerFree') === 1 ? (inputs.hangingMass ?? NaN) * (inputs.gravity ?? NaN) : 0;
  const v = Math.sqrt(tension / (inputs.linearDensity ?? NaN));
  // The string as it really lies: from the spindle to the pulley's top, plus the loose clamp's end
  // correction T/k.
  const h = setup(inputs, 'pulleyHeight');
  const L =
    Math.hypot(inputs.stringLength ?? NaN, h) +
    (setup(inputs, 'vibratorClamp') === 1 ? 0 : tension / LOOSE_CLAMP);
  const n = inputs.loops ?? NaN;
  const sweep = inputs.sweepTime ?? NaN;
  return {
    v,
    L,
    n,
    fn: (n * v) / (2 * L),
    driven: setup(inputs, 'driveLead') === 1,
    a: inputs.driveAmplitude ?? NaN,
    zeta: inputs.dampingRatio ?? NaN,
    sweep,
    end: sweep + (inputs.holdTime ?? NaN),
  };
}

type Str = ReturnType<typeof string>;

/** The generator's frequency at t: raised from 60 % of f_n to f_n over the sweep, then held. */
const frequencyAt = (s: Str, t: number) => s.fn * (0.6 + 0.4 * Math.min(t / s.sweep, 1));

function derive(state: Float64Array, s: Str, t: number): void {
  const f = frequencyAt(s, t);
  state[CLOCK] = t;
  state[FREQUENCY] = f;
  if (!s.driven) {
    state[AMPLITUDE] = 0; // not plugged in: nothing shakes the spindle
  } else if (s.fn === 0) {
    state[AMPLITUDE] = s.a; // a slack string just follows the spindle: no resonance
  } else {
    const r = f / s.fn;
    state[AMPLITUDE] = s.a / Math.hypot(1 - r * r, 2 * s.zeta * r);
  }
  state[RESONANT] = s.fn;
  state[SPEED] = (2 * s.L * s.fn) / s.n;
  state[WAVELENGTH] = (2 * s.L) / s.n;
}

/**
 * Standing waves on a string — a simplified teaching model (KNTT Vật lí 11, bài 13). A string of
 * `linearDensity` μ (kg/m) runs `stringLength` L (m) from a vibration generator over a pulley, a
 * `hangingMass` m giving it the tension T = m·g (`gravity` g). Waves travel along it at
 * v = √(T/μ); with both ends fixed, it stands with n loops when L = n·λ/2, at f_n = n·v/(2L).
 *
 * The run: the generator's frequency is raised steadily from 60 % of f_n (for the dialled number of
 * `loops` n) to f_n over `sweepTime` s and held `holdTime` s, as the student turns its knob until n
 * loops stand still and large. The swing at an antinode is the n-th mode's steady response to the
 * generator's `driveAmplitude` a, a/√((1 − r²)² + (2ζr)²), r = f/f_n (`dampingRatio` ζ,
 * illustrative); the other modes are left out. In closed form in time. A uniform, perfectly
 * flexible string, the generator's end a node, tension unchanged by the swing. Phase N8d: optional
 * setup inputs (`SETUP`: `pulleyHeight`, `hangerFree`, `vibratorClamp`, `driveLead`; absent, the
 * apparatus is as it should be) run the common wrong setups wrong.
 *
 * Variables: `clock` t (s), `frequency` f (Hz), `amplitude` (m), `resonantFrequency` f_n (Hz),
 * `waveSpeed` v = 2L·f_n/n (m/s), `wavelength` λ_n = 2L/n (m).
 */
export const standingWaveModel: SimulationModel = {
  id: 'waves.standing-string',
  inputs: [
    'hangingMass',
    'loops',
    'stringLength',
    'linearDensity',
    'gravity',
    'driveAmplitude',
    'dampingRatio',
    'sweepTime',
    'holdTime',
  ],
  variables: ['clock', 'frequency', 'amplitude', 'resonantFrequency', 'waveSpeed', 'wavelength'],
  predictions: ['resonantFrequency', 'waveSpeed', 'wavelength', 'frequencyPerLoop'],

  init(inputs, state) {
    state.fill(0);
    derive(state, string(inputs), 0);
  },

  step(state, dt, inputs) {
    const s = string(inputs);
    const t0 = state[CLOCK] ?? 0;
    const t1 = Math.min(t0 + dt, s.end);
    derive(state, s, t1);
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= string(inputs).end - 1e-12,

  /** The theory: f_n = n·v/(2L), v = √(T/μ), λ_n = 2L/n, and the slope v/(2L) of f_n against n. */
  predict(inputs) {
    const s = string(inputs);
    return {
      resonantFrequency: s.fn,
      waveSpeed: s.v,
      wavelength: (2 * s.L) / s.n,
      frequencyPerLoop: s.v / (2 * s.L),
    };
  },
};
