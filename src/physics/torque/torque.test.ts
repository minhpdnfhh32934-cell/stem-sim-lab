import { describe, expect, it } from 'vitest';
import { dopri5 } from '@/core/ode/dopri5';
import { convert } from '@/core/units';
import { drawn } from '../field/testing';
import { checkMisses, sliderEnds, sliderSweep } from '../testing';
import { TQ, TorqueEngine } from './engine';
import {
  THETA_MAX,
  balanceDistance,
  balanced,
  groundPush,
  inertia,
  lever,
  moments,
  netMoment,
  tipTime,
  type Lever,
} from './model';
import { numericTip, torqueBalance } from './scenes';

const base = { ...torqueBalance.defaults, g: 9.81 };

/** θ(t) from DOPRI5 on the equation of motion, for comparison with the RK4 engine. */
function reference(q: Lever, t: number): number {
  const r = dopri5(
    (_t, y, dy) => {
      dy[0] = y[1] ?? 0;
      dy[1] = (netMoment(q) * Math.cos(y[0] ?? 0)) / inertia(q);
    },
    [0, 0],
    0,
    t,
    { rtol: 1e-12, atol: 1e-14 },
  );
  return r.y[0] ?? 0;
}

describe('moments and the balance of a rigid body (VL10 Bài 21)', () => {
  it('the moment rule: m₁d₁ = m₂d₂ balances the beam', () => {
    const q = lever(base);
    expect(balanceDistance(q)).toBeCloseTo((1.5 * 0.4) / 1, 12);
    expect(balanced({ ...q, d2: balanceDistance(q) })).toBe(true);
    expect(balanced(q)).toBe(false);
    // Defaults: right side heavier (1 kg at 0.8 m against 1.5 kg at 0.4 m) → it tips right.
    expect(netMoment(q)).toBeLessThan(0);
  });

  it('quadrature time to the ground = DOPRI5 event, over every slider', () => {
    const sets = [...sliderEnds(torqueBalance), ...sliderSweep(torqueBalance, 250, 21)].map(
      (p) => ({ ...p, g: p.g ?? 9.81 }),
    );
    expect(sets.map((p) => checkMisses(torqueBalance, p)).filter((m) => m.length > 0)).toEqual([]);
    for (const p of sets.slice(0, 40)) {
      const q = lever(p);
      if (balanced(q)) continue;
      expect(tipTime(q)).toBeCloseTo(numericTip(q) ?? NaN, 9);
    }
  });

  it('the RK4 engine follows DOPRI5 until the end touches the ground, then rests there', () => {
    const q = lever(base);
    const e = new TorqueEngine();
    e.reset(base);
    const s = new Float64Array(e.stateSize);
    const T = tipTime(q);
    let checked = 0;
    while (!e.finished()) {
      e.step();
      e.readState(s);
      const t = e.time();
      if ((s[TQ.down] ?? 0) < 0.5 && t < T - 0.01 && Math.round(t * 240) % 24 === 0) {
        expect(s[TQ.theta]).toBeCloseTo(reference(q, t), 9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2);
    expect(s[TQ.down]).toBe(1);
    expect(Math.abs(s[TQ.theta] ?? 0)).toBeCloseTo(THETA_MAX, 12);
    expect(Math.sign(s[TQ.theta] ?? 0)).toBe(Math.sign(netMoment(q)));
  });

  it('energy stays constant while the beam turns', () => {
    const e = new TorqueEngine();
    e.reset({ ...base, m1: 4, d1: 0.9 });
    const E0 = e.diagnostics().invariants?.energy ?? NaN;
    expect(E0).toBeGreaterThan(0);
    const s = new Float64Array(e.stateSize);
    while (!e.finished()) {
      e.step();
      e.readState(s);
      if ((s[TQ.down] ?? 0) > 0.5) break;
      expect(e.diagnostics().invariants?.energy).toBeCloseTo(E0, 9);
    }
  });

  it('a balanced beam stays level the whole run', () => {
    const p = { ...base, d2: 0.6 };
    const e = new TorqueEngine();
    e.reset(p);
    const s = new Float64Array(e.stateSize);
    while (!e.finished()) {
      e.step();
      e.readState(s);
      expect(s[TQ.theta]).toBe(0);
    }
    expect(torqueBalance.solve(p, 'vi').answers.some((a) => a.id === 'N')).toBe(true);
  });

  it('resting on the ground: the moments of the shorter lever arms and the push of the ground', () => {
    const q = lever(base);
    const { M1, M2 } = moments(q, THETA_MAX);
    // cos θ = √(1 − 0,4²) at the ground: 5,886 and 7,848 N·m shrink to 5,395 and 7,193.
    expect(M1).toBeCloseTo(1.5 * 9.81 * 0.4 * Math.sqrt(0.84), 12);
    expect(M2).toBeCloseTo(9.81 * 0.8 * Math.sqrt(0.84), 12);
    expect(M1 + groundPush(q) * Math.cos(THETA_MAX)).toBeCloseTo(M2, 12);

    const texts = (state: number[]) =>
      drawn(torqueBalance, base, Float64Array.from(state))
        .texts.map((t) => t.text)
        .join('');
    const level = texts([0, 0, 0, 0]);
    expect(level).toContain('5,886 N·m');
    expect(level).not.toContain('cos θ');
    const resting = texts([-THETA_MAX, 0, 0, 1]);
    expect(resting).toContain('5,395 N·m');
    expect(resting).toContain('7,193 N·m');
    expect(resting).toContain('cos θ');
    expect(resting).toContain('1,798 N·m, nên M₁ + M');
  });

  it('names each lever arm over the middle of its own arm, clear of the line', () => {
    for (const th of [0, -THETA_MAX]) {
      const { marks, texts, cam } = drawn(torqueBalance, base, Float64Array.from([th, 0, 0, 0]));
      const pivot = cam.toScreen(0, 0).sx;
      const arms = marks.filter((m) => m.op === 'stroke' && m.color === 'muted' && m.y0 === m.y1);
      for (const [arm, side] of [
        [arms.find((m) => m.x1 === pivot), -1],
        [arms.find((m) => m.x0 === pivot), 1],
      ] as const) {
        const name = texts.filter(
          (t) =>
            t.color === 'muted' && t.y1 < (arm?.y0 ?? 0) + 1 && Math.sign(t.x0 - pivot) === side,
        );
        const over = name.filter((t) => t.y0 > (arm?.y0 ?? 0) - 30);
        const [x0, x1] = [Math.min(...over.map((t) => t.x0)), Math.max(...over.map((t) => t.x1))];
        expect((x0 + x1) / 2).toBeCloseTo(((arm?.x0 ?? 0) + (arm?.x1 ?? 0)) / 2, 6);
        expect(Math.max(...over.map((t) => t.y1))).toBeLessThan((arm?.y0 ?? 0) - 1);
      }
    }
  });

  it('a newton metre is a moment, never converted to joules', () => {
    expect(() => convert(1, 'N*m', 'J')).toThrow();
    expect(convert(2, 'N·m', 'N*m')).toBe(2);
  });
});
