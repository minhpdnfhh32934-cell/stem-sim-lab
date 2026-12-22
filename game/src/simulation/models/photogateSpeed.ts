import type { SimulationModel } from '../SimulationModel';

const DEG = Math.PI / 180;
/** A solid ball rolling without slipping: a = (5/7)·g·sin α (moment of inertia ⅖·m·r²). */
const ROLLING = 5 / 7;

// State slots.
const CLOCK = 0;
const S = 1; // the ball centre's distance down the rail from its release (m)
const V = 2;
const A = 3;
const BLOCKED_A = 4; // 1 while the ball is in gate A's beam
const BLOCKED_B = 5;
const DT_A = 6; // how long gate A's beam was blocked (s), 0 until the ball has left it
const DT_B = 7;
const T_AB = 8; // from the ball's first blocking gate A to its first blocking gate B (s)
const SPEED_A = 9; // d/Δt_A: the speed at gate A as the timer gives it (m/s)
const SPEED_B = 10;
const AVERAGE = 11; // (x_B − x_A)/t_AB: the average speed between the gates (m/s)
const PASSED = 12; // 1 once the ball has left gate B's beam
const SPEED_B_SQ = 13; // (d/Δt_B)²: against gate B's distance, a line of slope 2a

type Inputs = Readonly<Record<string, number>>;

/**
 * Phase N8d, what the apparatus as set up does (each absent: as it should be), as [input, default,
 * accepts, rule]: `gateAOffset` how far gate A stands past its 0.30 m mark (m); `releaseOffset` how
 * far the ball is held past the rail's 0 mark (m: the electromagnet clipped off its mark);
 * `gateALead`, `gateBLead` each gate's lead: 1 in its own timer socket, 0 not plugged in, −1 in the
 * other gate's socket.
 */
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['gateAOffset', 0, (x) => Number.isFinite(x) && Math.abs(x) < 0.1, 'a distance within 0.1 m'],
  ['releaseOffset', 0, (x) => Number.isFinite(x) && Math.abs(x) < 0.1, 'a distance within 0.1 m'],
  [
    'gateALead',
    1,
    (x) => x === 1 || x === 0 || x === -1,
    '1 (in socket A), 0 (not plugged in) or −1 (in socket B)',
  ],
  [
    'gateBLead',
    1,
    (x) => x === 1 || x === 0 || x === -1,
    '1 (in socket B), 0 (not plugged in) or −1 (in socket A)',
  ],
];

/** A setup input's value, its default when absent; refused with its reason when not accepted. */
function setup(inputs: Inputs, id: string): number {
  const entry = SETUP.find((e) => e[0] === id);
  if (!entry) throw new Error(`Photogate rail setup input "${id}" is unknown`);
  const [, fallback, accepts, rule] = entry;
  const value = inputs[id] ?? fallback;
  if (!accepts(value))
    throw new Error(`Photogate rail input "${id}" must be ${rule}, got ${value}`);
  return value;
}

interface Rail {
  readonly a: number;
  readonly d: number;
  /** The marks: gate A's and gate B's distances down the rail (m), which the results are worked out with. */
  readonly gateA: number;
  readonly gateB: number;
  /** Where the ball's centre starts, past the rail's 0 (m). */
  readonly start: number;
  /** The gate each timer socket's beam belongs to, as a distance down the rail (NaN: no lead). */
  readonly socketA: number;
  readonly socketB: number;
  /** Where the run ends: the ball leaving gate B's beam (or the rail's end), down the rail (m). */
  readonly end: number;
}

function rail(inputs: Inputs): Rail {
  const angle = inputs.angle ?? NaN;
  const g = inputs.gravity ?? NaN;
  const d = inputs.ballDiameter ?? NaN;
  const gateA = inputs.gateA ?? NaN;
  const gateB = inputs.gateB ?? NaN;
  const length = inputs.railLength ?? NaN;
  if (!(angle > 0 && angle < 90))
    throw new Error(`The rail's angle must be between 0 and 90°, got ${angle}`);
  if (!(g > 0)) throw new Error(`Gravity must be positive, got ${g}`);
  if (!(d > 0)) throw new Error(`The ball's diameter must be positive, got ${d}`);
  // Where the gates really stand (gate A where the hand left it) and where the ball is released.
  const atA = gateA + setup(inputs, 'gateAOffset');
  const start = setup(inputs, 'releaseOffset');
  if (!(atA - d / 2 > start))
    throw new Error('Gate A must stand past the ball where it is released');
  if (!(gateB - d / 2 > atA + d / 2))
    throw new Error('Gate B must stand past gate A by more than the ball');
  if (!(length >= gateB + d / 2)) throw new Error('The rail must reach past gate B');
  // Each socket takes one lead, gate A's (plugged in first) before gate B's.
  const leadA = setup(inputs, 'gateALead');
  const leadB = setup(inputs, 'gateBLead');
  const socketA = leadA === 1 ? atA : leadB === -1 ? gateB : NaN;
  const socketB = leadA === -1 ? atA : leadB === 1 ? gateB : NaN;
  return {
    a: ROLLING * g * Math.sin(angle * DEG),
    d,
    gateA,
    gateB,
    start,
    socketA,
    socketB,
    end: Math.min(gateB + d / 2, length),
  };
}

/** When the ball's centre, released at rest, has rolled s (s ≥ 0): t = √(2s/a). */
const timeAt = (s: number, a: number) => Math.sqrt((2 * s) / a);

/** The beam events: when the centre reaches each socket's beam ∓ d/2 (NaN: that socket has no lead). */
function events(r: Rail) {
  const at = (x: number) => timeAt(x - r.start, r.a);
  return {
    enterA: at(r.socketA - r.d / 2),
    leaveA: at(r.socketA + r.d / 2),
    enterB: at(r.socketB - r.d / 2),
    leaveB: at(r.socketB + r.d / 2),
    end: at(r.end),
  };
}

/**
 * The timer's results, each NaN while it never has one: t_AB (from socket A's beam first blocked to
 * socket B's: never when B's was blocked first), the speeds d/Δt, and the average speed worked out
 * with the marks.
 */
function readings(r: Rail) {
  const e = events(r);
  const timeAB = e.enterB >= e.enterA ? e.enterB - e.enterA : NaN;
  return {
    ...e,
    timeAB,
    speedA: r.d / (e.leaveA - e.enterA),
    speedB: r.d / (e.leaveB - e.enterB),
    average: (r.gateB - r.gateA) / timeAB,
  };
}

/** A timer result as the state keeps it: 0 until known (and for one it never has). */
const known = (x: number) => (Number.isFinite(x) ? x : 0);

/**
 * Measuring speed with photogates — a simplified teaching model (KNTT Vật lí 10, bài 6). A steel
 * ball of diameter `ballDiameter` d (m) is released at rest on a rail tilted at `angle` α (°) and
 * rolls without slipping (a solid sphere: a = (5/7)·g·sin α; `gravity` g in m/s²). Two photogates
 * stand `gateA` and `gateB` (m) down the rail from the ball's centre at release; each beam crosses
 * the ball's centre line, so it is blocked while the centre is within d/2 of it. The digital timer
 * gives how long each beam was blocked, Δt_A and Δt_B, and the time t_AB from the ball's first
 * blocking A to its first blocking B. From them: the speed at each gate v = d/Δt (the average over
 * the ball's own width, which the textbook takes as the instantaneous speed) and the average speed
 * between the gates (x_B − x_A)/t_AB. Constant acceleration makes each step exact, and every beam
 * event is solved exactly inside its step. The run ends when the ball has left gate B's beam (or
 * at the rail's end, `railLength`). No rolling resistance, no air, no slipping, and the ball is
 * released at the rail's 0.
 *
 * Phase N8d: the apparatus as the hand set it up (each input absent: as it should be). `gateAOffset`
 * (m): gate A really stands that far past its 0.30 m mark, so it times there, while the average
 * speed is still worked out with the marks. `releaseOffset` (m): the ball is held that far past the
 * rail's 0 (the electromagnet clipped off its mark), so it rolls that much less to every gate and
 * v² = 2·a·(x − x₀) against the gates' marks x. `gateALead`/`gateBLead` (1 in its own socket, 0 not
 * plugged in, −1 in the other gate's socket; each socket takes one lead, gate A's first): a socket
 * with no lead times nothing (its results stay 0); crossed, the timer's A beam is gate B's, and
 * t_AB never comes (B's beam is blocked before A's). The run still ends when the ball leaves gate B.
 *
 * Variables: `clock` t (s), `distance` s (m), `speed` v (m/s), `acceleration` a (m/s²),
 * `gateABlocked` and `gateBBlocked` (0 or 1), `blockedA` Δt_A, `blockedB` Δt_B, `timeAB` t_AB (s,
 * 0 until known: a run's state is always finite), `speedA`, `speedB`, `averageSpeed` (m/s, 0 until
 * known), `passed` (0 or 1),
 * `speedBSquared` (m²/s²): run at several gate-B distances x, it lies on v² = 2·a·x, slope 2a.
 */
export const photogateSpeedModel: SimulationModel = {
  id: 'kinematics.photogate-speed',
  inputs: ['angle', 'gravity', 'ballDiameter', 'gateA', 'gateB', 'railLength'],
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
    'passed',
    'speedBSquared',
  ],
  predictions: [
    'acceleration',
    'blockedA',
    'blockedB',
    'timeAB',
    'speedA',
    'speedB',
    'averageSpeed',
    'centreSpeedA',
    'centreSpeedB',
    'gateDistance',
    'speedBSquared',
    'twiceAcceleration',
  ],

  init(inputs, state) {
    const { a } = rail(inputs);
    state.fill(0);
    state[A] = a;
  },

  step(state, dt, inputs) {
    const r = rail(inputs);
    const e = readings(r);
    const t0 = state[CLOCK] ?? 0;
    // Onto the end when within isComplete's 1e-12 of it: summed steps fall a rounding short of it,
    // and a run that completed there never saw the card leave gate B (its readings stayed 0).
    const t1 = t0 + dt >= e.end - 1e-12 ? e.end : t0 + dt;
    state[CLOCK] = t1;
    state[S] = 0.5 * r.a * t1 * t1; // rolled from the release: s = ½·a·t²
    state[V] = r.a * t1;
    // The beam events, exactly (a socket with no lead never sees a beam: its NaN times compare false).
    state[BLOCKED_A] = t1 >= e.enterA && t1 < e.leaveA ? 1 : 0;
    state[BLOCKED_B] = t1 >= e.enterB && t1 < e.leaveB ? 1 : 0;
    if (t1 >= e.leaveA && state[DT_A] === 0) {
      state[DT_A] = e.leaveA - e.enterA;
      state[SPEED_A] = e.speedA;
    }
    if (t1 >= e.enterB && Number.isFinite(e.timeAB) && state[T_AB] === 0) {
      state[T_AB] = e.timeAB;
      state[AVERAGE] = e.average;
    }
    if (t1 >= e.leaveB && state[DT_B] === 0) {
      state[DT_B] = e.leaveB - e.enterB;
      state[SPEED_B] = e.speedB;
      state[SPEED_B_SQ] = e.speedB ** 2;
    }
    if (t1 >= e.end) state[PASSED] = 1;
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= events(rail(inputs)).end - 1e-12,

  /**
   * The theory, from s = ½·a·t² with a = (5/7)·g·sin α: each beam's blocked time, t_AB, the speeds
   * the timer gives (d/Δt and the average between the gates), and the ball's speed as its centre
   * crosses each beam, v = √(2·a·x) — which d/Δt approaches as d shrinks.
   */
  predict(inputs) {
    const r = rail(inputs);
    const e = readings(r);
    return {
      acceleration: r.a,
      blockedA: known(e.leaveA - e.enterA),
      blockedB: known(e.leaveB - e.enterB),
      timeAB: known(e.timeAB),
      speedA: known(e.speedA),
      speedB: known(e.speedB),
      averageSpeed: known(e.average),
      centreSpeedA: known(Math.sqrt(2 * r.a * (r.socketA - r.start))),
      centreSpeedB: known(Math.sqrt(2 * r.a * (r.socketB - r.start))),
      gateDistance: r.gateB - r.gateA,
      speedBSquared: known(e.speedB ** 2),
      twiceAcceleration: 2 * r.a,
    };
  },
};
