import { describe, expect, it } from 'vitest';
import { atwoodModel as model } from './atwood';

// The Atwood machine against a = Δm·g/(2M + Δm), worked out by hand (not through the model's own
// predict), at any step size: the fall time, the gate, the two pulls, g estimated back.

const INPUTS = {
  mass: 0.2,
  extraMass: 0.02,
  pulleyMass: 0,
  gravity: 9.81,
  dropHeight: 0.6,
  cardLength: 0.02,
  gateAbovePad: 0.05,
};

/** Runs the model to its end in steps of dt; returns its final state by variable. */
function run(inputs: Record<string, number>, dt: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  for (let i = 0; i < 1e6 && !model.isComplete?.(state, inputs); i++) model.step(state, dt, inputs);
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

// By hand: a = 0.02 · 9.81 / 0.42 = 0.467 142 857 m/s²; t(x) = √(2x/a).
const a = (0.02 * 9.81) / 0.42;
const t = (x: number) => Math.sqrt((2 * x) / a);

describe('Atwood machine', () => {
  it('runs to completion, its state finite at every step', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    for (let i = 0; i < 1e5 && !model.isComplete?.(state, INPUTS); i++) {
      model.step(state, 0.001, INPUTS);
      expect([...state].every(Number.isFinite), `step ${i}`).toBe(true);
    }
  });

  it.each([0.001, 0.017])('falls with a = Δm·g/(2M + Δm), timed exactly (step %s s)', (dt) => {
    const end = run(INPUTS, dt);
    expect(end.acceleration).toBeCloseTo(a, 12);
    expect(end.fallTime).toBeCloseTo(t(0.6), 12); // ≈ 1.603 s
    expect(end.measuredAcceleration).toBeCloseTo(a, 12);
    expect(end.fall).toBe(0.6);
    expect(end.landed).toBe(1);
    // The gate 5 cm above the pad: the 2 cm card blocks it from a fall of 0.54 to 0.56 m.
    expect(end.blocked).toBeCloseTo(t(0.56) - t(0.54), 12);
    expect(end.gateSpeed).toBeCloseTo(0.02 / (t(0.56) - t(0.54)), 10);
    // g back from a and the masses: exact for an ideal pulley.
    expect(end.gravityEstimate).toBeCloseTo(9.81, 10);
  });

  it('pulls each side by its own tension, equal over an ideal pulley', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.tensionLeft).toBeCloseTo(0.2 * (9.81 + a), 12);
    expect(p.tensionRight).toBeCloseTo(0.22 * (9.81 - a), 12);
    expect(p.tensionLeft).toBeCloseTo(p.tensionRight ?? 0, 12);
    expect(p.massRatio).toBeCloseTo(0.02 / 0.42, 12);
    expect(p.ratioSlope).toBeCloseTo(9.81, 12);
  });

  it('with a heavy pulley, falls slower and its g estimate comes out low', () => {
    const heavy = { ...INPUTS, pulleyMass: 0.01 };
    const p = model.predict?.(heavy) ?? {};
    expect(p.acceleration).toBeCloseTo((0.02 * 9.81) / 0.43, 12);
    expect(p.gravityEstimate).toBeCloseTo((9.81 * 0.42) / 0.43, 12);
    expect((p.tensionLeft ?? 0) < (p.tensionRight ?? 0)).toBe(true); // the pulley needs a net pull
  });

  describe('wrong setups (Phase N8d), each optional input run wrong by hand', () => {
    const nominal = run(INPUTS, 0.001);

    it('a trim screw leaving friction unmade-up slows the pair and the g estimate comes out low', () => {
      // By hand: trim = −3 turns × 0.3 g = −0.9 g, so the drive is 0.02 − 0.0009 = 0.0191 kg and
      // a = 0.0191 · 9.81 / 0.42 = 0.187371 / 0.42 = 0.446 121 428… m/s²; t = √(2·0.6/a).
      const inputs = { ...INPUTS, trim: -0.0009 };
      const slow = (0.0191 * 9.81) / 0.42;
      const end = run(inputs, 0.001);
      expect(end.acceleration).toBeCloseTo(slow, 12);
      expect(end.fallTime).toBeCloseTo(Math.sqrt(1.2 / slow), 12);
      expect(end.fallTime).toBeGreaterThan(nominal.fallTime ?? 0);
      // g from a and the masses leaves the trim out: g·(0.0191/0.02) = 9.81 · 0.955 = 9.36855.
      expect(end.gravityEstimate).toBeCloseTo(9.36855, 10);
      // The pulls differ by the friction's weight: T_right − T_left = −trim·g = 0.008829 N.
      const p = model.predict?.(inputs) ?? {};
      expect((p.tensionRight ?? 0) - (p.tensionLeft ?? 0)).toBeCloseTo(0.008829, 12);
      // Trim above 0 (turned past): the drive 0.0209 kg speeds the pair and g reads high.
      const fast = run({ ...INPUTS, trim: 0.0009 }, 0.001);
      expect(fast.acceleration).toBeCloseTo((0.0209 * 9.81) / 0.42, 12);
      expect(fast.gravityEstimate).toBeCloseTo(9.81 * 1.045, 10);
    });

    it('refuses a trim that leaves the right side not falling', () => {
      // 0.02 − 0.02 = 0: no drive. Below that the left would fall.
      expect(() => model.predict?.({ ...INPUTS, trim: -0.02 })).toThrow(/does not fall/);
      expect(() => model.predict?.({ ...INPUTS, trim: -0.03 })).toThrow(/does not fall/);
    });

    it('refuses the pair hung round: the rider falls away from the pad', () => {
      expect(() => model.predict?.({ ...INPUTS, riderSide: -1 })).toThrow(/away from the pad/);
      expect(() => model.predict?.({ ...INPUTS, riderSide: 0 })).toThrow(/riderSide/);
      expect(model.predict?.({ ...INPUTS, riderSide: 1 }).acceleration).toBeCloseTo(a, 12);
    });

    it('with the pad’s stop lead out the timer never stops; the gate still reads', () => {
      const end = run({ ...INPUTS, stopLead: 0 }, 0.001);
      expect(end.landed).toBe(1);
      expect(end.fallTime).toBe(0);
      expect(end.measuredAcceleration).toBe(0);
      expect(end.gravityEstimate).toBe(0);
      expect(end.blocked).toBeCloseTo(t(0.56) - t(0.54), 12);
    });

    it('with the gate’s lead out the gate reads nothing; the fall time is right', () => {
      const end = run({ ...INPUTS, gateLead: 0 }, 0.001);
      expect(end.blocked).toBe(0);
      expect(end.gateSpeed).toBe(0);
      expect(end.fallTime).toBeCloseTo(t(0.6), 12);
    });

    it('with the leads crossed the timer stops as the card first cuts the beam', () => {
      // By hand: the stop socket sees the gate: t_stop = t(0.54 m) = √(1.08/a). The timer's a is
      // 2·0.6/t_stop² = a · 1.2/1.08 = a · 10/9 = 0.519 047 619 m/s², and g = 9.81 · 10/9 = 10.9.
      const end = run({ ...INPUTS, stopLead: -1, gateLead: -1 }, 0.001);
      expect(end.fallTime).toBeCloseTo(Math.sqrt(1.08 / a), 12);
      expect(end.measuredAcceleration).toBeCloseTo((a * 10) / 9, 10);
      expect(end.gravityEstimate).toBeCloseTo(10.9, 10);
      // The gate socket sees the pad's contact, which never opens: no Δt.
      expect(end.blocked).toBe(0);
      expect(end.gateSpeed).toBe(0);
    });

    it('takes one lead a socket, the stop lead first', () => {
      // Both in the stop socket: the pad's stop lead wins it, the gate reads nothing.
      const end = run({ ...INPUTS, stopLead: 1, gateLead: -1 }, 0.001);
      expect(end.fallTime).toBeCloseTo(t(0.6), 12);
      expect(end.blocked).toBe(0);
      // Both in the gate socket: the stop lead holds it, so nothing stops the timer, no Δt.
      const other = run({ ...INPUTS, stopLead: -1, gateLead: 1 }, 0.001);
      expect(other.fallTime).toBe(0);
      expect(other.blocked).toBe(0);
      expect(() => model.predict?.({ ...INPUTS, stopLead: 2 })).toThrow(/stopLead/);
    });
  });

  it('refuses sides of equal mass and a gate the card cannot pass', () => {
    expect(() => model.predict?.({ ...INPUTS, extraMass: 0 })).toThrow(/heavier/);
    expect(() => model.predict?.({ ...INPUTS, gateAbovePad: 0.6 })).toThrow(/start above/);
    expect(() => model.predict?.({ ...INPUTS, gateAbovePad: 0.005 })).toThrow(
      /before the mass lands/,
    );
  });
});
