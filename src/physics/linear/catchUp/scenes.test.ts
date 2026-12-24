import { describe, expect, it } from 'vitest';
import { StagesEngine } from '@/physics/stages/engine';
import { compareCheck } from '@/physics/tolerance';
import { catchUp } from './scenes';

function answers(params: Record<string, number>) {
  return Object.fromEntries(
    catchUp.solve(params, 'en').answers.map((answer) => [answer.id, answer]),
  );
}

describe('catchUp scene', () => {
  it('cross-checks its event, maximum-gap, and lane-time answers with DOPRI5', () => {
    for (const params of [
      catchUp.defaults,
      { ...catchUp.defaults, vB: 0.8, t0: 0, a: 0.5, vmax: 2 },
      { ...catchUp.defaults, vB: 1, t0: 1, a: 0.5, vmax: 1 },
      { ...catchUp.defaults, vB: 1, t0: 2, a: 0.5, vmax: 1.5 },
    ]) {
      const result = catchUp.solve(params, 'en');
      expect(result.answers.length).toBeGreaterThanOrEqual(3);
      for (const answer of result.answers) {
        expect(answer.check, answer.id).toBeDefined();
        expect(compareCheck(answer.value, answer.check ?? Number.NaN).agrees, answer.id).toBe(true);
      }
    }
  });

  it('names the largest gap as the one before the catch: afterwards A may be farther ahead', () => {
    const p = { ...catchUp.defaults, vB: 0.8, t0: 0, a: 0.5, vmax: 2 };
    const run = catchUp.engineParams?.(p) ?? p;
    const gap = (t: number) => {
      const s = catchUp.exactState?.(run, t) ?? [];
      return Math.abs((s[0] ?? 0) - (s[4] ?? 0));
    };
    const { max_gap, catch_time } = answers(p);
    const until = catch_time?.value ?? NaN;
    for (let i = 0; i <= 200; i++)
      expect(gap((until * i) / 200)).toBeLessThanOrEqual((max_gap?.value ?? NaN) + 1e-9);
    expect(gap(until + 1)).toBeGreaterThan(max_gap?.value ?? NaN);
    expect(max_gap?.label.en).toContain('before A catches B');
    expect(answers({ ...p, vmax: 0.8 }).max_gap?.label.en).toBe('Largest gap between the robots');
  });

  it('omits catch time and position when the robots do not meet in the lane', () => {
    const never = answers({ ...catchUp.defaults, vmax: 1 });
    expect(never.catch_time).toBeUndefined();
    expect(never.catch_position).toBeUndefined();
    const late = answers({ ...catchUp.defaults, t0: 2 });
    expect(late.catch_time).toBeUndefined();
    expect(late.catch_position).toBeUndefined();
  });

  it('keeps the engine on the exact two-track model at every slider corner', () => {
    for (const vB of [0.2, 1.5])
      for (const t0 of [0, 3])
        for (const a of [0.2, 1.5])
          for (const vmax of [0.5, 2]) {
            const params = { vB, t0, a, vmax };
            const engine = new StagesEngine();
            const run = catchUp.engineParams?.(params) ?? params;
            engine.reset(run);
            const state = new Float64Array(engine.stateSize);
            let maxError = 0;
            while (!engine.finished()) {
              engine.step();
              engine.readState(state);
              const exact = catchUp.exactState?.(run, engine.time());
              if (!exact) throw new Error('catchUp has no exact replay state');
              for (let i = 0; i < state.length; i++)
                maxError = Math.max(maxError, Math.abs((state[i] ?? 0) - (exact[i] ?? 0)));
            }
            expect(maxError).toBeLessThan(1e-12);
          }
  });

  it('finds the largest gap where the speeds match when A only just reaches B’s speed', () => {
    for (let k = 4; k <= 30; k++) {
      const p = { vB: 1, t0: 1, a: k / 20, vmax: 1 };
      const time = answers(p).max_gap_time;
      expect(time?.value, `a = ${String(p.a)}`).toBeCloseTo(Math.min(1 + 1 / p.a, 10), 9);
      expect(compareCheck(time?.value ?? NaN, time?.check ?? NaN).agrees).toBe(true);
    }
  });

  it('tells the learner about an impossible value of an edited file and still draws', () => {
    for (const bad of [{ a: 0 }, { t0: -1 }, { vB: -1 }, { vmax: Infinity }, { vB: NaN }]) {
      const p = { ...catchUp.defaults, ...bad };
      expect(catchUp.validate?.(p)).toHaveLength(1);
      expect(Object.values(catchUp.engineParams?.(p) ?? {}).every(Number.isFinite)).toBe(true);
      expect(Object.values(catchUp.view(p)).every(Number.isFinite)).toBe(true);
    }
    expect(catchUp.validate?.(catchUp.defaults)).toEqual([]);
  });
});
