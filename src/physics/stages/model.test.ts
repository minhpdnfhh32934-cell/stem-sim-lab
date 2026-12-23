import { describe, expect, it } from 'vitest';
import { createTrack, maxGap, meet, stateAt, timeAt } from './model';

describe('staged motion model', () => {
  it('selects the later positive-duration stage at a boundary and carries zero-stage velocity', () => {
    const track = createTrack(0, 0, [
      { T: 1, a: 1, v: 2 },
      { T: 0, a: 9, v: 20 },
      { T: 1, a: -1 },
      { a: 0 },
    ]);

    expect(stateAt(track, -1)).toEqual({ x: 0, v: 2, a: 1, s: 0, stageIndex: 0 });
    expect(stateAt(track, 1)).toEqual({ x: 2.5, v: 20, a: -1, s: 2.5, stageIndex: 2 });
    expect(stateAt(track, 2)).toEqual({ x: 22, v: 19, a: 0, s: 22, stageIndex: 3 });
  });

  it('passes velocity across zero-duration first and pre-final stages', () => {
    const first = createTrack(0, 0, [{ T: 0, a: 7, v: 2 }, { a: 0 }]);
    const beforeLast = createTrack(0, 0, [{ T: 1, a: 0, v: 1 }, { T: 0, a: 9, v: -3 }, { a: 0 }]);
    expect(stateAt(first, 0)).toEqual({ x: 0, v: 2, a: 0, s: 0, stageIndex: 1 });
    expect(stateAt(beforeLast, 1)).toEqual({ x: 1, v: -3, a: 0, s: 1, stageIndex: 2 });
  });

  it('counts path through a reversal and finds the first time a position is reached', () => {
    const track = createTrack(0, 1, [
      { T: 1, a: -2 },
      { a: 0, v: 0 },
    ]);
    expect(stateAt(track, 1)).toEqual({ x: 0, v: 0, a: 0, s: 0.5, stageIndex: 1 });
    expect(timeAt(track, 0.1875)).toBeCloseTo(0.25, 12);
    expect(timeAt(track, -1)).toBeNull();
  });

  it('rejects malformed, nonfinite and overlong tracks', () => {
    expect(() => createTrack(0, 0, [])).toThrow();
    expect(() => createTrack(0, 0, [{ a: 0 }, { a: 0 }])).toThrow();
    expect(() => createTrack(0, 0, [{ T: -1, a: 0 }, { a: 0 }])).toThrow();
    expect(() => createTrack(0, 0, [{ T: 1, a: 0 }])).toThrow();
    expect(() =>
      createTrack(0, 0, [
        { T: 1, a: 0 },
        { T: 1, a: 0 },
      ]),
    ).toThrow();
    expect(() => createTrack(0, 0, [{ T: 1, a: Number.NaN }, { a: 0 }])).toThrow();
    expect(() => createTrack(0, 0, [{ T: 1, a: 0 }, { a: 1 }])).toThrow();
  });

  it('finds a return meeting after separation and reports the first plateau time', () => {
    const a = createTrack(0, 0, [{ T: 1, a: 0, v: 0 }, { T: 1, a: 2 }, { a: 0 }]);
    const b = createTrack(0, 1, [{ a: 0 }]);
    expect(meet(a, b, 10)).toBeCloseTo(3, 12);
    expect(maxGap(a, b, 10)).toEqual({ t: 1.5, gap: 1.25 });

    const plateau = createTrack(1, 1, [{ a: 0 }]);
    const waitThenCruise = createTrack(0, 0, [
      { T: 2, a: 0, v: 0 },
      { a: 0, v: 1 },
    ]);
    expect(maxGap(waitThenCruise, plateau, 8)).toEqual({ t: 2, gap: 3 });
    expect(meet(createTrack(0, 1, [{ a: 0 }]), createTrack(2, 1, [{ a: 0 }]), 10)).toBeNull();
  });
});
