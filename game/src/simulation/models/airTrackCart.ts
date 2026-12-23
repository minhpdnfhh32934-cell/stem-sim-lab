import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

// State slots.
const CLOCK = 0;
const S = 1; // how far the glider's card centre has moved from its start (m)
const V = 2;
const A = 3;
const BLOCKED_A = 4; // 1 while the card is in gate A's beam
const BLOCKED_B = 5;
const DT_A = 6; // how long gate A's beam was blocked (s), 0 until the card has left it
const DT_B = 7;
const T_AB = 8; // from the card's first blocking gate A to its first blocking gate B (s)
const SPEED_A = 9; // L/Δt_A (m/s)
const SPEED_B = 10;
const AVERAGE = 11; // (x_B − x_A)/t_AB (m/s)
const MEASURED_A = 12; // (v_B² − v_A²)/(2·(x_B − x_A)) (m/s²), 0 until known
const PASSED = 13; // 1 once the card has left gate B's beam
const FORCE = 14; // the hanging weight m·g (N)
const FORCE_PER_MASS = 15; // m·g/(M + m) (m/s²)
const TENSION = 16; // the string's pull on the glider (N)

interface Cart {
  readonly a: number;
  readonly u: number;
  readonly card: number;
  /** The gate marks the timer's results are worked out with (x_A, x_B: m from the card's start). */
  readonly gateA: number;
  readonly gateB: number;
  /** Where the gate whose lead is in the timer's socket A / B stands (m), or NaN: none in it. */
  readonly socketA: number;
  readonly socketB: number;
  /** How far the card centre goes before the run ends: its leaving gate B (the far gate). */
  readonly end: number;
  readonly force: number;
  readonly total: number;
  readonly tension: number;
}

const finite = (x: number) => Number.isFinite(x);
const positive = (x: number) => x > 0 && x < Infinity;
const lead = (x: number) => x === 1 || x === 0 || x === -1;

/**
 * What the model accepts, as [input, accepts, rule]; anything else is refused with its reason,
 * never clamped (each check fails for NaN and ±∞).
 */
const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['gliderMass', positive, 'above 0 kg and finite'],
  ['hangingMass', (m) => m >= 0 && m < Infinity, 'at least 0 kg (none) and finite'],
  ['launchSpeed', (u) => u >= 0 && u < Infinity, 'at least 0 m/s (released at rest) and finite'],
  ['pulleyMass', (m) => m >= 0 && m < Infinity, 'at least 0 kg and finite'],
  ['gravity', positive, 'above 0 m/s² and finite'],
  ['cardLength', positive, 'above 0 m and finite'],
  ['gateA', finite, 'a finite distance in m'],
  ['gateB', finite, 'a finite distance in m'],
  ['travel', positive, 'above 0 m and finite'],
  ['dropHeight', positive, 'above 0 m and finite'],
];

/**
 * Phase N8b, what the apparatus as set up does (each absent: as it should be), as [input, default,
 * accepts, rule]: `tilt` sin θ of the track's slope, + down towards the pulley (a levelling foot
 * off level); `gateAOffset` how far gate A stands past its mark (m); `gateALead`, `gateBLead` each
 * gate's lead: 1 in its own timer socket, 0 not plugged in, −1 in the other gate's socket;
 * `hangerFree` 1 the hanger hangs free beside the bench, 0 it rests on the bench (a pulley turned
 * back over it) and pulls nothing.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['tilt', 0, (x) => x > -1 && x < 1, 'a finite sin θ between −1 and 1'],
  ['gateAOffset', 0, finite, 'a finite distance in m'],
  ['gateALead', 1, lead, '1 (in socket A), 0 (not plugged in) or −1 (in socket B)'],
  ['gateBLead', 1, lead, '1 (in socket B), 0 (not plugged in) or −1 (in socket A)'],
  ['hangerFree', 1, (x) => x === 0 || x === 1, '1 (hanging free) or 0 (resting on the bench)'],
];

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Inputs, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Air track setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value)) throw new Error(`Air track input "${id}" must be ${rule}, got ${value}`);
  return value;
}

function cart(inputs: Inputs): Cart {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Air track input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`Air track input "${id}" must be ${rule}, got ${value}`);
  }
  const M = inputs.gliderMass ?? NaN;
  // A hanger resting on the bench pulls nothing and does not move with the glider.
  const m = setup(inputs, 'hangerFree') === 1 ? (inputs.hangingMass ?? NaN) : 0;
  const mu = inputs.pulleyMass ?? NaN;
  const g = inputs.gravity ?? NaN;
  const u = inputs.launchSpeed ?? NaN;
  const card = inputs.cardLength ?? NaN;
  const gateA = inputs.gateA ?? NaN;
  const gateB = inputs.gateB ?? NaN;
  const tilt = setup(inputs, 'tilt');
  // Where the gates really stand: gate A where the hand left it, gate B on its scale.
  const atA = gateA + setup(inputs, 'gateAOffset');
  const atB = gateB;
  // Each socket takes one lead, gate A's (plugged in first) before gate B's.
  const leadA = setup(inputs, 'gateALead');
  const leadB = setup(inputs, 'gateBLead');
  const socketA = leadA === 1 ? atA : leadB === -1 ? atB : NaN;
  const socketB = leadA === -1 ? atA : leadB === 1 ? atB : NaN;
  const end = atB + card / 2;
  // Newton's second law along the track for the two together: the hanging weight and the slope's
  // pull on the glider, M·g·sin θ.
  const a = (m * g + M * g * tilt) / (M + m + mu);
  const layout: readonly (readonly [boolean, string])[] = [
    [a > 0 || u > 0, 'with nothing hanging from the string, the launcher must push the glider'],
    [atA - card / 2 > 0, "the glider's card must start before light gate A"],
    [atB - card / 2 > atA + card / 2, 'light gate B must stand past gate A by more than the card'],
    [
      end <= (inputs.travel ?? NaN),
      'the glider must clear gate B before it reaches the pulley end',
    ],
    [
      m === 0 || end < (inputs.dropHeight ?? NaN),
      'the hanging mass would reach the floor before the glider clears gate B',
    ],
    [
      a >= 0 || u * u + 2 * a * end > 0,
      'the glider would stop before it clears gate B: the track slopes up towards the pulley',
    ],
  ];
  for (const [holds, rule] of layout) if (!holds) throw new Error(`Air track layout: ${rule}`);
  return {
    a,
    u,
    card,
    gateA,
    gateB,
    socketA,
    socketB,
    end,
    force: m * g,
    total: M + m,
    // The string's pull on the glider: what its acceleration needs beyond the slope's pull.
    tension: M * (a - g * tilt),
  };
}

/** When the card centre, starting at 0 with speed u and acceleration a, has gone s ≥ 0. */
function timeAt(s: number, c: Cart): number {
  if (c.a === 0) return s / c.u;
  // ½·a·t² + u·t − s = 0, the first positive root, written to stay exact as a → 0.
  return (2 * s) / (c.u + Math.sqrt(c.u * c.u + 2 * c.a * s));
}

/** When the card's front reaches and its back leaves a beam at x (NaN for no beam). */
const enter = (x: number, c: Cart) => timeAt(x - c.card / 2, c);
const leave = (x: number, c: Cart) => timeAt(x + c.card / 2, c);

/**
 * The beam events the timer sees — each socket's beam, when the card's front reaches and its back
 * leaves it (NaN: no lead in that socket) — and the run's end: the card leaving gate B.
 */
function events(c: Cart) {
  return {
    enterA: enter(c.socketA, c),
    leaveA: leave(c.socketA, c),
    enterB: enter(c.socketB, c),
    leaveB: leave(c.socketB, c),
    end: timeAt(c.end, c),
  };
}

/**
 * The timer's results, each NaN while it never has one: the speeds L/Δt, t_AB (from socket A's
 * beam first blocked to socket B's first blocked after it: never when B's was blocked first), the
 * average speed and the acceleration worked out from them with the gates' marks.
 */
function readings(c: Cart) {
  const e = events(c);
  const speedA = c.card / (e.leaveA - e.enterA);
  const speedB = c.card / (e.leaveB - e.enterB);
  const timeAB = e.enterB >= e.enterA ? e.enterB - e.enterA : NaN;
  return {
    ...e,
    speedA,
    speedB,
    timeAB,
    average: (c.gateB - c.gateA) / timeAB,
    measured: (speedB * speedB - speedA * speedA) / (2 * (c.gateB - c.gateA)),
    measuredAt: Math.max(e.leaveA, e.leaveB),
  };
}

/** A timer result as the state keeps it: 0 until known (and for one it never has). */
const known = (x: number) => (Number.isFinite(x) ? x : 0);

/**
 * A glider on a level air track — uniform motion and Newton's second law, a simplified teaching
 * model (KNTT Vật lí 10: speed and velocity; Newton's second law). The glider (`gliderMass` M,
 * kg) rides on a cushion of air: no friction, no drag. A light string from it runs over a pulley
 * at the track's end to a hanging mass (`hangingMass` m, kg; 0: none, the string slack). The
 * launcher may give the glider a push first (`launchSpeed` u, m/s). The string stays taut and does
 * not stretch, so glider and hanging mass move together with one acceleration,
 * a = m·g/(M + m + μ) (Newton's second law for the two together; `gravity` g in m/s²; `pulleyMass`
 * μ = I/r², the pulley's inertia as a mass at its rim, 0 for an ideal pulley). With no hanging mass
 * a = 0: the pushed glider moves in a straight line at constant speed u.
 *
 * The glider carries a card `cardLength` L long; light gates stand `gateA` and `gateB` (m) along
 * the track from the card's centre at the start. The digital timer gives how long each beam is
 * blocked, Δt_A and Δt_B, and the time t_AB from the card's first blocking A to its first blocking
 * B. From them the speeds v = L/Δt (the average over the card), the average speed (x_B − x_A)/t_AB
 * and the acceleration (v_B² − v_A²)/(2·(x_B − x_A)). s = u·t + ½·a·t² makes each step exact and
 * every beam event is solved exactly. The run ends when the card has left gate B. The layout is
 * checked first: gate B must be cleared before the glider reaches the pulley (`travel`, m) and,
 * with a hanging mass, before that reaches the floor (`dropHeight`, m).
 *
 * Phase N8b: the apparatus as the hand set it up (each input absent: as it should be). A track
 * off level (`tilt`, sin θ, + down towards the pulley) adds the slope's pull on the glider:
 * a = (m·g + M·g·sin θ)/(M + m + μ) — with nothing hanging, g·sin θ for an ideal pulley; a glider
 * pushed up a slope that would stop before gate B is refused with the reason. Gate A off its mark
 * (`gateAOffset`, m) times where it really stands, while the speeds and the acceleration are still
 * worked out with the marks x_A, x_B — so they come out wrong. A gate's lead not plugged in
 * (`gateALead`/`gateBLead` 0) gives that socket nothing (its results stay 0); plugged into the
 * other gate's socket (−1) the timer times that gate as the other (each socket takes one lead,
 * gate A's first): both crossed, t_AB never comes (B's beam is blocked before A's starts it) and
 * the acceleration comes out negative. A hanger resting on the bench (`hangerFree` 0: the pulley
 * turned back over it) pulls nothing.
 *
 * Variables: `clock` t (s), `distance` s (m), `speed` v (m/s), `acceleration` a (m/s²),
 * `gateABlocked`, `gateBBlocked` (0 or 1), `blockedA`, `blockedB`, `timeAB` (s), `speedA`,
 * `speedB`, `averageSpeed` (m/s), `measuredAcceleration` (m/s²) — each 0 until known — `passed`
 * (0 or 1), `force` m·g (N), `forcePerMass` m·g/(M + m) (m/s²: the acceleration Newton's second
 * law gives for the pull on the two masses), `tension` M·a (N, the string's pull on the glider).
 */
export const airTrackCartModel: SimulationModel = {
  id: 'dynamics.air-track-cart',
  inputs: [
    'gliderMass',
    'hangingMass',
    'launchSpeed',
    'pulleyMass',
    'gravity',
    'cardLength',
    'gateA',
    'gateB',
    'travel',
    'dropHeight',
    // Phase N8b setup inputs, each optional (absent: as it should be): tilt, gateAOffset,
    // gateALead, gateBLead, hangerFree (SETUP).
  ],
  variables: [
    'clock',
    'distance',
    'speed',
    'acceleration',
    'gateABlocked',
    'gateBBlocked',
    'blockedA',
    'blockedB',
    'timeAB',
    'speedA',
    'speedB',
    'averageSpeed',
    'measuredAcceleration',
    'passed',
    'force',
    'forcePerMass',
    'tension',
  ],
  predictions: [
    'acceleration',
    'blockedA',
    'blockedB',
    'timeAB',
    'speedA',
    'speedB',
    'averageSpeed',
    'measuredAcceleration',
    'force',
    'forcePerMass',
    'tension',
    'totalMass',
    'unitSlope',
  ],

  init(inputs, state) {
    const c = cart(inputs);
    state.fill(0);
    state[V] = c.u;
    state[A] = c.a;
    state[FORCE] = c.force;
    state[FORCE_PER_MASS] = c.force / c.total;
    state[TENSION] = c.tension;
  },

  step(state, dt, inputs) {
    const c = cart(inputs);
    const r = readings(c);
    const t0 = state[CLOCK] ?? 0;
    // Onto the end when within isComplete's 1e-12 of it: summed steps fall a rounding short of it,
    // and a run that completed there never saw the card leave gate B (its readings stayed 0).
    const t1 = t0 + dt >= r.end - 1e-12 ? r.end : t0 + dt;
    state[CLOCK] = t1;
    state[S] = c.u * t1 + 0.5 * c.a * t1 * t1;
    state[V] = c.u + c.a * t1;
    // A socket with no lead never sees a beam (its NaN times compare false).
    state[BLOCKED_A] = t1 >= r.enterA && t1 < r.leaveA ? 1 : 0;
    state[BLOCKED_B] = t1 >= r.enterB && t1 < r.leaveB ? 1 : 0;
    if (t1 >= r.leaveA && state[DT_A] === 0) {
      state[DT_A] = r.leaveA - r.enterA;
      state[SPEED_A] = r.speedA;
    }
    if (t1 >= r.enterB && Number.isFinite(r.timeAB) && state[T_AB] === 0) {
      state[T_AB] = r.timeAB;
      state[AVERAGE] = r.average;
    }
    if (t1 >= r.leaveB && state[DT_B] === 0) {
      state[DT_B] = r.leaveB - r.enterB;
      state[SPEED_B] = r.speedB;
    }
    if (t1 >= r.measuredAt && state[MEASURED_A] === 0) state[MEASURED_A] = known(r.measured);
    if (t1 >= r.end) state[PASSED] = 1;
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= readings(cart(inputs)).end - 1e-12,

  /**
   * The theory: a = m·g/(M + m + μ); from s = u·t + ½·a·t², each beam's blocked time, t_AB, the
   * speeds the timer gives and the acceleration worked out from them — the same formulas on the
   * exact event times, so a little over a: each L/Δt is the speed at the middle of the card's
   * passage, whose square falls short of the speed's at the gate by a²·Δt²/4 — more at gate A,
   * where the card is slower, so v_B² − v_A² comes out a hair over 2·a·(x_B − x_A);
   * the pull m·g, the masses M + m, m·g/(M + m), the string's pull on the glider M·a; for the
   * analysis, the slope of a against m·g/(M + m), 1 for an ideal pulley.
   */
  predict(inputs) {
    const c = cart(inputs);
    const r = readings(c);
    return {
      acceleration: c.a,
      blockedA: known(r.leaveA - r.enterA),
      blockedB: known(r.leaveB - r.enterB),
      timeAB: known(r.timeAB),
      speedA: known(r.speedA),
      speedB: known(r.speedB),
      averageSpeed: known(r.average),
      measuredAcceleration: known(r.measured),
      force: c.force,
      forcePerMass: c.force / c.total,
      tension: c.tension,
      totalMass: c.total,
      unitSlope: c.total / (c.total + (inputs.pulleyMass ?? 0)),
    };
  },
};
