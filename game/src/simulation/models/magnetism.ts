import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

/** The magnetic constant μ0 (T·m/A): CODATA 2018, 1.25663706212 × 10⁻⁶. */
export const MU0 = 1.25663706212e-6;

function need(inputs: Inputs, id: string, accepts: (v: number) => boolean, rule: string): number {
  const value = inputs[id];
  if (value === undefined) throw new Error(`Magnetism input "${id}" is missing`);
  if (!accepts(value)) throw new Error(`Magnetism input "${id}" must be ${rule}, got ${value}`);
  return value;
}

// ---------------------------------------------------------------------------------------------
// A current balance: the force on a wire in a magnet's field

const W_CLOCK = 0;
const W_CURRENT = 1;
const W_FORCE = 2;
const W_READING = 3;
const W_SWITCH = 4;

function balance(inputs: Inputs) {
  const I = need(inputs, 'current', (v) => v >= 0 && v <= 5, '0–5 A');
  const L = need(inputs, 'wireLength', (v) => v > 0 && v <= 0.2, 'above 0, at most 0.2 m');
  const angle = need(inputs, 'angle', (v) => v >= 0 && v <= 180, '0–180°');
  const B = need(inputs, 'fieldStrength', (v) => v > 0 && v <= 1, 'above 0, at most 1 T');
  const g = need(inputs, 'gravity', (v) => v > 0 && v <= 20, 'above 0, at most 20 m/s²');
  const on = need(inputs, 'switchTime', (v) => v >= 0, 'at least 0 s');
  const duration = need(inputs, 'duration', (v) => v > on, 'after the switch closes');
  const sin = Math.sin((angle * Math.PI) / 180);
  // Phase N8d setup inputs, each optional (absent: as it should be).
  const zero = inputs.tareOffset ?? 0;
  if (!(Math.abs(zero) <= 1)) {
    throw new Error(`Magnetism input "tareOffset" must be within ±1 kg, got ${zero}`);
  }
  const field = inputs.fieldDirection ?? 1;
  if (field !== 1 && field !== -1) {
    throw new Error(`Magnetism input "fieldDirection" must be 1 or −1, got ${field}`);
  }
  const lead = inputs.supplyLead ?? 1;
  if (lead !== 1 && lead !== 0 && lead !== -1) {
    throw new Error(`Magnetism input "supplyLead" must be 1, 0 or −1, got ${lead}`);
  }
  // The force's sign (up on the wire = down on the magnet = the reading rises): the field's
  // direction times the current's. 0 when no current flows (a lead not plugged in).
  const sign = field * lead || 0; // (never −0)
  return { I: lead === 0 ? 0 : I, B, L, g, on, duration, sin, zero, sign, force: B * I * L * sin };
}

function weighed(state: Float64Array, b: ReturnType<typeof balance>, t: number) {
  const closed = t >= b.on;
  const pushed = closed ? b.sign * b.force : 0;
  state[W_CLOCK] = t;
  state[W_CURRENT] = closed ? b.I : 0;
  state[W_FORCE] = pushed;
  // The wire is pushed up, so the magnet on the pan is pushed down by as much: its reading rises
  // by F/g (kg), the balance settled at once; a balance not tared shows its zero error as well.
  state[W_READING] = b.zero + pushed / b.g;
  state[W_SWITCH] = closed ? 1 : 0;
}

/**
 * The force on a current in a magnetic field, with a current balance (KNTT Vật lí 12, bài 15–17)
 * — a simplified teaching model. A straight piece of wire of `wireLength` L (m) carries `current`
 * I (A) through the uniform field B (`fieldStrength`, T, hidden: the student finds it) between a
 * magnet's poles, at `angle` α (°) to it: F = B·I·L·sin α. The magnet stands on an electronic
 * balance; by Newton's third law the wire pushes it down as hard as the field pushes the wire up,
 * so the balance's reading rises by F/g (`gravity` g). The switch closes at `switchTime`. The field
 * is uniform over L and nothing outside it, the leads feel no force and the balance settles at once.
 *
 * Phase N8d — wrong setups, three optional inputs (absent: as it should be): `tareOffset` (kg, the
 * balance's zero error, added to every reading: a balance not tared with the magnet on), `fieldDirection`
 * (1, or −1 for the magnet stood with its poles the other way: the field, so the force, reverses and
 * the reading falls) and `supplyLead` (1 the supply's leads plugged in right, −1 crossed: the current
 * reverses, 0 not plugged in: no current flows). `force` is then the signed force on the wire
 * (+ up), `balanceReading` includes the zero error; `predict` stays the right setup's theory (what the
 * apparatus should give), so a run set up wrong disagrees with it.
 *
 * Variables: `clock` (s), `current` I (A), `force` F (N), `balanceReading` Δm (kg), `switch` (0/1).
 */
export const currentBalanceModel: SimulationModel = {
  id: 'magnetism.current-balance',
  // Phase N8d setup inputs, each optional (absent: as it should be): `tareOffset`, `fieldDirection`,
  // `supplyLead`.
  inputs: ['current', 'wireLength', 'angle', 'fieldStrength', 'gravity', 'switchTime', 'duration'],
  variables: ['clock', 'current', 'force', 'balanceReading', 'switch'],
  predictions: ['force', 'balanceReading', 'forcePerAmpere', 'field'],

  init(inputs, state) {
    state.fill(0);
    weighed(state, balance(inputs), 0);
  },

  step(state, dt, inputs) {
    const b = balance(inputs);
    const t0 = state[W_CLOCK] ?? 0;
    // Land on the switch, then on the end.
    const t1 = Math.min(t0 + dt, t0 < b.on ? b.on : b.duration);
    weighed(state, b, t1);
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[W_CLOCK] ?? 0) >= balance(inputs).duration,

  /** The theory: F = B·I·L·sin α; Δm = F/g; the slope of F against I, B·L·sin α; and B. */
  predict(inputs) {
    const b = balance(inputs);
    return {
      force: b.force,
      balanceReading: b.force / b.g,
      forcePerAmpere: b.B * b.L * b.sin,
      field: b.B,
    };
  },
};

// ---------------------------------------------------------------------------------------------
// Electromagnetic induction: a magnet through a coil

const I_TIME = 0;
const I_POSITION = 1;
const I_LINKAGE = 2;
const I_EMF = 3;
const I_CURRENT = 4;
const I_FIRST = 5;
const I_SECOND = 6;
const I_PEAK = 7;

/** (5/4)^(5/2): where a dipole on a loop's axis gives the largest dΦ/dz, at z = ±a/2. */
const PEAK_FACTOR = 1.25 ** 2.5;

/** An optional setup input (Phase N8d): its value, `fallback` when absent (as it should be). */
function setup(
  inputs: Inputs,
  id: string,
  fallback: number,
  accepts: (v: number) => boolean,
  rule: string,
): number {
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Magnetism input "${id}" must be ${rule}, got ${value}`);
  return value;
}

const lead = (x: number) => x === 1 || x === 0 || x === -1;

/**
 * What the data logger shows of the emf (Phase N8d): its sign (+1 right, −1 the sensor's leads
 * clipped crossed) or 0 (the leads not clipped on the coil, `sensorLead` 0, or the sensor in the
 * logger's channel B, `loggerLead` ≠ 1: it records nothing).
 */
function logged(inputs: Inputs): number {
  const sensor = setup(inputs, 'sensorLead', 1, lead, '1 (clipped right), 0 (not clipped) or −1');
  const channel = setup(inputs, 'loggerLead', 1, lead, '1 (channel A), 0 (not plugged) or −1');
  return channel === 1 ? sensor : 0;
}

function coil(inputs: Inputs) {
  const v = need(inputs, 'speed', (x) => x > 0 && x <= 5, 'above 0, at most 5 m/s');
  // sin θ of the track's slope, + down towards the far end (the foot under the near end raised).
  const tilt = setup(inputs, 'tilt', 0, (x) => x > -1 && x < 1, 'a sin θ between −1 and 1');
  const g = setup(inputs, 'gravity', 9.81, (x) => x > 0 && x <= 20, 'above 0, at most 20 m/s²');
  const sign = logged(inputs);
  const N = need(inputs, 'turns', (x) => x >= 1 && x <= 5000, '1–5000 turns');
  // Its sign picks the pole that leads: 1 north first, −1 south first.
  const pole =
    need(
      inputs,
      'polarity',
      (x) => x !== 0 && Math.abs(x) <= 1,
      '1 (north pole first) or −1 (south pole first)',
    ) > 0
      ? 1
      : -1;
  const a = need(inputs, 'coilRadius', (x) => x > 0 && x <= 0.2, 'above 0, at most 0.2 m');
  const m = need(inputs, 'magnetMoment', (x) => x > 0 && x <= 100, 'above 0, at most 100 A·m²');
  const z0 = need(inputs, 'startDistance', (x) => x > a, 'farther than the coil’s radius');
  const R = need(inputs, 'circuitResistance', (x) => x > 0, 'above 0 Ω');
  const lapse = need(inputs, 'timeLapse', (x) => x > 0, 'above 0');
  // The slope's pull on the carriage, g·sin θ (a frictionless track): z = −z0 + v·t + ½·acc·t².
  const acc = g * tilt;
  // It must still get out of the coil: its speed there, √(v² + 4·acc·z0), must be real.
  if (!(v * v + 4 * acc * z0 > 0)) {
    throw new Error(
      `Magnetism input "tilt" is too steep: the magnet stops before it leaves the coil (v ${v} m/s, g·sin θ ${acc} m/s²)`,
    );
  }
  // The time to cover d from the start: ½·acc·t² + v·t = d, t = 2d/(v + √(v² + 2·acc·d)).
  const timeAt = (d: number) => (2 * d) / (v + Math.sqrt(v * v + 2 * acc * d));
  const duration = timeAt(2 * z0);
  const k = 0.5 * MU0 * m * a * a * pole; // Φ = k/(z² + a²)^(3/2), per turn
  const flux = (z: number) => k / (z * z + a * a) ** 1.5;
  // e = −N·dΦ/dt = −N·u·dΦ/dz = 3·N·u·k·z/(z² + a²)^(5/2), u the magnet's speed at z
  const speedAt = (z: number) => Math.sqrt(Math.max(0, v * v + 2 * acc * (z + z0)));
  const emf = (z: number) => (3 * N * speedAt(z) * k * z) / (z * z + a * a) ** 2.5;
  const peak = (3 * MU0 * m * N * v) / (4 * a * a * PEAK_FACTOR);
  return { v, N, a, z0, R, lapse, duration, acc, sign, flux, emf, peak, timeAt };
}

function moved(state: Float64Array, c: ReturnType<typeof coil>, t: number) {
  const z = -c.z0 + c.v * t + 0.5 * c.acc * t * t;
  const e = c.emf(z);
  state[I_TIME] = t;
  state[I_POSITION] = z;
  state[I_LINKAGE] = c.N * c.flux(z);
  // The logger shows the emf with its sign (or nothing); the galvanometer's current is the true e/R.
  state[I_EMF] = e * c.sign;
  state[I_CURRENT] = e / c.R;
}

/**
 * Electromagnetic induction: a bar magnet through a coil (KNTT Vật lí 12, bài 16–18) — a simplified
 * teaching model. A magnet of moment m (`magnetMoment`, A·m², illustrative), taken as a point
 * dipole, moves at constant `speed` v (m/s) along the axis of a coil of `turns` N and radius a
 * (`coilRadius`, m), from `startDistance` z0 before its centre to z0 past it, north pole first
 * (`polarity` > 0) or south pole first (< 0). The flux through each turn is the dipole's exact flux,
 * Φ = μ0·m·a²/(2·(z² + a²)^(3/2)) (turns all at the coil's centre); e = −N·dΦ/dt: a pulse of one
 * sign as the magnet comes in (flux rising: Lenz), of the other as it leaves, each peaking at
 * |z| = a/2 with |e| = 3·μ0·m·N·v/(4·a²·(5/4)^(5/2)) — proportional to N and to v. The current
 * through the galvanometer is e/R (`circuitResistance`, coil and meter; the coil's self-inductance
 * neglected). Time is slowed (`timeLapse` < 1); the two peaks are caught exactly.
 *
 * Variables: `labTime` (s), `magnetPosition` z (m), `fluxLinkage` N·Φ (Wb), `emf` e (V),
 * `current` (A), `firstPeak` and `secondPeak` (V: the pulses' peaks, signed, 0 until passed),
 * `peakEmf` (V: the larger size seen so far).
 *
 * Phase N8d: the apparatus as the hand set it up — each input optional (absent: as it should be),
 * never overriding a parameter. `tilt` (sin θ, + down towards the far end; a levelling foot off
 * level) adds the slope's pull g·sin θ (`gravity`, m/s², 9.81 when absent): the magnet speeds up
 * or slows on its way, u(z) = √(v² + 2·g·sin θ·(z + z0)), so the emf there is that of speed u (the
 * pulses are read at z = ∓a/2 as before, and differ in size); a slope up that would stop the
 * magnet before it leaves the coil is refused with the reason. `sensorLead` (1 clipped right, −1
 * crossed, 0 not clipped) and `loggerLead` (1 in channel A, 0 not plugged, −1 in channel B): the
 * logger shows e with its sign reversed when the sensor's leads are crossed, and nothing (0) when
 * the leads are not clipped or the sensor is not in channel A; the galvanometer's current is the
 * true e/R either way. The theory is always the level track, leads right.
 */
export const inductionModel: SimulationModel = {
  id: 'magnetism.induction',
  inputs: [
    'speed',
    'turns',
    'polarity',
    'coilRadius',
    'magnetMoment',
    'startDistance',
    'circuitResistance',
    'timeLapse',
  ],
  variables: [
    'labTime',
    'magnetPosition',
    'fluxLinkage',
    'emf',
    'current',
    'firstPeak',
    'secondPeak',
    'peakEmf',
  ],
  predictions: ['peakEmf', 'firstPeak', 'secondPeak', 'peakPerSpeed', 'fluxLinkage'],

  init(inputs, state) {
    state.fill(0);
    moved(state, coil(inputs), 0);
    state[I_PEAK] = Math.abs(state[I_EMF] ?? 0);
  },

  step(state, dt, inputs) {
    const c = coil(inputs);
    const time = state[I_TIME] ?? 0;
    if (!(time < c.duration)) return 0;
    const next = Math.min(time + c.lapse * dt, c.duration);
    // The pulses peak where the magnet is a/2 from the centre: caught exactly when passed.
    for (const [z, slot] of [
      [-c.a / 2, I_FIRST],
      [c.a / 2, I_SECOND],
    ] as const) {
      const at = c.timeAt(z + c.z0);
      if (time < at && next >= at) state[slot] = c.emf(z) * c.sign;
    }
    moved(state, c, next);
    state[I_PEAK] = Math.max(
      state[I_PEAK] ?? 0,
      Math.abs(state[I_EMF] ?? 0),
      Math.abs(state[I_FIRST] ?? 0),
      Math.abs(state[I_SECOND] ?? 0),
    );
    return (next - time) / c.lapse;
  },

  isComplete: (state, inputs) => (state[I_TIME] ?? 0) >= coil(inputs).duration,

  /**
   * The theory: the peak size 3·μ0·m·N·v/(4·a²·(5/4)^(5/2)); the first and second peaks with their
   * signs (−, then + for north pole first); the slope of the peak against v; and N·Φ with the magnet
   * at the coil's centre, μ0·m·N/(2a).
   */
  predict(inputs) {
    // The theory is the level track at the launcher's speed with the leads right: the setup inputs
    // (tilt, sensorLead, loggerLead) are what the run gets wrong, never the theory.
    const c = coil({ ...inputs, tilt: 0, sensorLead: 1, loggerLead: 1 });
    const sign = Math.sign(c.emf(c.a / 2));
    return {
      peakEmf: c.peak,
      firstPeak: -sign * c.peak,
      secondPeak: sign * c.peak,
      peakPerSpeed: c.peak / c.v,
      fluxLinkage: c.N * c.flux(0),
    };
  },
};
