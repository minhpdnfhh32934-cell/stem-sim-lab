import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import type uPlotType from 'uplot';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { XYChart } from './XYChart';

// The plot itself (uPlot needs matchMedia and a canvas) is not under test here: by default it
// never loads; a test can hand in a fake uPlot that records its options.
const plot = vi.hoisted(() => ({ load: (): Promise<unknown> => new Promise(() => undefined) }));
vi.mock('./uplot', () => ({
  SERIES_VARS: ['--chart-1'],
  loadUPlot: () => plot.load(),
}));

afterEach(() => {
  plot.load = () => new Promise(() => undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const chart = (
  <XYChart x={[0, 1, 2]} series={[{ label: 'N', y: [1, 2, 4] }]} xLabel="t" yLabel="N" />
);

/** The fake plots made, with the cursor positions they were sent. */
let made: { over: HTMLElement; cursor: { left: number; top: number }[] }[] = [];

/** Renders a chart with a fake uPlot and returns the options it was built with. */
async function optionsOf(element: ReactElement): Promise<uPlotType.Options> {
  const captured: uPlotType.Options[] = [];
  made = [];
  class FakePlot {
    root = document.createElement('div');
    over = document.createElement('div');
    cursor: { left: number; top: number }[] = [];
    constructor(opts: uPlotType.Options) {
      captured.push(opts);
      made.push(this);
    }
    setCursor(c: { left: number; top: number }) {
      this.cursor.push(c);
    }
    setSize() {}
    setData() {}
    destroy() {}
    static paths = {};
  }
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  plot.load = () => Promise.resolve(FakePlot);
  render(element);
  await waitFor(() => {
    expect(captured).toHaveLength(1);
  });
  const opts = captured[0];
  if (!opts) throw new Error('uPlot was not created');
  return opts;
}

type SpaceFn = (u: unknown, axis: number, lo: number, hi: number, dim: number) => number;

describe('XYChart CSV export', () => {
  it('is an Advanced-mode tool: Basic shows no CSV button', () => {
    useSettingsStore.setState({ uiMode: 'basic' });
    render(chart);
    expect(screen.queryByRole('button', { name: 'Xuất CSV' })).toBeNull();
  });

  it('Advanced offers it', () => {
    useSettingsStore.setState({ uiMode: 'advanced' });
    render(chart);
    expect(screen.getByRole('button', { name: 'Xuất CSV' })).toBeInTheDocument();
    useSettingsStore.setState({ uiMode: 'basic' });
  });
});

describe('XYChart axes', () => {
  it('axis titles carry the units passed in (not only the legend and the CSV)', async () => {
    const opts = await optionsOf(
      <XYChart
        x={[0, 1, 2]}
        series={[{ label: 'v', y: [0, 1, 2] }]}
        xLabel="[S]"
        yLabel="Tốc độ v"
        xUnit="mM"
        yUnit="mM/phút"
      />,
    );
    expect(opts.axes?.[0]?.label).toBe('[S] (mM)');
    expect(opts.axes?.[1]?.label).toBe('Tốc độ v (mM/phút)');
  });

  it('a chart without units keeps the bare titles', async () => {
    const opts = await optionsOf(chart);
    expect(opts.axes?.[0]?.label).toBe('t');
    expect(opts.axes?.[1]?.label).toBe('N');
  });

  it('the y axis spaces its ticks for the plot height (several numbers on a short chart)', async () => {
    const opts = await optionsOf(chart);
    const space = opts.axes?.[1]?.space;
    expect(typeof space).toBe('function');
    const at = (h: number) => (space as SpaceFn)(null, 1, 0, 1, h);
    expect(at(77)).toBeLessThan(30);
    expect(at(400)).toBe(30);
  });

  it('whole-number x ticks and a line with markers when asked (hydrides by period, #255)', async () => {
    const opts = await optionsOf(
      <XYChart
        x={[2, 3, 4, 5]}
        series={[{ label: 'IVA', y: [1, 2, null, 4], markers: true }]}
        xLabel="Chu kì"
        yLabel="t"
        xIntegers
      />,
    );
    type SplitsFn = (u: unknown, i: number, lo: number, hi: number) => number[];
    expect((opts.axes?.[0]?.splits as SplitsFn)(null, 0, 1.8, 5.2)).toEqual([2, 3, 4, 5]);
    expect(opts.series[1]).toMatchObject({ width: 2, points: { show: true } });
    const plain = await optionsOf(chart);
    expect(plain.axes?.[0]?.splits).toBeUndefined();
  });
});

describe('XYChart by touch (#402)', () => {
  it('a finger pressed and dragged on the plot moves the cursor; a mouse is left to uPlot', async () => {
    await optionsOf(chart);
    const over = made[0]?.over;
    if (!over) throw new Error('no plot area');
    over.getBoundingClientRect = () => DOMRect.fromRect({ x: 40, y: 10, width: 300, height: 200 });
    fireEvent.pointerDown(over, { pointerType: 'touch', clientX: 100, clientY: 60 });
    fireEvent.pointerMove(over, { pointerType: 'touch', clientX: 150, clientY: 70 });
    fireEvent.pointerMove(over, { pointerType: 'mouse', clientX: 200, clientY: 70 });
    expect(made[0]?.cursor).toEqual([
      { left: 60, top: 50 },
      { left: 110, top: 60 },
    ]);
  });
});

describe('XYChart while a lesson plays', () => {
  /** A fake uPlot that runs the chart's own draw hooks: the calls it got, the markers it drew. */
  async function played() {
    vi.useFakeTimers();
    const calls: string[] = [];
    const markers: number[] = [];
    class FakePlot {
      root = document.createElement('div');
      over = document.createElement('div');
      cursor = {};
      axes = [];
      bbox = { left: 0, top: 0, width: 300, height: 200 };
      ctx = Object.fromEntries(
        ['save', 'restore', 'setLineDash', 'beginPath', 'moveTo', 'lineTo', 'stroke'].map((f) => [
          f,
          () => undefined,
        ]),
      );
      constructor(
        private opts: uPlotType.Options,
        public data: number[][],
      ) {}
      valToPos(v: number) {
        markers.push(v);
        return v;
      }
      draw() {
        for (const hook of this.opts.hooks?.draw ?? []) hook?.(this as unknown as uPlotType);
      }
      setData(data: number[][]) {
        this.data = data;
        calls.push('setData');
        this.draw();
      }
      redraw(paths: boolean) {
        calls.push(paths ? 'curves' : 'marker');
        this.draw();
      }
      valToIdx = () => 0;
      setLegend() {}
      setSize() {}
      destroy() {}
    }
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    plot.load = () => Promise.resolve(FakePlot);
    // New arrays with the same values every time: a lesson may build its series while it renders.
    const at = (marker: number, y = [1, 2, 4]) => (
      <XYChart
        x={[0, 1, 2]}
        series={[{ label: 'N', y: [...y] }]}
        xLabel="t"
        yLabel="N"
        marker={marker}
      />
    );
    const view = render(at(0));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    calls.length = 0;
    return {
      calls,
      markers,
      show: (m: number, y?: number[]) => {
        view.rerender(at(m, y));
      },
    };
  }

  it('a marker that moves leaves the curves alone; new values draw them again', async () => {
    const { calls, show } = await played();
    show(1);
    expect(calls).toEqual(['marker']);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    show(1, [1, 2, 5]);
    expect(calls).toEqual(['marker', 'setData']);
  });

  it('draws at the rate of the quality tier, and always the last marker', async () => {
    const { calls, markers, show } = await played();
    for (let i = 1; i <= 60; i++) {
      show(i / 60);
      await act(() => vi.advanceTimersByTimeAsync(1000 / 60));
    }
    // Medium: 15 a second.
    expect(calls.length).toBeLessThanOrEqual(16);
    show(1.7);
    await act(() => vi.advanceTimersByTimeAsync(1000 / 15));
    expect(markers.at(-1)).toBe(1.7);
  });
});
