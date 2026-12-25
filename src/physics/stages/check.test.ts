import { describe, expect, it } from 'vitest';
import { numericStages } from './check';
import { createTrack, stateAt } from './model';

describe('numeric staged check', () => {
  it('integrates path through a turn by stopping at the velocity-zero event', () => {
    const track = createTrack(0, 1, [
      { T: 1, a: -2 },
      { a: 0, v: 0 },
    ]);
    const numeric = numericStages([track], 1);
    const exact = stateAt(track, 1);
    expect(numeric.time).toBe(1);
    expect(numeric.bodies[0]?.x).toBeCloseTo(exact.x, 11);
    expect(numeric.bodies[0]?.v).toBe(exact.v);
    expect(numeric.bodies[0]?.s).toBeCloseTo(exact.s, 11);
    expect(numeric.bodies[0]?.s).toBeCloseTo(0.5, 11);
  });

  it('locates an optional terminal position event independently', () => {
    const track = createTrack(0, 2, [{ a: 0 }]);
    const numeric = numericStages([track], 5, [{ type: 'x', body: 0, value: 3, id: 'line' }]);
    expect(numeric.stoppedBy).toBe('line');
    expect(numeric.time).toBeCloseTo(1.5, 11);
    expect(numeric.bodies[0]?.x).toBeCloseTo(3, 11);
  });
});
