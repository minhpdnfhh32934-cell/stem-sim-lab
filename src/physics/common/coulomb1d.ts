import { quadRoots } from '@/core/math/quadratic';

/**
 * One-degree-of-freedom motion under a constant driving force D and Coulomb friction
 * (static limit Fs, kinetic Fk), total inertia M:
 *   v ≠ 0: M a = D − Fk·sign(v)
 *   v = 0: stays if |D| ≤ Fs, else starts with M a = D − Fk·sign(D)
 * Between sign changes of v the acceleration is constant, so motion is exact piecewise.
 */
export interface Coulomb1D {
  M: number;
  D: number;
  Fs: number;
  Fk: number;
}

/**
 * The driving force and the static limit, equal to 0 or to each other when only rounding parts
 * them: a balanced body stays at rest instead of creeping off for years. `scale` is the size (N) of
 * the terms that were summed.
 */
export function balanced(D: number, Fs: number, scale: number): { D: number; Fs: number } {
  const tie = 1e-12 * scale;
  if (Math.abs(D) <= tie) return { D: 0, Fs };
  return { D, Fs: Math.abs(Math.abs(D) - Fs) <= tie ? Math.abs(D) : Fs };
}

export type Regime1D = 'static' | 'pos' | 'neg';

export function accel1D(
  c: Coulomb1D,
  v: number,
): { a: number; regime: Regime1D; friction: number } {
  if (v > 0) return { a: (c.D - c.Fk) / c.M, regime: 'pos', friction: -c.Fk };
  if (v < 0) return { a: (c.D + c.Fk) / c.M, regime: 'neg', friction: c.Fk };
  if (Math.abs(c.D) <= c.Fs) return { a: 0, regime: 'static', friction: -c.D };
  const dir = Math.sign(c.D);
  return { a: (c.D - dir * c.Fk) / c.M, regime: dir > 0 ? 'pos' : 'neg', friction: -dir * c.Fk };
}

/** Smallest τ in (0, max] with s + vτ + ½aτ² = target, or Infinity. */
export function firstHit(s: number, v: number, a: number, target: number, max = Infinity): number {
  const A = 0.5 * a;
  const C = s - target;
  // It turns back before the target, by however little.
  if (v * v - 4 * A * C < 0) return Infinity;
  const ok = quadRoots(C, v, A).filter((t) => t > 1e-12 && t <= max);
  return ok.length ? Math.min(...ok) : Infinity;
}

/**
 * Direction the body moves at this instant: the sign of v, or of a when v = 0
 * (0 when it stays put).
 */
export function heading(v: number, a: number): number {
  return v !== 0 ? Math.sign(v) : Math.sign(a);
}

/**
 * Smallest τ in [0, max] at which the body reaches sMin or sMax, or Infinity.
 * τ = 0 when it already sits on a limit and moves outward (firstHit skips τ = 0,
 * which would let a body that starts on an edge pass straight through it).
 */
export function limitHit(
  s: number,
  v: number,
  a: number,
  sMin: number,
  sMax: number,
  max = Infinity,
): number {
  const dir = heading(v, a);
  if ((dir < 0 && s <= sMin) || (dir > 0 && s >= sMax)) return 0;
  return Math.min(firstHit(s, v, a, sMin, max), firstHit(s, v, a, sMax, max));
}

export interface Step1D {
  s: number;
  v: number;
  a: number;
  friction: number;
  /** Hit sMin or sMax during the step. */
  hitLimit: boolean;
  /** Time inside the step when a limit was hit. */
  hitTime?: number;
  /** Seconds the body spent at rest during the step. */
  rest: number;
}

/**
 * Advances (s, v) by h exactly, resolving stops (v = 0) and limits [sMin, sMax]
 * inside the step.
 */
export function advance1D(
  c: Coulomb1D,
  s: number,
  v: number,
  h: number,
  sMin: number,
  sMax: number,
): Step1D {
  let a = 0;
  let friction = 0;
  let rest = 0;
  let elapsed = 0;
  for (let k = 0; k < 4 && h > 0; k++) {
    const r = accel1D(c, v);
    a = r.a;
    friction = r.friction;
    if (r.regime === 'static') {
      rest += h;
      return { s, v: 0, a: 0, friction, hitLimit: false, rest };
    }
    let tau = h;
    if (v !== 0 && r.a !== 0 && Math.sign(r.a) !== Math.sign(v)) tau = Math.min(tau, -v / r.a);
    const tb = limitHit(s, v, r.a, sMin, sMax, tau);
    if (tb <= tau) {
      const ns = Math.min(sMax, Math.max(sMin, s + v * tb + 0.5 * r.a * tb * tb));
      return { s: ns, v: v + r.a * tb, a, friction, hitLimit: true, hitTime: elapsed + tb, rest };
    }
    s += v * tau + 0.5 * r.a * tau * tau;
    v = tau < h ? 0 : v + r.a * tau;
    // A limit reached exactly at the end of the sub-interval, but for rounding: firstHit drops a
    // root this close to the next start, so it would go on a whole step further.
    const near = 1e-12 * (sMax - sMin + 1 + Math.abs(v));
    if ((v < 0 && s <= sMin + near) || (v > 0 && s >= sMax - near))
      return {
        s: v < 0 ? sMin : sMax,
        v,
        a,
        friction,
        hitLimit: true,
        hitTime: elapsed + tau,
        rest,
      };
    h -= tau;
    elapsed += tau;
  }
  return { s, v, a, friction, hitLimit: false, rest };
}
