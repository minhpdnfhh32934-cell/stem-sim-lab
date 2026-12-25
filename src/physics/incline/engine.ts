import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import { limitHit } from '../common/coulomb1d';
import { dragAccel } from '../common/drag';
import type { Params } from '../types';
import { accelFor, forces, stopsOnEdge, type InclineInput } from './model';

/** State: [s, v, a, friction, N, off (1 = left the surface)]. */
export const IS = { s: 0, v: 1, a: 2, friction: 3, N: 4, off: 5 } as const;

export function inclineInput(p: Params): InclineInput {
  return {
    m: p.m ?? 1,
    g: p.g ?? 9.81,
    theta: p.theta ?? 0,
    F: p.F ?? 0,
    beta: p.beta ?? 0,
    muS: p.muS ?? p.mu ?? 0,
    muK: p.muK ?? p.mu ?? 0,
    s0: p.s0 ?? 0,
    v0: p.v0 ?? 0,
    length: p.length ?? 10,
  };
}

/**
 * Block on an incline. Between velocity sign changes the acceleration is constant, so
 * the update is exact; the instant v reaches 0 is located inside the step and the
 * static-friction condition is re-evaluated there (exact stick–slip).
 */
/**
 * How long the motion runs in a sub-interval of length h, and whether it stops in it: v reaches
 * 0 at ts = −v/a ≤ h, also exactly at its end: the rounding of the steps before it can leave ts a
 * hair (far below 1e-9 of a step) above h.
 */
export function subInterval(v: number, a: number, h: number): { tau: number; stops: boolean } {
  if (v === 0 || a === 0 || Math.sign(a) === Math.sign(v)) return { tau: h, stops: false };
  const ts = -v / a;
  return ts <= h * (1 + 1e-9) ? { tau: Math.min(ts, h), stops: true } : { tau: h, stops: false };
}

/** The engine's step (s). */
export const INCLINE_DT = 1 / 240;

export class InclineEngine implements SimulationEngine<Params> {
  readonly id = 'phys.incline';
  readonly stateSize = 6;
  dt = INCLINE_DT;
  private t = 0;
  private s = 0;
  private v = 0;
  private a = 0;
  private friction = 0;
  private off = false;
  private p: InclineInput = inclineInput({});
  private tEnd = 30;
  private drag: number | null = null;
  /** When the rest it is in began (s); null while it moves. A moment, not a sum: a rewind keeps it. */
  private restSince: number | null = null;
  /**
   * Whether the current motion stops on an edge (stopsOnEdge), decided once when it starts —
   * as the exact solution decides it per segment — and kept: re-deciding with the current speed
   * would narrow the band as v → 0. `dir` is that motion's direction: a step that starts with
   * another sign of v belongs to a new motion. null: decide at the next step.
   */
  private tie: { dir: number; onEdge: boolean } | null = null;

  reset(params: Params): void {
    this.p = inclineInput(params);
    this.tEnd = params.tEnd ?? 30;
    this.t = 0;
    this.s = this.p.s0;
    this.v = this.p.v0;
    this.off = false;
    this.drag = null;
    this.restSince = null;
    this.tie = null;
    const r = accelFor(this.p, this.v);
    this.a = r.a;
    this.friction = r.friction;
  }

  step(): void {
    let h = this.dt;
    const stepStart = this.t;
    this.t += h;
    if (this.off) return;
    if (this.drag !== null) {
      const acc = dragAccel(this.drag, this.s, this.v);
      this.v += acc * h;
      this.s = Math.min(this.p.length, Math.max(0, this.s + this.v * h));
      this.a = acc;
      this.restSince = null;
      this.tie = null;
      return;
    }
    // Up to two sub-intervals: motion until v = 0, then the regime after stopping.
    for (let k = 0; k < 3 && h > 0; k++) {
      const r = accelFor(this.p, this.v);
      this.a = r.a;
      this.friction = r.friction;
      if (r.regime === 'static') {
        this.v = 0;
        this.restSince ??= this.t - h;
        this.tie = null;
        break;
      }
      this.restSince = null;
      const startV = this.v;
      const { tau, stops } = subInterval(startV, r.a, h);
      // Leaving the surface (s = 0 or s = L) inside this sub-interval — or right now, when
      // the block sits on an edge and moves outward: stop exactly there. A stop on an edge is a
      // stop, as in the exact solution (stopsOnEdge).
      if (this.tie && this.tie.dir !== Math.sign(startV)) this.tie = null;
      this.tie ??= {
        dir: Math.sign(startV),
        onEdge: stopsOnEdge(this.s, startV, r.a, this.p.length),
      };
      const tie = this.tie.onEdge;
      const tb = tie ? Infinity : limitHit(this.s, this.v, r.a, 0, this.p.length, tau);
      if (tb <= tau) {
        this.s = this.s + this.v * tb + 0.5 * r.a * tb * tb;
        this.s = Math.min(this.p.length, Math.max(0, this.s));
        this.v = this.v + r.a * tb;
        this.off = true;
        this.t = stepStart + this.dt - h + tb;
        return;
      }
      this.s += this.v * tau + 0.5 * r.a * tau * tau;
      // An edge reached exactly at the sub-interval's end (within rounding, moving outward):
      // limitHit drops roots this close to the next start (τ < 1e-12), so leave here, not one
      // step later with a step's extra speed.
      const vEnd = stops ? 0 : this.v + r.a * tau;
      const near = 1e-12 * (this.p.length + 1 + Math.abs(vEnd));
      if (!tie && ((this.s <= near && vEnd < 0) || (this.s >= this.p.length - near && vEnd > 0))) {
        this.s = Math.min(this.p.length, Math.max(0, this.s));
        this.v = vEnd;
        this.off = true;
        this.t = stepStart + this.dt - h + tau;
        return;
      }
      if (stops) {
        // Stopped: a stop on an edge sits on it, and the next motion decides afresh.
        if (tie) this.s = Math.min(this.p.length, Math.max(0, this.s));
        this.tie = null;
      }
      this.v = stops ? 0 : this.v + r.a * tau;
      h -= tau;
      if (stops && h <= 0) {
        // Stopped exactly at the end of the step: this sample already shows what comes next.
        const next = accelFor(this.p, 0);
        this.a = next.a;
        this.friction = next.friction;
      }
    }
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out[IS.s] = this.s;
    out[IS.v] = this.v;
    out[IS.a] = this.off ? 0 : this.a;
    out[IS.friction] = this.friction;
    out[IS.N] = forces(this.p).N;
    out[IS.off] = this.off ? 1 : 0;
  }

  writeState(st: Float64Array, t: number): void {
    this.s = st[IS.s] ?? 0;
    this.v = st[IS.v] ?? 0;
    this.a = st[IS.a] ?? 0;
    this.friction = st[IS.friction] ?? 0;
    // A replayed moment between the last two samples has a fraction here: not at the edge yet.
    this.off = (st[IS.off] ?? 0) >= 1;
    // Still moving at that moment (a rest before a drag is not known: it counts again from here).
    if (this.restSince !== null && t < this.restSince) this.restSince = null;
    this.t = t;
    // Restored mid-motion: decided again from here (its start is not in the saved state).
    this.tie = null;
  }

  input(msg: EngineInput): boolean {
    switch (msg.kind) {
      case 'dragStart': {
        this.off = false;
        this.drag = this.project(msg.x, msg.y);
        return true;
      }
      case 'dragMove':
        if (this.drag !== null) this.drag = this.project(msg.x, msg.y);
        return this.drag !== null;
      case 'dragEnd':
        this.drag = null;
        return true;
      case 'setParam':
        return false;
    }
  }

  /** Projects a world point onto the incline coordinate (bottom at the origin). */
  private project(x: number, y: number): number {
    const c = Math.cos(this.p.theta);
    const s = Math.sin(this.p.theta);
    return Math.min(this.p.length, Math.max(0, x * c + y * s));
  }

  finished(): boolean {
    if (this.drag !== null) return false;
    const rested = this.restSince !== null && this.t - this.restSince > 1;
    return this.off || this.t >= this.tEnd || rested;
  }
}
