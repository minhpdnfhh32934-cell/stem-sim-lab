import { describe, expect, it } from 'vitest';
import { bundledContent } from '../../content';
import { type ExperimentDefinition, ExperimentDefinitionSchema } from '../experiment';
import { ExperimentRuntime } from '../ExperimentRuntime';
import { freeFallModel, timerWorks } from './freeFall';

const definition: ExperimentDefinition = ExperimentDefinitionSchema.parse(
  (bundledContent.experiments as { id: string }[]).find((e) => e.id === 'free-fall'),
);

/** Textbook release from rest, written out independently of the model. */
const textbook = (h: number, g: number) => ({
  t: Math.sqrt((2 * h) / g),
  v: -Math.sqrt(2 * g * h),
});

describe('free-fall theory', () => {
  it('is the textbook release from rest: t = √(2h/g), v = −√(2gh)', () => {
    for (const [h, g] of [
      [1.5, 9.81],
      [0.2, 24.79],
      [3, 1.62],
    ] as const) {
      const theory = freeFallModel.predict!({ height: h, gravity: g, initialVelocity: 0 });
      expect(theory.fallTime).toBeCloseTo(textbook(h, g).t, 14);
      expect(theory.impactVelocity).toBeCloseTo(textbook(h, g).v, 13);
    }
  });

  it('includes a throw upward: t = (v₀ + √(v₀² + 2gh))/g', () => {
    const theory = freeFallModel.predict!({ height: 2, gravity: 9.81, initialVelocity: 5 });
    expect(theory.fallTime).toBeCloseTo((5 + Math.sqrt(25 + 2 * 9.81 * 2)) / 9.81, 14);
    expect(theory.impactVelocity).toBeCloseTo(-Math.sqrt(25 + 2 * 9.81 * 2), 13);
  });

  it('is what the stepped run measures, across the tower’s range of h and every g preset', () => {
    for (const h of [0.2, 1.5, 3]) {
      for (const g of [1.62, 3.71, 9.81, 24.79]) {
        const run = new ExperimentRuntime('test', definition, freeFallModel, {
          height: h,
          gravity: g,
        });
        run.runToCompletion();
        expect(run.endReason).toBe('model');
        const theory = run.theory()!;
        expect(run.results?.['fall-time']).toBeCloseTo(theory.fallTime!, 12);
        expect(run.results?.['impact-velocity']).toBeCloseTo(theory.impactVelocity!, 10);
      }
    }
  });
});

// Phase N8d: the tower as the hand set it up. The ball falls the same whatever the timer is doing;
// the timer, started by the magnet and stopped by the gate, shows nothing when it cannot time.
describe('free-fall setup inputs (Phase N8d)', () => {
  const run = (overrides: Record<string, number>) => {
    const r = new ExperimentRuntime('test', definition, freeFallModel, {
      height: 1.5,
      gravity: 9.81,
      ...overrides,
    });
    r.runToCompletion();
    return r;
  };
  // Hand calculation: h = 1.5 m, g = 9.81 m/s². t = √(2·1.5/9.81) = √0.30581 = 0.553 s,
  // v = −g·t = −9.81 · 0.55300 = −5.4249 m/s (= −√(2·9.81·1.5) = −√29.43).
  const T = Math.sqrt(3 / 9.81);
  const V = -Math.sqrt(2 * 9.81 * 1.5);

  it('absent, or as they should be: the timer reads the fall, exactly as before', () => {
    const plain = run({});
    const set = run({ gateOffset: 0, magnetLead: 1, gateLead: 1, ballRadius: 0.025 });
    expect(plain.results?.['fall-time']).toBeCloseTo(T, 12);
    expect(plain.results?.['impact-velocity']).toBeCloseTo(V, 10);
    expect(set.results).toEqual(plain.results);
  });

  it('a gate in the ball’s radius of its path is still cut: 4 mm aside reads the same', () => {
    expect(run({ gateOffset: 0.004 }).results?.['fall-time']).toBeCloseTo(T, 12);
    expect(run({ gateOffset: -0.024 }).results?.['fall-time']).toBeCloseTo(T, 12);
  });

  it('a gate the ball’s radius (25 mm) or more aside is missed: the timer reads nothing, the ball falls', () => {
    for (const gateOffset of [0.025, 0.03, -0.05]) {
      const missed = run({ gateOffset });
      // The motion is the ball's own: it lands after the same T at the same speed.
      expect(missed.time).toBeCloseTo(T, 12);
      expect(missed.value('v')).toBeCloseTo(V, 10);
      expect(missed.value('y')).toBe(0);
      // The timer was never stopped.
      expect(missed.results?.['fall-time'], `${gateOffset}`).toBe(0);
      expect(missed.results?.['impact-velocity']).toBe(0);
      // The theory is the fall's, not what the timer shows.
      expect(missed.theory()?.fallTime).toBeCloseTo(T, 12);
    }
    // A bigger ball (r = 50 mm) still cuts a gate 30 mm aside.
    expect(run({ gateOffset: 0.03, ballRadius: 0.05 }).results?.['fall-time']).toBeCloseTo(T, 12);
  });

  it('a lead not plugged in, or plugged into the other socket: the timer never starts or stops', () => {
    for (const lead of [{ magnetLead: 0 }, { magnetLead: -1 }, { gateLead: 0 }, { gateLead: -1 }]) {
      const r = run(lead);
      expect(r.time).toBeCloseTo(T, 12);
      expect(r.results?.['fall-time'], JSON.stringify(lead)).toBe(0);
      expect(r.results?.['impact-velocity']).toBe(0);
    }
    expect(timerWorks({ magnetLead: 1, gateLead: 1, gateOffset: 0 })).toBe(true);
    expect(timerWorks({})).toBe(true);
  });

  it('a working timer counts while the ball falls: its display is the run’s clock', () => {
    const r = new ExperimentRuntime('test', definition, freeFallModel, { height: 1.5 });
    r.start();
    r.advance(0.2);
    expect(r.value('timer')).toBeCloseTo(r.time, 9);
    // 0.2 s of real time is 199 or 200 whole 1 ms steps (the leftover carries over).
    expect(Math.abs(r.value('timer') - 0.2)).toBeLessThan(0.0011);
  });
});
