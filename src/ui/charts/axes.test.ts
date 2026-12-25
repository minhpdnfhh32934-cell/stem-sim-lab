import { describe, expect, it, vi } from 'vitest';
import type uPlotType from 'uplot';
import { X_AXIS_SIZE, axisLabel, legendValue, restLegend, yTickSpace } from './axes';

describe('chart axes', () => {
  it('the legend reads the present moment until a pointer is on the plot', () => {
    const setLegend = vi.fn();
    const plot = (left: number, xs: number[]) =>
      ({
        cursor: { left },
        data: [xs],
        legend: { idx: left < 0 ? 2 : null },
        valToIdx: (x: number) => xs.indexOf(x),
        setLegend,
      }) as unknown as uPlotType;
    restLegend(plot(-10, [0, 1, 2]), 2);
    expect(setLegend).toHaveBeenLastCalledWith({ idx: 2 }, false);
    restLegend(plot(40, [0, 1, 2]), 2);
    restLegend(plot(-10, []), 2);
    expect(setLegend).toHaveBeenCalledTimes(1);
    // The moment is no longer marked: its values go too.
    restLegend(plot(-10, [0, 1, 2]), null);
    expect(setLegend).toHaveBeenLastCalledWith({ idx: null }, false);
  });

  it('at rest the legend reads the formula at the marked moment, never between two samples', () => {
    const plot = (left: number) => ({ cursor: { left } }) as unknown as uPlotType;
    const square = (x: number) => x * x;
    expect(legendValue(plot(-10), 9, 3.5, square)).toBe(12.25);
    // No formula, or no marked moment: the sample; a pointer reads its own sample.
    expect(legendValue(plot(-10), 9, 3.5, undefined)).toBe(9);
    expect(legendValue(plot(-10), null, null, square)).toBeNull();
    expect(legendValue(plot(40), 9, 3.5, square)).toBe(9);
  });

  it('an axis title carries its unit when there is one', () => {
    expect(axisLabel('[S]', 'mM')).toBe('[S] (mM)');
    expect(axisLabel('Tốc độ v', 'mM/phút')).toBe('Tốc độ v (mM/phút)');
    expect(axisLabel('Thế hệ')).toBe('Thế hệ');
    expect(axisLabel('Thế hệ', '')).toBe('Thế hệ');
  });

  it('a label that already ends with its unit in brackets does not get it twice', () => {
    expect(axisLabel('r (pm)', 'pm')).toBe('r (pm)');
    expect(axisLabel('Tốc độ v (m/s) ', 'm/s')).toBe('Tốc độ v (m/s) ');
    // A different unit in brackets is not the same unit: it is still added.
    expect(axisLabel('f(v) (s/m)', 'm/s')).toBe('f(v) (s/m) (m/s)');
    expect(axisLabel('f(v)', 'v')).toBe('f(v) (v)');
  });

  it('a short plot still gets at least three y ticks; a tall one keeps uPlot’s spacing', () => {
    // uPlot picks the smallest nice step (1, 2, 5 × 10ᵏ) whose ticks are at least `space` apart.
    const ticks = (range: number, height: number) => {
      const space = yTickSpace(height);
      for (let k = -3; k <= 6; k++)
        for (const m of [1, 2, 5]) {
          const step = m * 10 ** k;
          if ((step / range) * height >= space) return Math.floor(range / step) + 1;
        }
      return 1;
    };
    // The bottom panel's plot measured 77 px; ranges as in the lessons (e.g. dN/dt −55…125).
    for (const range of [1, 1.2, 45, 180, 200, 250, 1000])
      expect(ticks(range, 77), `range ${String(range)}`).toBeGreaterThanOrEqual(3);
    expect(yTickSpace(400)).toBe(30);
    // Never so close that the numbers touch.
    expect(yTickSpace(20)).toBe(14);
    expect(yTickSpace(0)).toBe(30);
    expect(yTickSpace(Number.NaN)).toBe(30);
  });

  it('the x axis is compact (values and title in about 50 px, not uPlot’s 80)', () => {
    expect(X_AXIS_SIZE.size + X_AXIS_SIZE.labelSize).toBeLessThanOrEqual(56);
  });
});
