import { render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { electricField } from '@/physics/field/scenes';
import { fluidFall } from '@/physics/fluid/scenes';
import { freeFall } from '@/physics/projectile/scenes';
import { uniformMotion } from '@/physics/linear/scenes';
import { hookeSpring, springPendulum } from '@/physics/spring/scenes';
import type { Params, PhysicsScene } from '@/physics/types';
import { useCompareStore } from './compare';
import { GraphPanel } from './GraphPanel';
import { sim } from './runtime';
import { useSimStore } from './simStore';

// A uPlot that records the series each chart is created with (jsdom has no ResizeObserver).
const created: string[][] = [];
const dashes: (number[] | null)[][] = [];
const datasets: unknown[][][] = [];
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);
vi.mock('@/ui/charts/uplot', () => ({
  SERIES_VARS: ['--chart-1', '--chart-2'],
  loadUPlot: () =>
    Promise.resolve(
      class {
        over = document.createElement('div');
        root = document.createElement('div');
        cursor = {};
        data: unknown[][] = [[]];
        setLegend() {}
        constructor(
          opts: {
            series: { label?: string; dash?: number[] }[];
            legend: { mount: (u: unknown, el: HTMLElement) => void };
          },
          data: unknown[][],
        ) {
          const legend = document.createElement('table');
          for (const s of opts.series) {
            const label = legend.insertRow().insertCell();
            label.className = 'u-label';
            label.textContent = s.label ?? '';
          }
          opts.legend.mount(this, legend);
          created.push(opts.series.map((s) => s.label ?? ''));
          dashes.push(opts.series.map((s) => s.dash ?? null));
          datasets.push(data);
        }
        setData(data: unknown[][]) {
          datasets.push(data);
        }
        setSize() {}
        destroy() {}
      },
    ),
}));

async function chartFor(scene: PhysicsScene, params: Params) {
  created.length = 0;
  datasets.length = 0;
  useSimStore.setState({ scene, params });
  const view = render(<GraphPanel />);
  await waitFor(() => {
    expect(created.length).toBeGreaterThan(0);
  });
  view.unmount();
  return created.at(-1) ?? [];
}

describe('GraphPanel: series a parameter hides (UI-13)', () => {
  it('"1 vật": the chart and its legend have no body B', async () => {
    expect(await chartFor(uniformMotion, { ...uniformMotion.defaults, twoBodies: 0 })).toEqual([
      't',
      'x (A)',
    ]);
    expect(await chartFor(uniformMotion, { ...uniformMotion.defaults, twoBodies: 1 })).toEqual([
      't',
      'x (A)',
      'x (B)',
    ]);
  });

  it('a scene without `when` keeps every series of its first graph', async () => {
    const first = freeFall.graphs[0];
    const labels = await chartFor(freeFall, { ...freeFall.defaults, g: 9.81 });
    expect(labels).toEqual(['t', ...(first?.series.map((s) => s.label.vi) ?? [])]);
  });
});

describe('GraphPanel: a curve that can lie on another is dashed (UI-23)', () => {
  it('Eₓ is dashed over E (the same line while E_y = 0); a scene without `dash` stays solid', async () => {
    const labels = await chartFor(electricField, electricField.defaults);
    const dash = dashes.at(-1) ?? [];
    expect(dash[labels.indexOf('Eₓ')]).toEqual([7, 5]);
    expect(dash[labels.indexOf('E')]).toBeNull();
    await chartFor(freeFall, { ...freeFall.defaults, g: 9.81 });
    expect((dashes.at(-1) ?? []).every((d) => d === null)).toBe(true);
  });
});

describe('GraphPanel: the legend beside the plot', () => {
  it('writes the index of E_y as a subscript, not with an underscore', async () => {
    useSimStore.setState({ scene: electricField, params: electricField.defaults });
    const view = render(<GraphPanel />);
    await waitFor(() => {
      expect(view.container.querySelectorAll('.u-label sub')).toHaveLength(1);
    });
    const labels = [...view.container.querySelectorAll('.u-label')].map((e) => e.innerHTML);
    expect(labels).toEqual(['t', 'E', 'Eₓ', 'E<sub>y</sub>']);
  });
});

describe('GraphPanel: time-chart guides', () => {
  it('shows a guide as a dashed, labelled series with its reference values', async () => {
    const graph = fluidFall.graphs.find((item) => item.guides);
    if (!graph?.guides) throw new Error('fluidFall speed graph has no terminal-speed guide');
    const guide = graph.guides(fluidFall.defaults)[0];
    if (!guide) throw new Error('fluidFall terminal-speed guide is missing at defaults');
    sim.history.clear();
    guide.points.forEach(([time]) => {
      sim.history.push(time, new Float64Array(64), true);
    });

    const labels = await chartFor(fluidFall, fluidFall.defaults);
    const index = labels.indexOf(guide.label.vi);
    expect(index).toBeGreaterThan(0);
    expect(dashes.at(-1)?.[index]).toEqual([6, 4]);
    expect(datasets.at(-1)?.[index]).toEqual(guide.points.map((point) => point[1]));
    sim.history.clear();
  });
});

describe('GraphPanel: phase portraits (#54 item 3)', () => {
  it('offers the phase graphs; the phase circle only without damping; drawn on a canvas', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    useSimStore.setState({ scene: springPendulum, params: springPendulum.defaults });
    const view = render(<GraphPanel />);
    expect(view.getByRole('radio', { name: 'Vòng tròn pha' })).toBeInTheDocument();
    await userEvent.click(view.getByRole('radio', { name: 'Không gian pha' }));
    expect(
      view.getByRole('img', { name: 'Không gian pha: v (m/s) theo x (m)' }),
    ).toBeInTheDocument();
    view.unmount();
    useSimStore.setState({ scene: hookeSpring, params: hookeSpring.defaults });
    const damped = render(<GraphPanel />);
    expect(damped.getByRole('radio', { name: 'Không gian pha' })).toBeInTheDocument();
    expect(damped.queryByRole('radio', { name: 'Vòng tròn pha' })).toBeNull();
    damped.unmount();
  });
});

describe('GraphPanel: a pinned run is drawn dashed beside the current one', () => {
  const pin = () => {
    // A run is pinned on the open scene: opening another one clears the pin (compare.ts).
    useSimStore.setState({ scene: freeFall, params: { ...freeFall.defaults, g: 9.81 } });
    useCompareStore.getState().pin({
      sceneId: freeFall.id,
      tracks: [],
      params: { ...freeFall.defaults, g: 9.81 },
      run: { times: [0, 0.1], states: [Float64Array.of(0, 0, 0, 0), Float64Array.of(0, 0, 0, 0)] },
    });
  };
  it('keeps a curve of the pinned run that the current one hides', async () => {
    const p = { ...fluidFall.defaults, g: 9.81 };
    const graph = fluidFall.graphs.find((g) => g.series.some((s) => s.when));
    const optional = graph?.series.find((s) => s.when);
    const choice = fluidFall.params.find((d) => d.kind === 'choice');
    if (!graph || !optional?.when || !choice) throw new Error('fluidFall has no optional curve');
    const values = (choice.choices ?? []).map((c) => ({ ...p, [choice.key]: c.value }));
    const shows = values.find((v) => optional.when?.(v));
    const hides = values.find((v) => !optional.when?.(v));
    if (!shows || !hides) throw new Error('no choice changes the curve');
    useSimStore.setState({ scene: fluidFall, params: shows });
    useCompareStore.getState().pin({
      sceneId: fluidFall.id,
      tracks: [],
      params: shows,
      run: { times: [0, 0.1], states: [new Float64Array(64), new Float64Array(64)] },
    });
    const labels = await chartFor(fluidFall, hides);
    expect(labels).not.toContain(optional.label.vi);
    expect(labels).toContain(`${optional.label.vi} · đã ghim`);
    useCompareStore.getState().clear();
  });

  it('adds each shown curve again, dashed, named "đã ghim", in either shell', async () => {
    pin();
    const first = freeFall.graphs[0]?.series ?? [];
    const labels = await chartFor(freeFall, { ...freeFall.defaults, g: 9.81 });
    expect(labels).toEqual([
      't',
      ...first.map((s) => s.label.vi),
      ...first.map((s) => `${s.label.vi} · đã ghim`),
    ]);
    const dash = dashes.at(-1) ?? [];
    expect(dash.slice(1 + first.length).every((d) => d !== null)).toBe(true);
    expect(await chartFor(freeFall, { ...freeFall.defaults, g: 9.81 })).toEqual([
      't',
      ...first.map((s) => s.label.vi),
      ...first.map((s) => `${s.label.vi} · đã ghim`),
    ]);
    useCompareStore.getState().clear();
  });
});
