import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import { dragAccel } from '../common/drag';
import type { Params } from '../types';
import { collide, contactTime } from './model';

/** State: ball k at offset 4k: [x, y, vx, vy]; then [collisions count, stuck]. */
export const CS = {
  x1: 0,
  y1: 1,
  vx1: 2,
  vy1: 3,
  x2: 4,
  y2: 5,
  vx2: 6,
  vy2: 7,
  count: 8,
  stuck: 9,
} as const;

export interface CollisionInput {
  m1: number;
  m2: number;
  r1: number;
  r2: number;
  v1: number;
  v2: number;
  e: number;
  /** Impact parameter as a fraction of r1 + r2 (0 = head-on). */
  b: number;
  twoD: boolean;
  gap: number;
  /** Coefficient of kinetic friction with the table (0 = smooth table). */
  mu: number;
  g: number;
}

export function collisionInput(p: Params): CollisionInput {
  const twoD = (p.mode ?? 0) > 0.5;
  return {
    m1: p.m1 ?? 1,
    m2: p.m2 ?? 1,
    r1: p.r1 ?? 0.1,
    r2: p.r2 ?? 0.1,
    v1: p.v1 ?? 2,
    v2: p.v2 ?? 0,
    e: Math.min(1, Math.max(0, p.e ?? 1)),
    b: twoD ? Math.min(0.99, Math.max(-0.99, p.b ?? 0)) : 0,
    twoD,
    gap: p.gap ?? 1,
    mu: Math.max(0, p.mu ?? 0),
    g: p.g ?? 9.81,
  };
}

/** Deceleration of a sliding disk, a = μ_t g (the same for both: it does not depend on the mass). */
export const slideDecel = (q: CollisionInput) => q.mu * q.g;

const sgn = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

/**
 * A disk sliding for τ: a straight line, decelerating at a against its velocity until it stops
 * (then static friction holds it). a = 0: uniform motion.
 */
export function slideAt(x: number, y: number, vx: number, vy: number, a: number, tau: number) {
  const v = Math.hypot(vx, vy);
  if (v === 0) return { x, y, vx: 0, vy: 0 };
  const stops = a > 0 && tau >= v / a;
  const t = stops ? v / a : tau;
  const f = (v * t - 0.5 * a * t * t) / v;
  if (stops) return { x: x + vx * f, y: y + vy * f, vx: 0, vy: 0 };
  const k = (v - a * t) / v;
  return { x: x + vx * f, y: y + vy * f, vx: vx * k, vy: vy * k };
}

/**
 * v₁, v₂ are the velocities just before the collision. On a rough table both disks start faster
 * (u = v + a·tc in the direction of v) and slide over the same gap as on a smooth one, reaching
 * contact at tc with exactly v₁, v₂: (v₁ − v₂)tc + ½a(sgn v₁ − sgn v₂)tc² = L, L the x-distance
 * the gap closes. tc is the positive root, written without cancellation. null: no collision.
 */
export function approach(q: CollisionInput) {
  if (!(q.v1 > q.v2)) return { tc: null, u1: q.v1, u2: q.v2 };
  const R = q.r1 + q.r2;
  const L = q.gap + R - R * Math.sqrt(1 - q.b * q.b);
  const A = 0.5 * slideDecel(q) * (sgn(q.v1) - sgn(q.v2));
  const B = q.v1 - q.v2;
  const tc = (2 * L) / (B + Math.sqrt(B * B + 4 * A * L));
  const a = slideDecel(q);
  return { tc, u1: q.v1 + a * sgn(q.v1) * tc, u2: q.v2 + a * sgn(q.v2) * tc };
}

/** Initial positions: ball 1 on the left, ball 2 on the right, offset vertically by b·(r1+r2). */
export function initialPositions(q: CollisionInput) {
  const R = q.r1 + q.r2;
  return { p1: { x: -q.gap / 2 - q.r1, y: 0 }, p2: { x: q.gap / 2 + q.r2, y: q.b * R } };
}

/**
 * Two disks on a table. On a smooth table free flight is straight-line, so the collision instant
 * is solved exactly (quadratic) inside the step. On a rough one each disk slides with constant
 * deceleration (exact positions, `slideAt`); the contact instant is then bracketed on 8 samples
 * of the step and bisected to rounding. The impulse is applied at that instant.
 */
export class CollisionEngine implements SimulationEngine<Params> {
  readonly id = 'phys.collision';
  readonly stateSize = 10;
  dt = 1 / 240;
  private t = 0;
  private s = new Float64Array(10);
  private q: CollisionInput = collisionInput({});
  /** Where each held disk (0 or 1) is pulled to: one per hand. */
  private drags = new Map<number, { x: number; y: number }>();
  private tEnd = 8;
  private a = 0;

  reset(p: Params): void {
    this.q = collisionInput(p);
    this.a = slideDecel(this.q);
    const { p1, p2 } = initialPositions(this.q);
    const { u1, u2 } = approach(this.q);
    this.s.set([p1.x, p1.y, u1, 0, p2.x, p2.y, u2, 0, 0, 0]);
    this.t = 0;
    this.drags.clear();
    this.tEnd = p.tEnd ?? 8;
  }

  private collideNow(): void {
    const s = this.s;
    const dx = (s[CS.x2] ?? 0) - (s[CS.x1] ?? 0);
    const dy = (s[CS.y2] ?? 0) - (s[CS.y1] ?? 0);
    const d = Math.hypot(dx, dy) || 1;
    const n = { x: dx / d, y: dy / d };
    const r = collide(
      this.q.m1,
      this.q.m2,
      { x: s[CS.vx1] ?? 0, y: s[CS.vy1] ?? 0 },
      { x: s[CS.vx2] ?? 0, y: s[CS.vy2] ?? 0 },
      n,
      this.q.e,
    );
    s[CS.vx1] = r.v1.x;
    s[CS.vy1] = r.v1.y;
    s[CS.vx2] = r.v2.x;
    s[CS.vy2] = r.v2.y;
    s[CS.count] = (s[CS.count] ?? 0) + 1;
    if (this.q.e <= 0) s[CS.stuck] = 1;
  }

  private at(k: 0 | 4, tau: number) {
    const s = this.s;
    return slideAt(s[k] ?? 0, s[k + 1] ?? 0, s[k + 2] ?? 0, s[k + 3] ?? 0, this.a, tau);
  }

  private move(tau: number): void {
    for (const k of [0, 4] as const) {
      const b = this.at(k, tau);
      this.s.set([b.x, b.y, b.vx, b.vy], k);
    }
  }

  /** Earliest τ ∈ [0, h] at which the disks touch while approaching, or null. */
  private contact(h: number): number | null {
    const s = this.s;
    const R = this.q.r1 + this.q.r2;
    if (this.a === 0)
      return contactTime(
        { x: (s[CS.x2] ?? 0) - (s[CS.x1] ?? 0), y: (s[CS.y2] ?? 0) - (s[CS.y1] ?? 0) },
        { x: (s[CS.vx2] ?? 0) - (s[CS.vx1] ?? 0), y: (s[CS.vy2] ?? 0) - (s[CS.vy1] ?? 0) },
        R,
        h,
      );
    const gap = (tau: number) => {
      const b1 = this.at(0, tau);
      const b2 = this.at(4, tau);
      return (b2.x - b1.x) ** 2 + (b2.y - b1.y) ** 2 - R * R;
    };
    const dx = (s[CS.x2] ?? 0) - (s[CS.x1] ?? 0);
    const dy = (s[CS.y2] ?? 0) - (s[CS.y1] ?? 0);
    const closing =
      dx * ((s[CS.vx2] ?? 0) - (s[CS.vx1] ?? 0)) + dy * ((s[CS.vy2] ?? 0) - (s[CS.vy1] ?? 0)) < 0;
    let apart = gap(0) > 0;
    if (!apart && closing) return 0;
    let lo = 0;
    for (let i = 1; i <= 8; i++) {
      let hi = (h * i) / 8;
      if (gap(hi) > 0) {
        lo = hi;
        apart = true;
      } else if (apart) {
        for (let j = 0; j < 60; j++) {
          const mid = (lo + hi) / 2;
          if (gap(mid) > 0) lo = mid;
          else hi = mid;
        }
        return hi;
      }
      // Not apart yet: still touching just after a bounce, so this is not a new contact.
    }
    return null;
  }

  step(): void {
    const s = this.s;
    let h = this.dt;
    this.t += h;
    const pulls = [...this.drags].map(([body, to]) => {
      const k = body === 0 ? 0 : 4;
      return {
        k,
        ax: dragAccel(to.x, s[k] ?? 0, s[k + 2] ?? 0),
        ay: dragAccel(to.y, s[k + 1] ?? 0, s[k + 3] ?? 0),
      };
    });
    const [first, second] = pulls;
    if (first && (s[CS.stuck] ?? 0) > 0.5) {
      // Stuck bodies move together: two hands pull the pair halfway between them.
      const ax = second ? (first.ax + second.ax) / 2 : first.ax;
      const ay = second ? (first.ay + second.ay) / 2 : first.ay;
      const { k } = first;
      s[CS.vx1] = s[CS.vx2] = (s[k + 2] ?? 0) + ax * h;
      s[CS.vy1] = s[CS.vy2] = (s[k + 3] ?? 0) + ay * h;
    } else {
      for (const { k, ax, ay } of pulls) {
        s[k + 2] = (s[k + 2] ?? 0) + ax * h;
        s[k + 3] = (s[k + 3] ?? 0) + ay * h;
      }
    }
    for (let guard = 0; guard < 4 && h > 0; guard++) {
      if ((s[CS.stuck] ?? 0) > 0.5) {
        this.move(h);
        return;
      }
      const tau = this.contact(h);
      if (tau === null) {
        this.move(h);
        return;
      }
      this.move(tau);
      this.collideNow();
      h -= tau;
    }
    this.move(h);
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    out.set(this.s);
  }

  writeState(st: Float64Array, t: number): void {
    this.s.set(st.subarray(0, 10));
    this.t = t;
  }

  input(msg: EngineInput): boolean {
    switch (msg.kind) {
      case 'dragStart':
        this.drags.set(msg.body, { x: msg.x, y: msg.y });
        return true;
      case 'dragMove':
        if (!this.drags.has(msg.body)) return false;
        this.drags.set(msg.body, { x: msg.x, y: msg.y });
        return true;
      case 'dragEnd':
        this.drags.delete(msg.body);
        return true;
      case 'setParam':
        return false;
    }
  }

  finished(): boolean {
    return this.drags.size === 0 && this.t >= this.tEnd;
  }
}
