import { describe, expect, it } from 'vitest';
import { gasClock } from './clock';
import { gas, numberDensity, rmsSpeed } from './model';
import { BOX, inBox, moleculeAt } from './molecules';
import { setGas, useGasStore } from './store';

describe('the molecules on screen', () => {
  it('as many as μ·a³: twice as many at twice p, half as many at twice T', () => {
    expect(inBox(1e5, 273)).toBeCloseTo(numberDensity(1e5, 273) * 1.331e-24, 9);
    expect(Math.round(inBox(1e5, 273))).toBe(35);
    expect(inBox(2e5, 273) / inBox(1e5, 273)).toBeCloseTo(2, 12);
    expect(inBox(1e5, 546) / inBox(1e5, 273)).toBeCloseTo(0.5, 12);
  });

  it('fly straight at √(v̄²) and bounce off the walls: inside the cube, the speed kept', () => {
    const v = rmsSpeed(gas('oxygen'), 273);
    for (let k = 0; k < 35; k++) {
      let last = moleculeAt(k, v, 0);
      for (let t = 0.1; t <= 100; t += 0.1) {
        const m = moleculeAt(k, v, t);
        expect(Math.min(m.x, m.y)).toBeGreaterThanOrEqual(0);
        expect(Math.max(m.x, m.y)).toBeLessThanOrEqual(BOX);
        // 1 nm/ps = 1 000 m/s; no jump from one picture to the next.
        expect(Math.hypot(m.vx, m.vy) * 1e3).toBeCloseTo(v, 9);
        expect(Math.hypot(m.x - last.x, m.y - last.y)).toBeLessThanOrEqual(v * 1e-4 + 1e-9);
        last = m;
      }
    }
  });

  it('have a clock of their own; the textbook’s tables stand still', () => {
    setGas({ tab: 'molecules' });
    expect(gasClock.get()).toMatchObject({ kind: 'time', at: 0, text: { vi: 't = 0 ps' } });
    gasClock.seek(12.5);
    expect(useGasStore.getState().flight).toBe(12.5);
    // A new gas is seen at the same moment.
    setGas({ T: 300 });
    expect(useGasStore.getState().flight).toBe(12.5);
    setGas({ tab: 'data' });
    expect(gasClock.get()).toBeNull();
    setGas({ tab: 'process', T: 273, flight: 0 });
    expect(gasClock.get()?.kind).toBe('sweep');
  });
});
