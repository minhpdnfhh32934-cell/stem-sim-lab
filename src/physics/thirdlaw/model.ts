import type { Params } from '../types';

/**
 * Two carts at rest on a horizontal track, a light spring fixed to cart 1 and compressed by d
 * against cart 2 (Newton's third law, VL10 Bài 16). Released at t = 0, the spring pushes both
 * carts with forces of equal size and opposite direction until it reaches its natural length;
 * cart 2 then leaves it. The middle of the track, where the spring pushes, is smooth; beyond the
 * carts' positions at that instant the track is rough (rolling resistance μₗ·m·g against the
 * motion), so each cart slows down uniformly and stops (user request 01/12/2026: "chạy rồi từ từ
 * dừng lại thay vì đứng"). μₗ = 0 is a smooth track everywhere: the carts coast.
 */
export interface ThirdLawInput {
  m1: number;
  m2: number;
  k: number;
  /** Compression at release (m), d > 0. */
  d: number;
  /** Natural length of the spring (m): drawing only, no result depends on it. */
  l0: number;
  /** Rolling-resistance coefficient of the rough stretches, μₗ ≥ 0 (0: smooth everywhere). */
  mu: number;
  /** Gravitational acceleration (m/s²): the normal force is m·g on the level track. */
  g: number;
}

/** Default μₗ: an illustrative value (DATA_REVIEW N3-3), chosen so the default carts stop in a few seconds. */
export const DEFAULT_MU = 0.01;

export function thirdLawInput(p: Params): ThirdLawInput {
  return {
    m1: p.m1 ?? 1,
    m2: p.m2 ?? 2,
    k: p.k ?? 20,
    d: p.d ?? 0.1,
    // Always longer than the compression, so a stated compression is never refused for a hidden length.
    l0: Math.max(p.l0 ?? 0.15, (p.d ?? 0.1) + 0.05),
    mu: Math.max(0, p.mu ?? DEFAULT_MU),
    g: p.g ?? 9.81,
  };
}

/** Reduced mass μ = m₁m₂/(m₁ + m₂): the relative motion is that of one body of mass μ. */
export const reducedMass = (q: ThirdLawInput) => (q.m1 * q.m2) / (q.m1 + q.m2);

/** Angular frequency of the relative motion while the spring pushes, ω = √(k/μ). */
export const omega = (q: ThirdLawInput) => Math.sqrt(q.k / reducedMass(q));

/** The spring reaches its natural length after a quarter period: t* = π/(2ω). */
export const contactTime = (q: ThirdLawInput) => Math.PI / (2 * omega(q));

/** Velocities after separation (momentum stays 0, the spring's energy ½kd² is shared). */
export function finalVelocities(q: ThirdLawInput): { v1: number; v2: number } {
  const M = q.m1 + q.m2;
  const rel = q.d * omega(q);
  return { v1: (-q.m2 / M) * rel, v2: (q.m1 / M) * rel };
}

/** Cart widths for the picture only (they grow with the cube root of the mass). */
export const cartWidth = (m: number) => Math.min(0.45, Math.max(0.14, 0.24 * Math.cbrt(m)));

/** Deceleration on the rough stretches: a = μₗ·m·g / m = μₗ·g, the same for both carts. */
export const roughDecel = (q: ThirdLawInput) => q.mu * q.g;

/** Time each cart rolls on its rough stretch until it stops, T = |v′|/(μₗg); ∞ when μₗ = 0. */
export function stopTimes(q: ThirdLawInput): { T1: number; T2: number } {
  const a = roughDecel(q);
  const { v1, v2 } = finalVelocities(q);
  return a > 0 ? { T1: Math.abs(v1) / a, T2: Math.abs(v2) / a } : { T1: Infinity, T2: Infinity };
}

/** Distance each cart rolls on its rough stretch, s = v′²/(2μₗg); ∞ when μₗ = 0. */
export function stopDistances(q: ThirdLawInput): { s1: number; s2: number } {
  const a = roughDecel(q);
  const { v1, v2 } = finalVelocities(q);
  return a > 0 ? { s1: v1 ** 2 / (2 * a), s2: v2 ** 2 / (2 * a) } : { s1: Infinity, s2: Infinity };
}

/** Where each rough stretch begins: the carts' positions when the spring is back at length. */
export function roughEdges(q: ThirdLawInput): { left: number; right: number } {
  const M = q.m1 + q.m2;
  const D = (cartWidth(q.m1) + cartWidth(q.m2)) / 2 + q.l0;
  return { left: (-q.m2 / M) * D, right: (q.m1 / M) * D };
}

export interface ThirdLawState {
  x1: number;
  v1: number;
  x2: number;
  v2: number;
  /** Size of the spring force (N): the same on both carts. */
  F: number;
  /** Rolling resistance on each cart (N), signed along +x; 0 on the smooth part and at rest. */
  f1: number;
  f2: number;
  /** Work done against rolling resistance so far (J): the energy the rough stretches took. */
  heat: number;
}

/**
 * One cart on its rough stretch, τ after it got there with velocity u: uniform deceleration
 * a = μₗg against the motion until v = 0 at τ = |u|/a, then at rest (no other horizontal force,
 * so the resistance is 0 too).
 */
function roll(u: number, a: number, tau: number, mass: number, g: number, mu: number) {
  if (a <= 0 || u === 0) return { dx: u * tau, v: u, f: 0, heat: 0 };
  const dir = Math.sign(u);
  const T = Math.abs(u) / a;
  const t = Math.min(tau, T);
  const dist = Math.abs(u) * t - 0.5 * a * t * t;
  return {
    dx: dir * dist,
    v: tau < T ? u - dir * a * tau : 0,
    f: tau < T ? -dir * mu * mass * g : 0,
    heat: mu * mass * g * dist,
  };
}

/**
 * Exact state at time t ≥ 0. While the spring pushes (smooth track) the centre of mass stays at
 * x = 0 (the system starts at rest and no horizontal external force acts); the gap between the
 * carts is l0 + s with s = −d·cos ωt. From t* on each cart rolls on its rough stretch from its
 * position at t* with its velocity v′ (`roll`).
 */
export function stateAt(q: ThirdLawInput, t: number): ThirdLawState {
  const M = q.m1 + q.m2;
  const w = omega(q);
  const tc = contactTime(q);
  if (t < tc) {
    const s = -q.d * Math.cos(w * t);
    const ds = q.d * w * Math.sin(w * t);
    // Centre-to-centre distance: half of each cart plus the spring between them.
    const D = (cartWidth(q.m1) + cartWidth(q.m2)) / 2 + q.l0 + s;
    return {
      x1: (-q.m2 / M) * D,
      v1: (-q.m2 / M) * ds,
      x2: (q.m1 / M) * D,
      v2: (q.m1 / M) * ds,
      F: q.k * q.d * Math.cos(w * t),
      f1: 0,
      f2: 0,
      heat: 0,
    };
  }
  const edge = roughEdges(q);
  const { v1, v2 } = finalVelocities(q);
  const a = roughDecel(q);
  const r1 = roll(v1, a, t - tc, q.m1, q.g, q.mu);
  const r2 = roll(v2, a, t - tc, q.m2, q.g, q.mu);
  return {
    x1: edge.left + r1.dx,
    v1: r1.v,
    x2: edge.right + r2.dx,
    v2: r2.v,
    F: 0,
    f1: r1.f,
    f2: r2.f,
    heat: r1.heat + r2.heat,
  };
}
