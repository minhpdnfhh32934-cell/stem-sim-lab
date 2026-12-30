import type uPlotType from 'uplot';
import { describe, expect, it } from 'vitest';
import { legendValue } from '@/ui/charts/axes';
import { logisticExponentialAt } from './data';

describe('the unlimited exponential on the logistic chart', () => {
  it('stops at the chart ceiling, including the live legend value', () => {
    const plot = { cursor: { left: -1 } } as unknown as uPlotType;
    const at = (t: number) => logisticExponentialAt(10, 0.5, t, 1300);

    expect(at(0)).toBe(10);
    expect(at(193.5)).toBeNull();
    expect(legendValue(plot, null, 193.5, at)).toBeNull();
    expect(at(1817)).toBeNull();
    expect(legendValue(plot, null, 1817, at)).toBeNull();
  });
});
