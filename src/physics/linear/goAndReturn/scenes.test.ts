import { describe, expect, it } from 'vitest';
import { StagesEngine } from '@/physics/stages/engine';
import { stateAt as stateAtTrack } from '@/physics/stages/model';
import type { Params } from '@/physics/types';
import { compareCheck } from '@/physics/tolerance';
import { goAndReturn } from './scenes';
import { goAndReturnInput } from './model';

function answers(params: Record<string, number>) {
  return Object.fromEntries(
    goAndReturn.solve(params, 'en').answers.map((answer) => [answer.id, answer.value]),
  );
}

describe('goAndReturn', () => {
  it('checks each reported answer against a DOPRI5 result or terminal event', () => {
    for (const params of [goAndReturn.defaults, { ...goAndReturn.defaults, L2: 0 }]) {
      const result = goAndReturn.solve(params, 'en');
      expect(result.answers).toHaveLength(7);
      for (const answer of result.answers) {
        expect(answer.check, answer.id).toBeDefined();
        expect(compareCheck(answer.value, answer.check ?? Number.NaN).agrees, answer.id).toBe(true);
      }
    }
    expect(goAndReturn.scienceCard(goAndReturn.defaults).confidence).toBe('exact');
  });

  it('matches the independently recomputed default and the equal/zero/long return cases', () => {
    expect(answers(goAndReturn.defaults)).toMatchObject({
      distance: 10,
      displacement: 2,
      T1: 6,
      T2: 8,
      total_time: 16,
      average_speed: 0.625,
      average_velocity: 0.125,
    });
    expect(answers({ ...goAndReturn.defaults, L2: 6 })).toMatchObject({
      distance: 12,
      displacement: 0,
      average_speed: 0.6,
      average_velocity: 0,
    });
    const noReturn = answers({ ...goAndReturn.defaults, L2: 0, v2: 0.2 });
    expect(noReturn).toMatchObject({
      distance: 6,
      displacement: 6,
      total_time: 8,
      average_speed: 0.75,
      average_velocity: 0.75,
    });
    expect(answers({ ...goAndReturn.defaults, L2: 0, v2: 2 })).toEqual(noReturn);
    expect(answers({ ...goAndReturn.defaults, L1: 1, L2: 6 }).displacement).toBe(-5);
  });

  it('uses right-continuous rest and exposes the snapped cone controls', () => {
    const p = { ...goAndReturn.defaults, t2: 2 };
    const params: Params = goAndReturn.engineParams?.(p) ?? p;
    const track = goAndReturnInput(p).track;
    const firstLegEnd = goAndReturnInput(p).T1;
    expect(goAndReturn.exactState?.(params, firstLegEnd)[1]).toBe(0);
    expect(stateAtTrack(track, firstLegEnd).stageIndex).toBe(1);
    expect(stateAtTrack(track, firstLegEnd + 0.01).v).toBe(0);
    expect(stateAtTrack(track, firstLegEnd + 2).v).toBe(-0.5);
    expect(params.tEnd).toBe(16);

    const immediateTurn = { ...p, t2: 0 };
    expect(
      goAndReturn.exactState?.(
        goAndReturn.engineParams?.(immediateTurn) ?? immediateTurn,
        firstLegEnd,
      )[1],
    ).toBe(-0.5);

    const far = goAndReturn.bodies.find((body) => body.id === 'farCone');
    const end = goAndReturn.bodies.find((body) => body.id === 'endCone');
    // Only the parameter that was dragged: the others keep their origin, and two hands hold both.
    expect(far?.dragTo?.(6.04, 0, p, {})).toEqual({ L1: 6 });
    expect(far?.dragTo?.(-4, 0, p, {})).toEqual({ L1: 1 });
    expect(end?.dragTo?.(20, 0, p, {})).toEqual({ L2: 0 });
    expect(end?.dragTo?.(-20, 0, p, {})).toEqual({ L2: 6 });
  });

  it('keeps the engine exactly on the scene model at every fixed step of all slider corners', () => {
    for (const L1 of [1, 6])
      for (const v1 of [0.2, 2])
        for (const t2 of [0, 5])
          for (const L2 of [0, 6])
            for (const v2 of [0.2, 2]) {
              const p = { L1, v1, t2, L2, v2 };
              const engine = new StagesEngine();
              const run = goAndReturn.engineParams?.(p) ?? p;
              engine.reset(run);
              let error = 0;
              const state = new Float64Array(engine.stateSize);
              while (!engine.finished()) {
                engine.step();
                engine.readState(state);
                const expected = goAndReturn.exactState?.(run, engine.time());
                if (!expected) throw new Error('goAndReturn has no exact replay state');
                for (let index = 0; index < state.length; index++)
                  error = Math.max(error, Math.abs((state[index] ?? 0) - (expected[index] ?? 0)));
              }
              expect(error).toBeLessThan(1e-12);
            }
  });

  it('ends exactly at the start when it backs up as far as it went, at every speed', () => {
    for (const L of [1, 2.7, 6])
      for (let v2 = 2; v2 <= 20; v2++) {
        const p = { L1: L, v1: 1, t2: 0, L2: L, v2: v2 / 10 };
        const result = goAndReturn.solve(p, 'vi');
        expect(result.answers.find((a) => a.id === 'displacement')?.value).toBe(0);
        expect(JSON.stringify(result.notes)).not.toContain('dương');
      }
  });

  it('tells the learner about an impossible value of an edited file and still draws', () => {
    for (const bad of [{ v1: 0 }, { t2: -1 }, { L1: Infinity }, { L2: NaN }, { v2: 1e-300 }]) {
      const p = { ...goAndReturn.defaults, ...bad };
      expect(goAndReturn.validate?.(p)).toHaveLength(1);
      expect(Object.values(goAndReturn.engineParams?.(p) ?? {}).every(Number.isFinite)).toBe(true);
      expect(Object.values(goAndReturn.view(p)).every(Number.isFinite)).toBe(true);
    }
    expect(goAndReturn.validate?.(goAndReturn.defaults)).toEqual([]);
  });
});
