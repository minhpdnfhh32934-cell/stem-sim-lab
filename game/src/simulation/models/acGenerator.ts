import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['frequency', (f) => f > 0 && f <= 10, 'above 0 and at most 10 Hz'],
  ['turns', (n) => Number.isInteger(n) && n >= 1 && n <= 2000, 'a whole number from 1 to 2000'],
  ['field', (b) => b > 0 && b <= 2, 'above 0 and at most 2 T'],
  ['area', (a) => a > 0 && a <= 0.1, 'above 0 and at most 0.1 m²'],
  ['periods', (p) => Number.isInteger(p) && p >= 1 && p <= 20, 'a whole number from 1 to 20'],
];

function refuseInvalid(inputs: Inputs): void {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`AC generator input "${id}" is missing`);
    if (!accepts(value))
      throw new Error(`AC generator input "${id}" must be ${rule}, got ${value}`);
  }
}

/** The peak emf E₀ = NBAω (V), from the settings: the textbook value, the theory's. */
export const peakEmf = (inputs: Inputs) =>
  (inputs.turns ?? NaN) *
  (inputs.field ?? NaN) *
  (inputs.area ?? NaN) *
  2 *
  Math.PI *
  (inputs.frequency ?? NaN);

/**
 * Phase N8d, the apparatus as the hand set it up. The pole faces are 0.12 m tall along the axle
 * and the field is taken as uniform between them and nil outside (the fringe field is ignored);
 * the coil is square, √A on a side.
 */
export const POLE_HEIGHT = 0.12;
/**
 * A slack belt slips: the coil turns at this share of the motor's speed (a modelling assumption,
 * not a measured value of a real belt).
 */
export const SLACK_BELT_RATIO = 0.9;

/**
 * The share of the coil's area that lies in the field when it sits `centreOffset` m off the
 * middle of the poles along the axle: the overlap of [d − h/2, d + h/2] with the poles'
 * [−H/2, H/2], over h (h = √A, H = POLE_HEIGHT). 1 while the coil is inside the poles.
 */
export function fieldShare(inputs: Inputs): number {
  const h = Math.sqrt(inputs.area ?? NaN);
  const d = Math.abs(inputs.centreOffset ?? 0);
  return Math.min(h, (POLE_HEIGHT + h) / 2 - d) / h;
}

/** The coil's turns a second: the motor's, or `SLACK_BELT_RATIO` of it with the belt slack. */
const coilFrequency = (inputs: Inputs) =>
  (inputs.frequency ?? NaN) * ((inputs.beltTight ?? 1) === 0 ? SLACK_BELT_RATIO : 1);

/**
 * What the logger records as the coil's: +1 as wired, −1 with the magnets turned end for end or
 * the sensor's clips swapped (both: +1 again), 0 with the sensor not clipped on or not plugged in.
 */
const polarity = (inputs: Inputs) =>
  (inputs.poleOrder ?? 1) * (inputs.sensorLead ?? 1) * (inputs.loggerPlug ?? 1) + 0; // never −0

const TIME = 0;
const ANGLE = 1;
const LINKAGE = 2;
const EMF = 3;
const RMS = 4;

function at(state: Float64Array, inputs: Inputs, t: number): void {
  const w = 2 * Math.PI * coilFrequency(inputs);
  const sign = polarity(inputs);
  const nba = (inputs.turns ?? NaN) * (inputs.field ?? NaN) * (inputs.area ?? NaN);
  const share = sign * fieldShare(inputs);
  const e0 = nba * w * share;
  state[TIME] = t;
  state[ANGLE] = ((w * t * 180) / Math.PI) % 360;
  state[LINKAGE] = nba * share * Math.cos(w * t) + 0; // + 0: never −0
  state[EMF] = e0 * Math.sin(w * t) + 0;
  // The rms so far, from the exact mean of sin² over [0, t]: ½ − sin(2ωt)/(4ωt).
  state[RMS] = t > 0 ? Math.abs(e0) * Math.sqrt(0.5 - Math.sin(2 * w * t) / (4 * w * t)) : 0;
}

/** The setup inputs, each optional (absent: as it should be), refused when out of their domain. */
const SETUP: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['poleOrder', (v) => v === 1 || v === -1, '1 or −1'],
  ['sensorLead', (v) => v === 1 || v === 0 || v === -1, '1, 0 or −1'],
  ['loggerPlug', (v) => v === 1 || v === 0, '1 or 0'],
  ['beltTight', (v) => v === 1 || v === 0, '1 or 0'],
];

function refuseSetup(inputs: Inputs): void {
  for (const [id, accepts, rule] of SETUP) {
    const value = inputs[id];
    if (value !== undefined && !accepts(value))
      throw new Error(`AC generator setup input "${id}" must be ${rule}, got ${value}`);
  }
  const share = fieldShare(inputs);
  if (!(share > 0))
    throw new Error(
      `AC generator input "centreOffset" puts the coil outside the poles (got ${inputs.centreOffset} m)`,
    );
}

/**
 * The AC generator: a coil of `turns` turns and area `area` turns `frequency` times a second in a
 * uniform magnetic field `field`. Its flux linkage NΦ = NBA cos ωt changes, and Faraday's law gives
 * the emf ε = −d(NΦ)/dt = NBAω sin ωt: an alternating voltage of peak NBAω and frequency f, rms
 * E₀/√2 over whole turns. The coil starts face-on to the field (flux greatest, emf zero). Exact,
 * for `periods` turns.
 *
 * Phase N8d, set up by hand (each input optional: absent, as it should be; the theory stays the
 * textbook's from the settings, so the run shows how far the setup is off it):
 * - `centreOffset` (m): the coil slid that far along the axle off the middle of the poles; only
 *   the share of its area still between them (`fieldShare`) cuts the field, so ε and NΦ scale by it;
 * - `beltTight` 0: a slack belt slips, the coil turns at `SLACK_BELT_RATIO` of the motor's speed
 *   (peak and frequency both fall; a run of `periods` turns lasts longer);
 * - `poleOrder` −1: the magnet pair fitted end for end, N and S swapped, the field reversed;
 * - `sensorLead` 1 / −1 / 0: the sensor's clips on the right brushes / swapped / not on, and
 *   `loggerPlug` 0: not plugged into the logger. Reversed (the product of the signs is −1), the
 *   trace is upside down, its peak the same; unconnected (0) the logger records 0 V.
 *
 * Variables: `time` (s), `angle` (° of the coil from face-on), `linkage` (NΦ, Wb), `emf` (V),
 * `rms` (V, over the run so far).
 */
export const acGeneratorModel: SimulationModel = {
  id: 'physics.ac-generator',
  inputs: ['frequency', 'turns', 'field', 'area', 'periods'],
  variables: ['time', 'angle', 'linkage', 'emf', 'rms'],
  predictions: ['peak', 'rms', 'linkage'],

  init(inputs, state) {
    refuseInvalid(inputs);
    refuseSetup(inputs);
    state.fill(0);
    at(state, inputs, 0);
  },

  step(state, dt, inputs) {
    const end = (inputs.periods ?? NaN) / coilFrequency(inputs);
    const time = state[TIME] ?? 0;
    if (!(time < end)) return 0;
    const h = Math.min(dt, end - time);
    at(state, inputs, time + h);
    return h;
  },

  isComplete: (state, inputs) =>
    (state[TIME] ?? 0) >= (inputs.periods ?? NaN) / coilFrequency(inputs) - 1e-12,

  predict(inputs) {
    refuseInvalid(inputs);
    const e0 = peakEmf(inputs);
    return {
      peak: e0,
      rms: e0 / Math.SQRT2,
      linkage: (inputs.turns ?? NaN) * (inputs.field ?? NaN) * (inputs.area ?? NaN),
    };
  },
};
