import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

// State slots.
const CLOCK = 0;
const FALL = 1; // how far the heavier side has fallen (m)
const V = 2;
const A = 3;
const TENSION_LIGHT = 4; // the string's pull on the lighter side (N)
const TENSION_HEAVY = 5;
const BLOCKED = 6; // 1 while the card is in the gate's beam
const DT = 7; // how long the beam was blocked (s), 0 until the card has left it
const GATE_SPEED = 8; // L/Δt (m/s), 0 until known
const FALL_TIME = 9; // the timer: from release to the pad (s), 0 until it lands
const MEASURED_A = 10; // 2·h/t² (m/s²), 0 until it lands
const G_ESTIMATE = 11; // a·(2M + Δm)/Δm (m/s²), 0 until it lands
const LANDED = 12;
const MASS_RATIO = 13; // Δm/(2M + Δm)

interface Machine {
  readonly a: number;
  readonly g: number;
  readonly light: number;
  readonly heavy: number;
  readonly drop: number;
  readonly card: number;
  /** The gate's beam, as a fall: the card's centre crosses it there. */
  readonly gate: number;
  readonly ratio: number;
}

const positive = (x: number) => x > 0 && x < Infinity;

/**
 * What the model accepts, as [input, accepts, rule]; anything else is refused with its reason,
 * never clamped (each check fails for NaN and ±∞).
 */
const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['mass', positive, 'above 0 kg and finite'],
  ['extraMass', positive, 'above 0 kg (the right side heavier) and finite'],
  ['pulleyMass', (m) => m >= 0 && m < Infinity, 'at least 0 kg and finite'],
  ['gravity', positive, 'above 0 m/s² and finite'],
  ['dropHeight', positive, 'above 0 m and finite'],
  ['cardLength', positive, 'above 0 m and finite'],
  ['gateAbovePad', positive, 'above 0 m and finite'],
];

const lead = (x: number) => x === 1 || x === 0 || x === -1;

/**
 * Phase N8d setup inputs, each optional (absent: as it should be), as [input, default, accepts,
 * rule]: `trim` the net weight, as a mass (kg), the trim screw leaves on the right side on top of
 * the rider (0: friction exactly made up; below 0: not made up, so the pair is held back);
 * `riderSide` 1 the rider on the right mass, −1 on the left one (the pair hung the wrong way
 * round); `stopLead` and `gateLead` each lead of the pad: 1 in its own timer socket, 0 not
 * plugged in, −1 in the other one's.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['trim', 0, (x) => Number.isFinite(x), 'a finite mass in kg'],
  ['riderSide', 1, (x) => x === 1 || x === -1, '1 (right) or −1 (left)'],
  ['stopLead', 1, lead, '1 (in the stop socket), 0 (not plugged in) or −1 (in the gate socket)'],
  ['gateLead', 1, lead, '1 (in the gate socket), 0 (not plugged in) or −1 (in the stop socket)'],
];

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Inputs, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Atwood setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Atwood input "${id}" must be ${rule}, got ${value}`);
  return value;
}

/**
 * What the timer's stop socket sees, as a time of the run: the pad (`landing`) with its own lead
 * in it, the gate's beam first cut (`enter`) with the gate's lead in it instead, or nothing (NaN).
 */
function stopTime(inputs: Inputs, land: number, enter: number): number {
  if (setup(inputs, 'stopLead') === 1) return land;
  return setup(inputs, 'gateLead') === -1 ? enter : NaN;
}

/**
 * Whether the timer's gate socket sees the card: the gate's own lead is in it (each socket takes
 * one lead, the pad's stop lead first: with it in the gate socket, that socket sees the pad's
 * contact, which closes at landing and never opens again).
 */
const gateSeen = (inputs: Inputs) =>
  setup(inputs, 'gateLead') === 1 && setup(inputs, 'stopLead') !== -1;

function machine(inputs: Inputs): Machine {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Atwood input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`Atwood input "${id}" must be ${rule}, got ${value}`);
  }
  const M = inputs.mass ?? NaN;
  const dm = inputs.extraMass ?? NaN;
  const mu = inputs.pulleyMass ?? NaN;
  const g = inputs.gravity ?? NaN;
  const drop = inputs.dropHeight ?? NaN;
  const card = inputs.cardLength ?? NaN;
  const gate = drop - (inputs.gateAbovePad ?? NaN);
  if (!(gate - card / 2 > 0)) {
    throw new Error('Atwood layout: the card must start above the light gate');
  }
  if (!(gate + card / 2 < drop)) {
    throw new Error('Atwood layout: the card must clear the light gate before the mass lands');
  }
  for (const [id] of SETUP) setup(inputs, id); // each accepted, or refused with its reason
  if (setup(inputs, 'riderSide') === -1) {
    throw new Error(
      'Atwood layout: the rider is on the left mass, which falls away from the pad and its gate',
    );
  }
  // The trim screw's net weight adds to (or, friction not made up, takes from) the rider's.
  const drive = dm + setup(inputs, 'trim');
  if (!(drive > 0)) {
    throw new Error(
      'Atwood layout: the trim screw leaves more friction than the rider outweighs, so the right side does not fall',
    );
  }
  const a = (drive * g) / (2 * M + dm + mu);
  return { a, g, light: M, heavy: M + dm, drop, card, gate, ratio: dm / (2 * M + dm) };
}

/** When the heavier side, released at rest, has fallen x ≥ 0: t = √(2x/a). */
const timeAt = (x: number, m: Machine) => Math.sqrt((2 * x) / m.a);

/**
 * The Atwood machine — two bodies joined by a string over a pulley, a simplified teaching model
 * (connected bodies; Newton's second law). Two equal masses `mass` M (kg) hang either side of a
 * pulley; a small `extraMass` Δm (kg) on the right makes that side heavier. An electromagnet holds
 * them, both at rest; at release the right side falls `dropHeight` h (m) to a pad, which stops the
 * timer, while the left rises as far. The string is light and does not stretch; the pulley turns
 * without friction, its inertia `pulleyMass` μ = I/r² as a mass at its rim (0: an ideal pulley).
 * Newton's second law for each side and the pulley gives one acceleration,
 * a = Δm·g/(2M + Δm + μ) (`gravity` g, m/s²), and the string's pulls T_left = M·(g + a) and
 * T_right = (M + Δm)·(g − a) (equal for an ideal pulley). Constant acceleration makes each step
 * exact: x = ½·a·t².
 *
 * The timer gives the fall time t = √(2h/a); from it a = 2h/t² and, the masses known, the estimate
 * of g = a·(2M + Δm)/Δm (which leaves out the pulley's inertia: low by the factor
 * (2M + Δm)/(2M + Δm + μ)). A light gate `gateAbovePad` (m) above the pad times a card
 * `cardLength` L long on the right mass: its speed there, L/Δt.
 *
 * Phase N8d, setup inputs (absent: as it should be; see SETUP): `trim` (kg) — the trim screw's net
 * weight on the right side, a = (Δm + trim)·g/(2M + Δm + μ) (below 0 the pulley's friction is not
 * made up; the pulls then differ by trim·g; the g estimate leaves it out, so it comes out off by
 * (Δm + trim)/Δm); `riderSide` −1 (the pair hung round: the rider falls away from the pad:
 * refused); `stopLead`, `gateLead` (the pad's two leads in the timer: out, the timer never stops
 * or the gate never reads; crossed, the timer stops as the card first cuts the beam and the gate
 * socket sees the pad's contact, which never opens). The theory is the machine's own: readings
 * differ from it where the timer is wrong.
 *
 * Variables: `clock` t (s), `fall` x (m), `speed` v (m/s), `acceleration` a (m/s²),
 * `tensionLeft`, `tensionRight` (N), `gateBlocked` (0 or 1), `blocked` Δt (s), `gateSpeed` (m/s),
 * `fallTime` t (s), `measuredAcceleration` 2h/t² (m/s²), `gravityEstimate` (m/s²) — each 0 until
 * known — `landed` (0 or 1), `massRatio` Δm/(2M + Δm).
 */
export const atwoodModel: SimulationModel = {
  id: 'dynamics.atwood',
  inputs: [
    'mass',
    'extraMass',
    'pulleyMass',
    'gravity',
    'dropHeight',
    'cardLength',
    'gateAbovePad',
  ],
  variables: [
    'clock',
    'fall',
    'speed',
    'acceleration',
    'tensionLeft',
    'tensionRight',
    'gateBlocked',
    'blocked',
    'gateSpeed',
    'fallTime',
    'measuredAcceleration',
    'gravityEstimate',
    'landed',
    'massRatio',
  ],
  predictions: [
    'acceleration',
    'tensionLeft',
    'tensionRight',
    'blocked',
    'gateSpeed',
    'fallTime',
    'measuredAcceleration',
    'gravityEstimate',
    'massRatio',
    'landingSpeed',
    'ratioSlope',
  ],

  init(inputs, state) {
    const m = machine(inputs);
    state.fill(0);
    state[A] = m.a;
    state[TENSION_LIGHT] = m.light * (m.g + m.a);
    state[TENSION_HEAVY] = m.heavy * (m.g - m.a);
    state[MASS_RATIO] = m.ratio;
  },

  step(state, dt, inputs) {
    const m = machine(inputs);
    const t0 = state[CLOCK] ?? 0;
    const land = timeAt(m.drop, m);
    const t1 = Math.min(t0 + dt, land);
    state[CLOCK] = t1;
    state[FALL] = t1 >= land ? m.drop : 0.5 * m.a * t1 * t1;
    state[V] = m.a * t1;
    const enter = timeAt(m.gate - m.card / 2, m);
    const leave = timeAt(m.gate + m.card / 2, m);
    // The card blocks the beam whatever the leads; the timer only sees it with the gate's lead in.
    const seen = gateSeen(inputs);
    state[BLOCKED] = t1 >= enter && t1 < leave ? 1 : 0;
    if (seen && t1 >= leave && state[DT] === 0) {
      state[DT] = leave - enter;
      state[GATE_SPEED] = m.card / (leave - enter);
    }
    if (t1 >= land && state[LANDED] === 0) {
      state[LANDED] = 1;
      state[V] = 0; // on the pad
      // What stopped the timer: the pad, the gate's beam (leads crossed) or nothing (no lead).
      const stop = stopTime(inputs, land, enter);
      if (Number.isFinite(stop)) {
        state[FALL_TIME] = stop;
        const a = (2 * m.drop) / (stop * stop);
        state[MEASURED_A] = a;
        state[G_ESTIMATE] = (a * (m.light + m.heavy)) / (m.heavy - m.light);
      }
    }
    return t1 - t0;
  },

  isComplete: (state) => state[LANDED] === 1,

  /**
   * The theory: a = Δm·g/(2M + Δm + μ), the two pulls, the gate's blocked time and L/Δt, the fall
   * time √(2h/a), a from it (= a), the estimate of g that leaves out μ, Δm/(2M + Δm), the speed
   * at landing √(2·a·h); for the analysis, the slope of a against Δm/(2M + Δm),
   * g·(2M + Δm)/(2M + Δm + μ) — g for an ideal pulley.
   */
  predict(inputs) {
    const m = machine(inputs);
    const enter = timeAt(m.gate - m.card / 2, m);
    const leave = timeAt(m.gate + m.card / 2, m);
    const total = m.light + m.heavy;
    return {
      acceleration: m.a,
      tensionLeft: m.light * (m.g + m.a),
      tensionRight: m.heavy * (m.g - m.a),
      blocked: leave - enter,
      gateSpeed: m.card / (leave - enter),
      fallTime: timeAt(m.drop, m),
      measuredAcceleration: m.a,
      gravityEstimate: (m.a * total) / (m.heavy - m.light),
      massRatio: m.ratio,
      landingSpeed: Math.sqrt(2 * m.a * m.drop),
      ratioSlope: (m.g * total) / (total + (inputs.pulleyMass ?? 0)),
    };
  },
};
