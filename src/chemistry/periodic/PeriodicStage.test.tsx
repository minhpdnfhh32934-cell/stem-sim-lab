import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import type { XYChartProps } from '@/ui/charts/XYChart';
import { ELEMENTS } from '../data/elements';
import { PeriodicStage } from './PeriodicStage';
import { TrendBottom } from './TrendBottom';
import { PROPERTIES, usePeriodicStore } from './store';

const chartCapture = vi.hoisted((): { props: unknown } => ({ props: null }));
vi.mock('@/ui/charts/XYChart', () => ({
  XYChart: (props: unknown) => {
    chartCapture.props = props;
    return null;
  },
}));

const initial = usePeriodicStore.getState();
afterEach(() => {
  cleanup();
  usePeriodicStore.setState(initial, true);
  useSettingsStore.setState({ locale: 'vi' });
  chartCapture.props = null;
});

describe('periodic table search', () => {
  it('a symbol, a number or a name opens its own element (Ca is not Carbon)', () => {
    render(<PeriodicStage />);
    const box = screen.getByRole('searchbox');
    const found = (q: string) => {
      fireEvent.change(box, { target: { value: q } });
      return usePeriodicStore.getState().selected;
    };
    const wrong = ELEMENTS.filter((el) => found(el.symbol) !== el.z).map((el) => el.symbol);
    expect(wrong).toEqual([]);
    expect(found('20')).toBe(20);
    expect(found('sắt')).toBe(26);
    expect(found('sodium')).toBe(11);
  });

  it('the trend chart carries values through element 118', () => {
    usePeriodicStore.setState({ selected: 109, colorBy: 'ie' });
    render(<TrendBottom />);
    const chart = chartCapture.props as XYChartProps | null;
    expect(chart?.x[chart.x.length - 1]).toBe(118);
    const index = chart?.x.indexOf(109) ?? -1;
    const meitnerium = ELEMENTS.find((element) => element.z === 109);
    expect(chart?.series[0]?.y[index]).toBe(PROPERTIES.ie.value(meitnerium!));
  });

  it('the English category legend stays clear of the group numbers', () => {
    useSettingsStore.setState({ locale: 'en' });
    render(<PeriodicStage />);
    expect(screen.getByText('Post\u2011transition metal')).toBeInTheDocument();
    const css = readFileSync('src/chemistry/chem.css', 'utf8');
    expect(css).toMatch(
      /\.shell:not\(\[data-compact\]\) \.pt__legend\s*\{[^}]*margin:\s*-3px var\(--space-2\);/s,
    );
  });
});
