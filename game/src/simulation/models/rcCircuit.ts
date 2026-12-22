import type { SimulationModel } from '../SimulationModel';

/** How long each half of the run lasts, in time constants: charged for 5τ, then discharged for 5τ. */
const HALF = 5;
/** 1 − 1/e: the share of the supply a charging capacitor reaches in one time constant. */
const ONE_TAU = 1 - Math.exp(-1);

// State slots.
const CLOCK = 0;
const VOLTAGE = 1; // across the capacitor, U_C (V)
const CURRENT = 2; // through the resistor (A), + while charging
const CHARGE = 3; // on the capacitor, q = C·U_C (C)
const TAU_SEEN = 4; // when U_C first reached (1 − 1/e)·E while charging (s), 0 until it has
const SWITCH = 5; // 1 charging, −1 discharging

const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['supply', (e) => e > 0 && e <= 30, 'above 0 and at most 30 V'],
  ['resistance', (r) => r > 0 && r <= 1e6, 'above 0 and at most 1 MΩ'],
  ['capacitance', (c) => c > 0 && c <= 0.1, 'above 0 and at most 0.1 F'],
];

/**
 * Phase N8d, the apparatus as the hand set it up (each absent: as it should be), as [input,
 * default, accepts, rule]: `startVoltage` U_0 (V), what the capacitor still holds when the run
 * starts — 0 once it has been discharged, more when a run stopped halfway left it charged and no
 * lead was put across it; each of the supply's leads (`plusLead` the red, `minusLead` the black) 1
 * in its own post, 0 not plugged in, −1 in the other post.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['startVoltage', 0, (u) => u >= 0 && u < Infinity, 'finite and at least 0 V'],
  ['plusLead', 1, (x) => x === 1 || x === 0 || x === -1, '1 (in +), 0 (out) or −1 (in −)'],
  ['minusLead', 1, (x) => x === 1 || x === 0 || x === -1, '1 (in −), 0 (out) or −1 (in +)'],
  ['voltageSensor', 1, (x) => x === 1 || x === -1, '1 (clips the right way) or −1 (swapped)'],
  [
    'currentSensor',
    1,
    (x) => x === 1 || x === -1,
    '1 (in the loop the right way) or −1 (reversed)',
  ],
];

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Readonly<Record<string, number>>, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`RC circuit setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`RC circuit input "${id}" must be ${rule}, got ${value}`);
  return value;
}

function circuit(inputs: Readonly<Record<string, number>>) {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`RC circuit input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`RC circuit input "${id}" must be ${rule}, got ${value}`);
  }
  const E = inputs.supply ?? NaN;
  const R = inputs.resistance ?? NaN;
  const C = inputs.capacitance ?? NaN;
  const tau = R * C;
  if (tau > 20)
    throw new Error(
      `RC circuit: τ = RC = ${tau.toFixed(1)} s is too long to watch; choose a smaller R or C`,
    );
  const U0 = setup(inputs, 'startVoltage');
  const plus = setup(inputs, 'plusLead');
  const minus = setup(inputs, 'minusLead');
  if (plus === -1 && minus === -1) {
    throw new Error(
      'RC circuit: the supply’s leads are crossed — the electrolytic capacitor would be charged the wrong way round and damaged',
    );
  }
  if (plus !== 1 || minus !== 1) {
    throw new Error(
      'RC circuit: the supply is not connected (a lead is out, or both are in one post) — the loop is open and nothing would charge the capacitor',
    );
  }
  if (U0 >= E) {
    throw new Error(
      `RC circuit: the capacitor still holds ${U0.toFixed(2)} V, at least the supply's ${E} V — discharge it first`,
    );
  }
  // When U_C first reaches (1 − 1/e)·E: one τ from empty; sooner from U_0 (E − (E − U_0)·e^(−t/τ)
  // = (1 − 1/e)·E gives t = τ·(1 + ln(1 − U_0/E))); at once, from 63 % of E up.
  const share = U0 / E;
  const seen = share >= ONE_TAU ? 0 : tau * (1 + Math.log(1 - share));
  return {
    E,
    R,
    C,
    U0,
    tau,
    seen,
    half: HALF * tau,
    end: 2 * HALF * tau,
    sensorU: setup(inputs, 'voltageSensor'),
    sensorI: setup(inputs, 'currentSensor'),
  };
}

type Rc = ReturnType<typeof circuit>;

function derive(state: Float64Array, c: Rc, t: number): void {
  const charging = t < c.half;
  // Charging from U_0: U_C = E·(1 − e^(−t/τ)) + U_0·e^(−t/τ) (U_0 = 0: the empty capacitor's).
  const rise = (s: number) => c.E * (1 - Math.exp(-s / c.tau)) + c.U0 * Math.exp(-s / c.tau);
  const top = rise(c.half); // what it reached when the switch was turned over
  const u = charging ? rise(t) : top * Math.exp(-(t - c.half) / c.tau);
  state[CLOCK] = t;
  // What the sensors log: each its own way round (a sensor reversed logs the negative); the charge
  // is the capacitor's, whichever way a sensor reads.
  state[VOLTAGE] = c.sensorU * u;
  state[CURRENT] = c.sensorI * (charging ? (c.E - u) / c.R : -u / c.R);
  state[CHARGE] = c.C * u;
  state[TAU_SEEN] = t >= c.seen ? c.seen : 0; // U_C = (1 − 1/e)·E exactly at t = c.seen
  state[SWITCH] = charging ? 1 : -1;
}

/**
 * Charging and discharging a capacitor through a resistor — a simplified teaching model (KNTT Vật
 * lí 11, bài 21). An ideal `supply` E (V) charges a `capacitance` C (F) through a `resistance` R
 * (Ω): U_C = E·(1 − e^(−t/τ)), τ = R·C, the current (E − U_C)/R falling from E/R. After 5τ the
 * switch is turned over and C discharges through the same R: U_C = U_5τ·e^(−(t − 5τ)/τ), the
 * current reversed. The capacitor reaches (1 − 1/e) ≈ 63 % of E one time constant after the start,
 * and falls to 37 % of its start one τ into the discharge. A time constant longer than 20 s is
 * refused (too long to watch). In closed form in time.
 *
 * Phase N8d, the circuit as the hand set it up (each absent: as it should be): a capacitor not
 * discharged (`startVoltage` U_0 in V, below E) starts from U_0 — U_C = E − (E − U_0)·e^(−t/τ), the
 * first current (E − U_0)/R, the time to 63 % of E shorter (τ·(1 + ln(1 − U_0/E)), 0 from 63 % up);
 * the supply's leads (`plusLead`, `minusLead`) both crossed are refused (an electrolytic capacitor
 * charged backwards is damaged), one out or both in one post are refused (the loop is open); a
 * sensor the wrong way round (`voltageSensor`, `currentSensor` −1: its clips swapped, in the loop
 * reversed) logs the negative of what it measures — `voltage` and `current` below are what the
 * sensors log, `charge` is the capacitor's own.
 *
 * Variables: `clock` t (s), `voltage` U_C (V), `current` I (A), `charge` q (C),
 * `timeConstantSeen` (s: τ once U_C has reached 63 % of E, 0 before), `switchPosition` (±1).
 */
export const rcCircuitModel: SimulationModel = {
  id: 'electric.rc-circuit',
  inputs: ['supply', 'resistance', 'capacitance'],
  variables: ['clock', 'voltage', 'current', 'charge', 'timeConstantSeen', 'switchPosition'],
  predictions: ['timeConstant', 'peakCurrent', 'fullCharge', 'oneTauVoltage', 'halfTime'],

  init(inputs, state) {
    state.fill(0);
    derive(state, circuit(inputs), 0);
  },

  step(state, dt, inputs) {
    const c = circuit(inputs);
    const t0 = state[CLOCK] ?? 0;
    // Land exactly on the switch-over, so U_C's peak is sampled.
    const t1 = t0 < c.half ? Math.min(t0 + dt, c.half) : Math.min(t0 + dt, c.end);
    derive(state, c, t1 === c.half ? c.half - 1e-12 : t1);
    state[CLOCK] = t1;
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= circuit(inputs).end,

  /**
   * The theory: τ = R·C; the first current E/R; the full charge C·E; U_C one τ into charging,
   * (1 − 1/e)·E; and the half-time τ·ln 2 (to half of E, charging). Phase N8d, from a capacitor
   * still holding U_0: the physics of the setup as it stands — the first current (E − U_0)/R, U_C
   * one τ in E − (E − U_0)/e, the half-time τ·ln(2·(1 − U_0/E)) (0 from E/2 up); τ stays R·C, the
   * capacitor's own, which is what the measured time to 63 % then differs from.
   */
  predict(inputs) {
    const c = circuit(inputs);
    return {
      timeConstant: c.tau,
      peakCurrent: (c.E - c.U0) / c.R,
      fullCharge: c.C * c.E,
      oneTauVoltage: ONE_TAU * c.E + c.U0 * Math.exp(-1),
      halfTime: c.U0 >= c.E / 2 ? 0 : c.tau * Math.log(2 * (1 - c.U0 / c.E)),
    };
  },
};
