import { describe, expect, it } from 'vitest';
import { photogateSpeedModel as model } from './photogateSpeed';

// Measuring speed with photogates: the model's beam times against s = ½·a·t², a = (5/7)·g·sin α,
// worked out by hand here (not through the model's own predict), at any step size.

const INPUTS = {
  angle: 10,
  gravity: 9.81,
  ballDiameter: 0.02,
  gateA: 0.3,
  gateB: 0.8,
  railLength: 1,
};

/** Runs the model to its end in steps of dt; returns its final state by variable. */
function run(inputs: Record<string, number>, dt: number): Record<string, number> {
  const state = new Float64Array(model.variables.length);
  model.init(inputs, state);
  for (let i = 0; i < 1e6 && !model.isComplete?.(state, inputs); i++) model.step(state, dt, inputs);
  return Object.fromEntries(model.variables.map((v, i) => [v, state[i] ?? NaN]));
}

// Phase N8d: the rail set up wrong runs wrong. By hand, a = (5/7)·9.81·sin 10° = 1.216 78 m/s²,
// t(s) = √(2s/a) = √(1.643 76·s) for a ball whose centre has rolled s from where it was released.
describe('photogate rail set up wrong (Phase N8d)', () => {
  const a = (5 / 7) * 9.81 * Math.sin((10 * Math.PI) / 180);
  const t = (s: number) => Math.sqrt((2 * s) / a);
  const state = (inputs: Record<string, number>) => run({ ...INPUTS, ...inputs }, 0.001);

  it('as set up right with every setup input given, it runs as before', () => {
    const right = state({});
    const given = state({ gateAOffset: 0, releaseOffset: 0, gateALead: 1, gateBLead: 1 });
    expect(given).toEqual(right);
  });

  it('gate A 1 cm past its mark times there; the average speed is still worked out with the mark', () => {
    // Gate A's beam centred on 0.31 m: the centre is in it from 0.30 m to 0.32 m down the rail.
    //   t(0.30) = √0.493 128 = 0.702 23 s, t(0.32) = √0.526 003 = 0.725 26 s → Δt_A = 0.023 03 s
    // (right, at 0.30: t(0.29) = 0.690 43, t(0.31) = 0.713 86 → 0.023 43 s). Gate B is where it was:
    // t(0.79) = √1.298 570 = 1.139 55 s, so t_AB = 1.139 55 − 0.702 23 = 0.437 32 s (right: 0.449 12 s)
    // and (x_B − x_A)/t_AB = 0.5/0.437 32 = 1.143 3 m/s with the marks 0.30 and 0.80 (right 1.113 3).
    const end = state({ gateAOffset: 0.01 });
    expect(end.blockedA).toBeCloseTo(0.02303, 4);
    expect(end.timeAB).toBeCloseTo(0.43732, 4);
    expect(end.averageSpeed).toBeCloseTo(1.1433, 3);
    expect(end.blockedA).toBeCloseTo(t(0.32) - t(0.3), 12);
    expect(state({}).averageSpeed).toBeCloseTo(1.1133, 3);
    expect(end.blockedB).toBeCloseTo(state({}).blockedB ?? NaN, 12); // gate B untouched
  });

  it('a ball held 2 cm past the 0 mark rolls 2 cm less to every gate: v² = 2·a·(x − 0.02)', () => {
    // Gate A's beam from 0.29 to 0.31 m on the rail is 0.27 to 0.29 m from where the ball starts:
    //   t(0.27) = √0.443 815 = 0.666 19 s, t(0.29) = 0.690 43 s → Δt_A = 0.024 24 s (right 0.023 43 s).
    // Against x_B the line is the same slope 2a = 2.433 57 m/s² but passes 2a·0.02 = 0.048 67 below:
    //   x_B = 0.5 → v² = 2a·0.48 = 1.168 11 m²/s² (right 1.216 78).
    const end = state({ releaseOffset: 0.02 });
    expect(end.blockedA).toBeCloseTo(0.02424, 4);
    const low = state({ releaseOffset: 0.02, gateB: 0.5 }).speedBSquared ?? NaN;
    const high = state({ releaseOffset: 0.02, gateB: 0.9 }).speedBSquared ?? NaN;
    expect(low).toBeCloseTo(1.16811, 2); // d/Δt is within 0.1 % of the centre's speed
    expect((high - low) / 0.4).toBeCloseTo(2 * a, 2);
    expect(end.distance).toBeCloseTo(0.79, 12); // rolled to leave gate B's beam: 0.81 − 0.02
  });

  it('refuses a ball released past gate A’s beam, and offsets that are not distances', () => {
    const s = new Float64Array(model.variables.length);
    // Gate A's beam starts at 0.10 − 0.01 = 0.09 m: a ball released at 0.095 m is already in it.
    expect(() => model.init({ ...INPUTS, gateA: 0.1, releaseOffset: 0.095 }, s)).toThrow(/Gate A/);
    expect(() => model.init({ ...INPUTS, releaseOffset: 0.5 }, s)).toThrow(/releaseOffset/);
    expect(() => model.init({ ...INPUTS, gateAOffset: NaN }, s)).toThrow(/gateAOffset/);
    expect(() => model.init({ ...INPUTS, gateAOffset: 0.5 }, s)).toThrow(/gateAOffset/);
    expect(() => model.init({ ...INPUTS, gateALead: 2 }, s)).toThrow(/gateALead/);
  });

  it('a gate whose lead is not plugged in times nothing: its socket stays 0', () => {
    const right = state({});
    const noA = state({ gateALead: 0 });
    expect([noA.blockedA, noA.speedA, noA.timeAB, noA.averageSpeed]).toEqual([0, 0, 0, 0]);
    expect(noA.blockedB).toBeCloseTo(right.blockedB ?? NaN, 12);
    expect(noA.passed).toBe(1);
    const noB = state({ gateBLead: 0 });
    expect([noB.blockedB, noB.speedB, noB.speedBSquared, noB.timeAB]).toEqual([0, 0, 0, 0]);
    expect(noB.blockedA).toBeCloseTo(right.blockedA ?? NaN, 12);
    expect(noB.passed).toBe(1);
    expect(model.predict?.({ ...INPUTS, gateBLead: 0 }).speedB).toBe(0);
  });

  it('with the leads crossed the timer swaps the gates and t_AB never comes', () => {
    // Socket A has gate B's beam (0.79–0.81 m), socket B gate A's (0.29–0.31 m):
    //   Δt "A" = t(0.81) − t(0.79) = 0.020 24 s... by hand t(0.81) = √1.331 44 = 1.153 88 s,
    //   t(0.79) = 1.139 55 s → 0.014 33 s; Δt "B" = t(0.31) − t(0.29) = 0.713 86 − 0.690 43 = 0.023 43 s.
    // The "B" beam is blocked first, so the timer never gets t_AB (0 here).
    const end = state({ gateALead: -1, gateBLead: -1 });
    expect(end.blockedA).toBeCloseTo(0.01433, 4);
    expect(end.blockedB).toBeCloseTo(0.02343, 4);
    expect(end.timeAB).toBe(0);
    expect(end.averageSpeed).toBe(0);
    expect(end.passed).toBe(1);
  });

  it('with only gate A’s lead in socket B, that socket times gate A and socket A nothing', () => {
    // Each socket takes one lead, gate A's first: gate B's lead (in its own socket B) is then refused.
    const end = state({ gateALead: -1 });
    expect(end.blockedA).toBe(0);
    expect(end.blockedB).toBeCloseTo(0.02343, 4);
    expect(end.timeAB).toBe(0);
  });
});

describe('photogate speed', () => {
  it('runs in the experiment runtime to completion: its state finite at every step', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    for (let i = 0; i < 1e5 && !model.isComplete?.(state, INPUTS); i++) {
      model.step(state, 0.0005, INPUTS);
      expect([...state].every(Number.isFinite), `step ${i}`).toBe(true);
    }
  });

  // By hand: a = 5/7 · 9.81 · sin 10° = 7.007 14 · 0.173 648 = 1.216 78 m/s²; t(s) = √(2s/a).
  const a = (5 / 7) * 9.81 * Math.sin((10 * Math.PI) / 180);
  const t = (s: number) => Math.sqrt((2 * s) / a);

  it('rolls with a = (5/7)·g·sin α', () => {
    expect(a).toBeCloseTo(1.21678, 5);
    expect(model.predict?.(INPUTS).acceleration).toBeCloseTo(a, 12);
  });

  it.each([0.001, 0.01, 0.037])(
    'times each beam and the gap between them exactly (step %s s)',
    (dt) => {
      const end = run(INPUTS, dt);
      expect(end.blockedA).toBeCloseTo(t(0.31) - t(0.29), 12); // ≈ 0.0234 s
      expect(end.blockedB).toBeCloseTo(t(0.81) - t(0.79), 12);
      expect(end.timeAB).toBeCloseTo(t(0.79) - t(0.29), 12);
      expect(end.speedA).toBeCloseTo(0.02 / (t(0.31) - t(0.29)), 10);
      expect(end.averageSpeed).toBeCloseTo(0.5 / (t(0.79) - t(0.29)), 10);
      expect(end.passed).toBe(1);
      expect(end.clock).toBeCloseTo(t(0.81), 12); // it ends as the ball leaves gate B's beam
      expect(end.distance).toBeCloseTo(0.81, 12);
    },
  );

  it('gives at each gate nearly the speed the ball has there, v = √(2·a·x)', () => {
    const p = model.predict?.(INPUTS) ?? {};
    expect(p.speedA).toBeCloseTo(0.8547, 3);
    expect(p.centreSpeedA).toBeCloseTo(Math.sqrt(2 * a * 0.3), 12);
    // d/Δt is the mean over the ball's width: within 0.1 % of the centre's speed at 2 cm.
    expect(Math.abs((p.speedA ?? 0) / (p.centreSpeedA ?? 1) - 1)).toBeLessThan(1e-3);
    expect((p.speedB ?? 0) / (p.centreSpeedB ?? 1)).toBeCloseTo(1, 3);
    // Faster at B; the average between them lies between the two.
    expect(p.speedB).toBeGreaterThan(p.speedA ?? Infinity);
    expect(p.averageSpeed).toBeGreaterThan(p.speedA ?? Infinity);
    expect(p.averageSpeed).toBeLessThan(p.speedB ?? 0);
  });

  it('agrees with its own theory at the run’s end', () => {
    const end = run(INPUTS, 0.004);
    const p = model.predict?.(INPUTS) ?? {};
    for (const key of [
      'blockedA',
      'blockedB',
      'timeAB',
      'speedA',
      'speedB',
      'averageSpeed',
    ] as const) {
      expect(end[key]).toBeCloseTo(p[key] ?? NaN, 12);
    }
  });

  it('marks each beam blocked only while the ball is in it', () => {
    const state = new Float64Array(model.variables.length);
    model.init(INPUTS, state);
    const at = (v: string) => state[model.variables.indexOf(v)] ?? NaN;
    model.step(state, (t(0.29) + t(0.31)) / 2, INPUTS); // the centre between the beam's edges
    expect([at('gateABlocked'), at('gateBBlocked')]).toEqual([1, 0]);
    expect(at('blockedA')).toBe(0); // not left yet (a run's state is always finite)
    model.step(state, t(0.5) - at('clock'), INPUTS);
    expect([at('gateABlocked'), at('gateBBlocked')]).toEqual([0, 0]);
    expect(at('blockedA')).toBeGreaterThan(0);
  });

  it('puts (d/Δt_B)² on v² = 2·a·x against gate B’s distance: slope 2a', () => {
    const points = [0.5, 0.6, 0.7, 0.8, 0.9].map((x) => [
      x,
      run({ ...INPUTS, gateB: x }, 0.01).speedBSquared ?? NaN,
    ]);
    const slope = ((points[4]?.[1] ?? 0) - (points[0]?.[1] ?? 0)) / 0.4;
    expect(slope / (2 * a)).toBeCloseTo(1, 3); // d/Δt is not quite the centre's speed: within 0.1 %
    expect(model.predict?.(INPUTS).twiceAcceleration).toBeCloseTo(2 * a, 12);
  });

  it('refuses a rail it cannot run', () => {
    const state = new Float64Array(model.variables.length);
    expect(() => model.init({ ...INPUTS, angle: 0 }, state)).toThrow(/angle/);
    expect(() => model.init({ ...INPUTS, gateB: 0.31 }, state)).toThrow(/Gate B/);
    expect(() => model.init({ ...INPUTS, railLength: 0.7 }, state)).toThrow(/rail/);
    expect(() => model.init({ ...INPUTS, gateA: 0.005 }, state)).toThrow(/Gate A/);
  });
});
