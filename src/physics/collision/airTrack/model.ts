/**
 * Two gliders on an air track, timed by two light gates (Vật lí 10 KNTT Bài 30). Pure numbers in
 * SI; x is the engine's: 0 halfway between the two gliders before the run.
 */
import { dopri5 } from '@/core/ode/dopri5';
import type { Params } from '../../types';
import { toDivision } from '../../timing/model';
import { CS, approach, collisionInput, initialPositions } from '../engine';
import { collide, collideCM } from '../model';

/** Length of a glider with its bumper, and width of its flag (m): illustrative choices. */
export const GLIDER = 0.13;
export const FLAG = 0.05;

/** Along the track (m): its ends, the beams, and where the end stop holds glider 2's centre. */
export const TRACK = {
  start: -0.515,
  end: 1.135,
  gate1: 0.085,
  gate2: 0.375,
  stop: 0.985,
} as const;

const GAP = 0.5;
/** The run goes on this long (s) after the last flag has left its gate. */
const HOLD = 0.5;

export const MASSES: readonly number[] = [0.2, 0.3, 0.4, 0.5];
export const SPEED_SLIDER = { min: 0.3, max: 0.6, step: 0.01 } as const;

export const AIR_TRACK_DEFAULTS = { m1: 0.4, m2: 0.2, v1: 0.45, e: 0, tau: 0.001 } as const;

export interface AirTrack {
  m1: number;
  m2: number;
  v1: number;
  /** 0: the gliders stick together; 1: ideal spring bumpers. Nothing in between. */
  e: number;
  /** Smallest division of the timers (s). */
  tau: number;
}

export const airInput = (p: Params): AirTrack => ({ ...AIR_TRACK_DEFAULTS, ...p });

const engineInput = (q: AirTrack): Params => ({
  mode: 0,
  m1: q.m1,
  m2: q.m2,
  r1: GLIDER / 2,
  r2: GLIDER / 2,
  v1: q.v1,
  v2: 0,
  e: q.e,
  b: 0,
  gap: GAP,
  mu: 0,
});

/** One passage of a flag through a beam: the glider's speed (with its sign) and the times (s). */
export interface Pass {
  gate: 1 | 2;
  v: number;
  /** When the flag has left the beam. */
  out: number;
  /** How long it cut the beam, and what the timer shows. */
  dt: number;
  reading: number;
}

export interface AirRun {
  /** Contact of the bumpers (s). */
  tc: number;
  v1After: number;
  v2After: number;
  before: Pass;
  /** null: glider 1 stands still after the collision and cuts no beam. */
  after1: Pass | null;
  after2: Pass;
  tEnd: number;
  /** When the end stop holds glider 2; null: not in this run. */
  held: number | null;
}

export function airRun(q: AirTrack): AirRun {
  const M = q.m1 + q.m2;
  const raw = ((q.m1 - q.e * q.m2) * q.v1) / M;
  // Equal masses with springs: the ~1e-17 m/s left by rounding is no motion.
  const v1After = Math.abs(raw) < 1e-9 * q.v1 ? 0 : raw;
  const v2After = ((1 + q.e) * q.m1 * q.v1) / M;
  const tc = GAP / q.v1;
  const x2 = (GAP + GLIDER) / 2;
  const pass = (gate: 1 | 2, from: number, v: number, t0: number): Pass => {
    const path = Math.abs((gate === 1 ? TRACK.gate1 : TRACK.gate2) - from) + FLAG / 2;
    const dt = FLAG / Math.abs(v);
    return { gate, v, out: t0 + path / Math.abs(v), dt, reading: toDivision(dt, q.tau) };
  };
  const contact = x2 - GLIDER;
  const before = pass(1, -x2, q.v1, 0);
  const after1 = v1After === 0 ? null : pass(v1After > 0 ? 2 : 1, contact, v1After, tc);
  const after2 = pass(2, x2, v2After, tc);
  const tEnd = Math.max(after2.out, after1?.out ?? 0) + HOLD;
  const held = tc + (TRACK.stop - x2) / v2After;
  return { tc, v1After, v2After, before, after1, after2, tEnd, held: held < tEnd ? held : null };
}

export const airEngineParams = (p: Params): Params => {
  const q = airInput(p);
  return { ...engineInput(q), tEnd: airRun(q).tEnd };
};

/** The engine's state at time t: two straight lines and one jump of the speeds. */
export function airStateAt(engineParams: Params, t: number): Float64Array {
  const q = collisionInput(engineParams);
  const { p1, p2 } = initialPositions(q);
  const tc = approach(q).tc ?? Infinity;
  const s = new Float64Array(10);
  // The engine sums its steps: a time just short of the contact by that rounding is the contact.
  if (t < tc * (1 - 1e-9)) s.set([p1.x + q.v1 * t, 0, q.v1, 0, p2.x, 0, 0, 0, 0, 0]);
  else {
    const n = { x: 1, y: 0 };
    const { v1, v2 } = collide(q.m1, q.m2, { x: q.v1, y: 0 }, { x: 0, y: 0 }, n, q.e);
    const c1 = p1.x + q.v1 * tc;
    const stuck = q.e <= 0 ? 1 : 0;
    s.set([c1 + v1.x * (t - tc), 0, v1.x, 0, p2.x + v2.x * (t - tc), 0, v2.x, 0, 1, stuck]);
  }
  return s;
}

/**
 * The gliders as the track has them. The engine's track has no end; here a stop holds glider 2,
 * and every picture, graph and property reads its place and speed from this one rule.
 */
export function gliders(s: Float64Array) {
  const x2 = s[CS.x2] ?? 0;
  const v1 = s[CS.vx1] ?? 0;
  const held = x2 >= TRACK.stop;
  return {
    x1: s[CS.x1] ?? 0,
    // Equal masses with springs: glider 1 stands still but for rounding.
    v1: Math.abs(v1) < 1e-12 ? 0 : v1,
    x2: held ? TRACK.stop : x2,
    v2: held ? 0 : (s[CS.vx2] ?? 0),
    collided: (s[CS.count] ?? 0) > 0.5,
    held,
  };
}

/** Which beams a flag cuts now, and which of the three timers have stopped. */
export function gateState(s: Float64Array, run: AirRun) {
  const { x1, x2, collided } = gliders(s);
  const cuts = (gate: number) => Math.abs(x1 - gate) <= FLAG / 2 || Math.abs(x2 - gate) <= FLAG / 2;
  const past = (x: number, pass: Pass) =>
    (x - (pass.gate === 1 ? TRACK.gate1 : TRACK.gate2)) * Math.sign(pass.v) >= FLAG / 2;
  return {
    cut1: cuts(TRACK.gate1),
    cut2: cuts(TRACK.gate2),
    before: collided || past(x1, run.before),
    // Standing still is known as soon as the gliders have met.
    after1: collided && (run.after1 === null || past(x1, run.after1)),
    after2: collided && past(x2, run.after2),
  };
}

export interface Measured {
  before: number;
  after: number;
  deviation: number;
}

/** Total momentum (kg·m/s) before and after, from the three readings and the known directions. */
export function measuredMomentum(q: AirTrack, run: AirRun): Measured {
  const speed = (pass: Pass) => (Math.sign(pass.v) * FLAG) / pass.reading;
  const before = q.m1 * speed(run.before);
  const after = (run.after1 ? q.m1 * speed(run.after1) : 0) + q.m2 * speed(run.after2);
  const d = after / before - 1;
  return { before, after, deviation: Math.abs(d) < 1e-12 ? 0 : d };
}

/**
 * How long a flag cuts a beam, found by DOPRI5 on x′ = v between the two edges of the flag, in the
 * engine's own geometry. NaN when the glider never gets there.
 */
function numericCut(from: number, gate: number, v: number, after: number): number {
  const span = (2 * after) / Math.abs(v);
  if (!(span > 0 && span < 1e6)) return NaN;
  const edge = (side: number) => (_t: number, y: Float64Array) =>
    ((y[0] ?? 0) - gate) * Math.sign(v) + (side * FLAG) / 2;
  const run = dopri5((_t, _y, out) => void (out[0] = v), [from], 0, span, {
    rtol: 1e-12,
    atol: 1e-13,
    events: [
      { id: 'in', g: edge(1), direction: 1 },
      { id: 'out', g: edge(-1), direction: 1, terminal: true },
    ],
  });
  const at = (id: string) => run.events.find((e) => e.id === id)?.t ?? NaN;
  return at('out') - at('in');
}

/** The same run another way: speeds in the centre-of-mass frame, gate times by integration. */
export function numericRun(q: AirTrack) {
  const { p1, p2 } = initialPositions(collisionInput(engineInput(q)));
  const n = { x: 1, y: 0 };
  const cm = collideCM(q.m1, q.m2, { x: q.v1, y: 0 }, { x: 0, y: 0 }, n, q.e);
  const [v1, v2] = [cm.v1.x, cm.v2.x];
  const met = p2.x - GLIDER;
  const L = TRACK.end - TRACK.start;
  return {
    v1,
    v2,
    before: numericCut(p1.x, TRACK.gate1, q.v1, L),
    after1: numericCut(met, v1 > 0 ? TRACK.gate2 : TRACK.gate1, v1, L),
    after2: numericCut(p2.x, TRACK.gate2, v2, L),
  };
}
