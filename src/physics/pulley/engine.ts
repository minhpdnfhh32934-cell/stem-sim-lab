import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import { advance1D, accel1D, balanced, type Coulomb1D } from '../common/coulomb1d';
import { dragAccel } from '../common/drag';
import type { Params } from '../types';

/** Configurations: 0 = Atwood (both hanging), 1 = m1 on a table, 2 = m1 on an incline. */
export type PulleyConfig = 0 | 1 | 2;

/** State: s, v, a, T, friction, ended, and whether T is defined. */
export const PU = { s: 0, v: 1, a: 2, T: 3, friction: 4, ended: 5, T_defined: 6 } as const;

export interface PulleyInput {
  config: PulleyConfig;
  m1: number;
  m2: number;
  g: number;
  theta: number;
  muS: number;
  muK: number;
  /** Maximum travel of m2 in either direction before something hits (m). */
  travel: number;
}

export function pulleyInput(p: Params): PulleyInput {
  const config = Math.round(p.config ?? 0);
  return {
    config: config === 1 || config === 2 ? config : 0,
    m1: p.m1 ?? 1,
    m2: p.m2 ?? 1,
    g: p.g ?? 9.81,
    theta: p.theta ?? 0,
    muS: p.muS ?? p.mu ?? 0,
    muK: p.muK ?? p.mu ?? 0,
    travel: p.travel ?? 1.5,
  };
}

/**
 * Reduces the two-body system (massless inextensible string, ideal pulley) to one
 * coordinate s: M = m1 + m2, driving force D, friction on m1 only.
 */
export function reduce(q: PulleyInput): Coulomb1D & { N: number } {
  const M = q.m1 + q.m2;
  const weights = M * q.g;
  switch (q.config) {
    case 0:
      return { M, D: (q.m2 - q.m1) * q.g, Fs: 0, Fk: 0, N: 0 };
    case 1: {
      const N = q.m1 * q.g;
      return { M, ...balanced(q.m2 * q.g, q.muS * N, weights), Fk: q.muK * N, N };
    }
    case 2: {
      const N = q.m1 * q.g * Math.cos(q.theta);
      const D = q.m2 * q.g - q.m1 * q.g * Math.sin(q.theta);
      return { M, ...balanced(D, q.muS * N, weights), Fk: q.muK * N, N };
    }
  }
}

/** String tension from m2's equation: m2 g − T = m2 a. */
export const tension = (q: PulleyInput, a: number) => q.m2 * (q.g - a);

export class PulleyEngine implements SimulationEngine<Params> {
  readonly id = 'phys.pulley';
  readonly stateSize = 7;
  dt = 1 / 240;
  private t = 0;
  private s = 0;
  private v = 0;
  private a = 0;
  private friction = 0;
  private ended = false;
  private q: PulleyInput = pulleyInput({});
  private drag: number | null = null;
  /** When it came to rest, null while it moves. */
  private restSince: number | null = null;
  /** False from the moment it is held: the string's tension then depends on the hand. */
  private tensionKnown = true;

  reset(p: Params): void {
    this.q = pulleyInput(p);
    this.t = 0;
    this.s = 0;
    this.v = 0;
    this.ended = false;
    this.drag = null;
    this.restSince = null;
    this.tensionKnown = true;
    const r = accel1D(reduce(this.q), 0);
    this.a = r.a;
    this.friction = r.friction;
  }

  step(): void {
    const h = this.dt;
    const stepStart = this.t;
    this.t += h;
    if (this.ended) return;
    if (this.drag !== null) {
      const acc = dragAccel(this.drag, this.s, this.v);
      this.v += acc * h;
      this.s = Math.min(this.q.travel, Math.max(-this.q.travel, this.s + this.v * h));
      this.a = acc;
      this.tensionKnown = false;
      this.restSince = null;
      return;
    }
    const r = advance1D(reduce(this.q), this.s, this.v, h, -this.q.travel, this.q.travel);
    this.s = r.s;
    this.v = r.v;
    this.a = r.a;
    this.friction = r.friction;
    this.tensionKnown = true;
    if (r.rest > 0) this.restSince ??= this.t - r.rest;
    else this.restSince = null;
    if (r.hitLimit) {
      this.ended = true;
      this.t = stepStart + (r.hitTime ?? h);
    }
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    // Ended: the last moment before the impact. What follows (a slack string, m₁ sliding on) is not
    // modelled, so v, a, T and the friction all stay those of the motion.
    out[PU.s] = this.s;
    out[PU.v] = this.v;
    out[PU.a] = this.a;
    out[PU.T] = this.tensionKnown ? tension(this.q, this.a) : 0;
    out[PU.friction] = this.friction;
    out[PU.ended] = this.ended ? 1 : 0;
    out[PU.T_defined] = this.tensionKnown ? 1 : 0;
  }

  writeState(st: Float64Array, t: number): void {
    this.s = st[PU.s] ?? 0;
    this.v = st[PU.v] ?? 0;
    this.a = st[PU.a] ?? 0;
    this.friction = st[PU.friction] ?? 0;
    this.ended = (st[PU.ended] ?? 0) > 0.5;
    this.tensionKnown = (st[PU.T_defined] ?? 1) >= 1;
    // Still moving at that moment.
    if (this.restSince !== null && t < this.restSince) this.restSince = null;
    this.t = t;
  }

  input(msg: EngineInput): boolean {
    switch (msg.kind) {
      case 'dragStart':
        this.ended = false;
        this.restSince = null;
        this.drag = this.s;
        this.tensionKnown = false;
        this.dragOrigin = { body: msg.body, x: msg.x, y: msg.y, s: this.s };
        return true;
      case 'dragMove': {
        const o = this.dragOrigin;
        if (this.drag === null || !o) return false;
        // m2 (body 1) follows the vertical pointer motion; m1 follows it along its path.
        const d =
          o.body === 1
            ? o.y - msg.y
            : this.q.config === 0
              ? msg.y - o.y
              : this.q.config === 1
                ? msg.x - o.x
                : (msg.x - o.x) * Math.cos(this.q.theta) + (msg.y - o.y) * Math.sin(this.q.theta);
        // Every mapping above is oriented so that +d means "m2 moves down".
        this.drag = o.s + d;
        return true;
      }
      case 'dragEnd':
        this.drag = null;
        this.dragOrigin = null;
        return true;
      case 'setParam':
        return false;
    }
  }

  private dragOrigin: { body: number; x: number; y: number; s: number } | null = null;

  finished(): boolean {
    return (
      this.drag === null && (this.ended || (this.restSince !== null && this.t - this.restSince > 1))
    );
  }
}
