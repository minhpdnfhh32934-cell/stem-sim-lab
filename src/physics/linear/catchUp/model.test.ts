import { describe, expect, it } from 'vitest';
import { catchUpInput } from './model';

describe('catchUp model', () => {
  it('matches the independent start, acceleration catch, and cruise catch calculations', () => {
    const start = catchUpInput({});
    expect(start.catchPoint).toEqual({ time: 7.5, position: 7.5, speed: 1.5 });
    expect(start.maxGap).toEqual({ t: 3, gap: 2 });
    expect(start.tEnd).toBe(8.5);

    const noDelay = catchUpInput({ vB: 0.8, t0: 0, a: 0.5, vmax: 2 });
    expect(noDelay.catchPoint?.time).toBeCloseTo(3.2, 12);
    expect(noDelay.catchPoint?.position).toBeCloseTo(2.56, 12);
    expect(noDelay.catchPoint?.speed).toBeCloseTo(1.6, 12);
    expect(noDelay.maxGap.t).toBeCloseTo(1.6, 12);
    expect(noDelay.maxGap.gap).toBeCloseTo(0.64, 12);

    const door = catchUpInput({ vB: 1, t0: 1, a: 0.75, vmax: 1.5 });
    expect(door.catchPoint?.position).toBeCloseTo(6, 12);

    const cruise = catchUpInput({ vB: 1, t0: 1, a: 0.5, vmax: 1.5 });
    expect(cruise.catchPoint).toEqual({ time: 7.5, position: 7.5, speed: 1.5 });
  });

  it('distinguishes no catch from a meeting after the 10 m lane and counts the end mark', () => {
    const equalSpeed = catchUpInput({ vB: 1, t0: 1, a: 0.5, vmax: 1 });
    expect(equalSpeed.reason).toBe('never');
    expect(equalSpeed.catchPoint).toBeNull();
    expect(equalSpeed.maxGap).toEqual({ t: 3, gap: 2 });
    expect(equalSpeed.tEnd).toBe(10);

    const late = catchUpInput({ vB: 1, t0: 2, a: 0.5, vmax: 1.5 });
    expect(late.reason).toBe('tooLate');
    expect(late.potentialCatch?.position).toBeCloseTo(10.5, 12);
    expect(late.catchPoint).toBeNull();
    expect(late.tEnd).toBe(10);

    const atFinish = catchUpInput({ vB: 1, t0: 0, a: 0.2, vmax: 2 });
    expect(atFinish.catchPoint?.position).toBeCloseTo(10, 12);
    expect(atFinish.reason).toBe('caught');
  });
});
