import { describe, expect, it } from 'vitest';
import { ARM_UP, CLIMB_MAX, climbNeeded, reachTop, smooth01 } from './reach';

describe('how high a standing hand reaches, and the climb for the rest', () => {
  it('reaches the eye plus an arm, from the feet — not the interaction distance', () => {
    expect(reachTop(0, 1.6)).toBeCloseTo(1.6 + ARM_UP, 12);
    expect(reachTop(0.3, 1.6)).toBeCloseTo(2.35, 12); // standing on something 0.3 m high
  });

  it('needs no climb for what a hand reaches, the excess above it otherwise, at most a bench', () => {
    expect(climbNeeded(1.2, 0, 1.6)).toBe(0);
    expect(climbNeeded(reachTop(0, 1.6), 0, 1.6)).toBe(0);
    expect(climbNeeded(2.25, 0, 1.6)).toBeCloseTo(0.2, 12);
    expect(climbNeeded(5, 0, 1.6)).toBe(CLIMB_MAX);
    // A point on a bench top is higher for the feet on the floor than for those on the bench.
    expect(climbNeeded(2.2, 0.2, 1.6)).toBe(0);
  });

  it('eases 0…1 and stays inside it', () => {
    expect(smooth01(-1)).toBe(0);
    expect(smooth01(0.5)).toBe(0.5);
    expect(smooth01(2)).toBe(1);
  });
});
