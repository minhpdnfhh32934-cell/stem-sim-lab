import { describe, expect, it } from 'vitest';
import { StagesEngine } from './engine';
import { createTrack, stateAt } from './model';

function engineParams(tEnd: number, A1T = 0.13, A2T = 0.12) {
  return {
    x0A: 0,
    v0A: 1,
    A1T,
    A1a: 2,
    A2T,
    A2a: -1,
    A3a: 0,
    A3v: 0.5,
    tEnd,
  };
}

describe('StagesEngine', () => {
  it('evaluates exactly through two boundaries inside one fixed step', () => {
    const engine = new StagesEngine();
    const p = engineParams(65, 0.11, 0.001);
    const track = createTrack(0, 1, [
      { T: 0.11, a: 2 },
      { T: 0.001, a: -1 },
      { a: 0, v: 0.5 },
    ]);
    engine.reset(p);

    const target = 9 * engine.dt;
    while (engine.time() < target) engine.step();
    const out = new Float64Array(engine.stateSize);
    engine.readState(out);
    const expected = stateAt(track, engine.time());
    expect(engine.time()).toBeCloseTo(target, 12);
    expect(engine.time() - engine.dt).toBeLessThan(0.11);
    expect(engine.time()).toBeGreaterThan(0.111);
    expect(Array.from(out.slice(0, 4))).toEqual([expected.x, expected.v, expected.a, expected.s]);
  });

  it('keeps an exact boundary step and recomputes state when replay seeks to a boundary', () => {
    const engine = new StagesEngine();
    const boundary = 2 / 240;
    const p = engineParams(1, boundary, 0.1);
    const track = createTrack(0, 1, [
      { T: boundary, a: 2 },
      { T: 0.1, a: -1 },
      { a: 0, v: 0.5 },
    ]);
    engine.reset(p);
    engine.step();
    engine.step();
    expect(engine.time()).toBeCloseTo(boundary, 12);

    engine.writeState(new Float64Array(engine.stateSize), boundary);
    const out = new Float64Array(engine.stateSize);
    engine.readState(out);
    const expected = stateAt(track, boundary);
    expect(Array.from(out.slice(0, 4))).toEqual([expected.x, expected.v, expected.a, expected.s]);
  });

  it('keeps a second body independent, pads an absent body with zero, and ignores input safely', () => {
    const engine = new StagesEngine();
    engine.reset({
      ...engineParams(0.2),
      twoBodies: 1,
      x0B: 3,
      v0B: -2,
      B1a: 0,
    });
    const out = new Float64Array(engine.stateSize);
    engine.readState(out);
    expect(Array.from(out.slice(4))).toEqual([3, -2, 0, 0]);
    expect(engine.input({ kind: 'dragStart', body: 9, x: 0, y: 0 })).toBe(false);

    engine.reset(engineParams(0.2));
    engine.readState(out);
    expect(Array.from(out.slice(4))).toEqual([0, 0, 0, 0]);
  });

  it('rejects gaps in the encoded stages instead of silently dropping later stages', () => {
    const engine = new StagesEngine();
    expect(() => {
      engine.reset({ x0A: 0, v0A: 0, A2a: 0 });
    }).toThrow();
    expect(() => {
      engine.reset({ x0A: 0, v0A: 0, A1a: 0, A2a: 0 });
    }).toThrow();
  });
});
