import { dopri5 } from '@/core/ode/dopri5';
import { IS, inclineInput } from '../engine';
import type { InclineInput } from '../model';
import type { Params } from '../../types';

/** Height the crate is lifted (m), the same for every ramp: an illustrative choice. */
export const RAMP_LIFT = 1;
/** Side of the crate (m). It takes 0.4 m of the board, so the board is that much longer than L. */
export const RAMP_CRATE = 0.4;
/** The drum's axis stands this far behind the edge of the deck (m). */
export const RAMP_WINCH_X = 0.4;
/**
 * Height (m) of the part of the work column that stands for the useful work m·g·h, in both pictures:
 * with the most friction (L = 6 m, μ = 0.6) the whole column is 2 m tall.
 */
export const WORK_BAR = 0.44;
/** Length of a force arrow as large as the crate's weight (m), in both pictures. */
export const FORCE_ARROW = 0.8;

export const RAMP_SLIDER = { min: 1.5, max: 6, step: 0.1 } as const;

export const RAMP_WINCH_DEFAULTS = {
  L: 3,
  m: 40,
  mu: 0.3,
  v: 0.4,
  g: 9.81,
} as const;

export interface RampWinch {
  L: number;
  m: number;
  mu: number;
  v: number;
  g: number;
  /** Slope of the ramp: sin θ = h/L. */
  theta: number;
  sin: number;
  cos: number;
  /** Pull that keeps the speed constant (N). */
  F: number;
  /** Size of the sliding friction (N). */
  friction: number;
  /** Time to the top (s). */
  time: number;
}

export function rampInput(p: Params): RampWinch {
  const q = { ...RAMP_WINCH_DEFAULTS, ...p };
  const { L, m, mu, v, g } = q;
  const sin = RAMP_LIFT / L;
  const cos = Math.sqrt(1 - sin * sin);
  const friction = mu * m * g * cos;
  const F = m * g * sin + friction;
  return { L, m, mu, v, g, theta: Math.asin(sin), sin, cos, F, friction, time: L / v };
}

export function rampEngineParams(p: Params): Params {
  const q = rampInput(p);
  return {
    theta: q.theta,
    length: q.L,
    m: q.m,
    muS: q.mu,
    muK: q.mu,
    beta: 0,
    F: q.F,
    s0: 0,
    v0: q.v,
    g: q.g,
    // Only a guard: the run ends when the crate reaches the top.
    tEnd: q.time + 0.5,
  };
}

/** Works done on the crate after `s` metres (J); useful: the gain m·g·Δy of potential energy. */
export function rampWorks(q: RampWinch, s: number) {
  return { pull: q.F * s, useful: q.m * q.g * q.sin * s, friction: 0 - q.friction * s };
}

/**
 * The work of the pull so far as a column that grows from the floor, the useful part below and the
 * part spent on friction on it (m); each name at the middle of its part, the sum at the top, and
 * never nearer to each other than `gap`.
 */
export function workColumn(q: RampWinch, s: number, gap: number) {
  const done = rampWorks(q, s);
  const perJoule = WORK_BAR / (q.m * q.g * RAMP_LIFT);
  const [useful, top] = [done.useful * perJoule, done.pull * perJoule];
  const usefulAt = Math.max(useful / 2, gap / 2);
  const frictionAt = q.friction > 0 ? Math.max((useful + top) / 2, usefulAt + gap) : usefulAt;
  return {
    parts: [
      { work: 'useful', from: 0, to: useful, joules: done.useful, nameAt: usefulAt },
      { work: 'friction', from: useful, to: top, joules: -done.friction, nameAt: frictionAt },
    ],
    pull: { joules: done.pull, nameAt: Math.max(top, frictionAt + gap) },
  } as const;
}

/** The engine's state at time t: s = v·t (the forces balance, so nothing else is needed). */
export function rampStateAt(engineParams: Params, t: number): Float64Array {
  const q: InclineInput = inclineInput(engineParams);
  const N = q.m * q.g * Math.cos(q.theta);
  // The engine sums its steps: a time just short of L/v by that rounding is the arrival.
  const arrived = q.v0 * t >= q.length * (1 - 1e-9);
  const out = new Float64Array(6);
  out[IS.s] = arrived ? q.length : q.v0 * t;
  out[IS.v] = q.v0;
  out[IS.friction] = -q.muK * N;
  out[IS.N] = N;
  out[IS.off] = arrived ? 1 : 0;
  return out;
}

export interface RampCheck {
  t: number;
  v: number;
  /** Pull that would have kept the speed, from the change of speed really found (N). */
  F: number;
  pull: number;
  useful: number;
  friction: number;
}

/**
 * The climb by DOPRI5 from Newton's second law, the two works integrated along the way: nothing
 * here knows that the speed stays constant. NaN when the crate does not reach the top.
 */
export function numericClimb(q: RampWinch): RampCheck {
  const none = { t: NaN, v: NaN, F: NaN, pull: NaN, useful: NaN, friction: NaN };
  // A hand-edited file may hold anything; `validate` refuses it, this only never hangs on it.
  if (!Number.isFinite(q.F / q.m) || !(q.time > 0 && q.time < Infinity)) return none;
  const N = q.m * q.g * Math.cos(q.theta);
  const run = dopri5(
    (_t, [, v = 0], out) => {
      out[0] = v;
      out[1] = (q.F - q.m * q.g * Math.sin(q.theta) - q.mu * N) / q.m;
      out[2] = q.F * v;
      out[3] = -q.mu * N * v;
    },
    [0, q.v, 0, 0],
    0,
    1.5 * q.time + 1,
    {
      rtol: 1e-11,
      atol: 1e-12,
      events: [{ id: 'top', g: (_t, y) => (y[0] ?? 0) - q.L, direction: 1, terminal: true }],
    },
  );
  const [, v = NaN, pull = NaN, friction = NaN] = run.y;
  if (run.stoppedBy !== 'top') return none;
  const gained = 0.5 * q.m * (v * v - q.v * q.v);
  return {
    t: run.t,
    v,
    F: q.F - gained / q.L,
    pull,
    // Work–energy theorem: what neither friction nor the speed took has raised the crate.
    useful: pull + friction - gained,
    friction,
  };
}

/** Where things stand (m). x = 0 is the edge of the deck, so the foot moves when L changes. */
export function rampLayout(q: Pick<RampWinch, 'L' | 'sin' | 'cos'>) {
  const board = q.L + RAMP_CRATE;
  const foot = -board * q.cos;
  const deck = board * q.sin;
  const tan = q.sin / q.cos;
  const half = RAMP_CRATE / 2;
  /** Centre of the crate after `s` metres: its rear edge starts at the foot of the ramp. */
  const crate = (s: number) => ({
    x: foot + (s + half) * q.cos - half * q.sin,
    y: (s + half) * q.sin + half * q.cos,
  });
  /** The crate after `s` metres, as a closed outline from its rear lower corner. */
  const outline = (s: number) => {
    const corner = (along: number, up: number) => ({
      x: foot + (s + along) * q.cos - up * q.sin,
      y: (s + along) * q.sin + up * q.cos,
    });
    const c = RAMP_CRATE;
    return [corner(0, 0), corner(c, 0), corner(c, c), corner(0, c), corner(0, 0)];
  };
  return { board, foot, deck, tan, crate, outline };
}

/** The drum's axis (m), placed so that the rope over its top is parallel to the ramp. */
export function drumAxis(q: Pick<RampWinch, 'L' | 'sin' | 'cos'>, drumRadius: number) {
  const { deck, tan } = rampLayout(q);
  return {
    x: RAMP_WINCH_X,
    y: deck + RAMP_WINCH_X * tan + (RAMP_CRATE / 2 - drumRadius) / q.cos,
  };
}

/** The ramp length of the slider whose foot is nearest to `x` on the floor. */
export function rampLengthAt(x: number): number {
  const steps = Math.round((RAMP_SLIDER.max - RAMP_SLIDER.min) / RAMP_SLIDER.step);
  let best: number = RAMP_SLIDER.min;
  let gap = Infinity;
  for (let i = 0; i <= steps; i++) {
    const L = Number((RAMP_SLIDER.min + i * RAMP_SLIDER.step).toFixed(1));
    const off = Math.abs(rampLayout(rampInput({ L })).foot - x);
    if (off < gap) [best, gap] = [L, off];
  }
  return best;
}
