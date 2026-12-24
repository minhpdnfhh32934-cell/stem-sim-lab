import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type uPlotType from 'uplot';
import { formatNumber, useT } from '@/app/i18n';
import { useLocalized } from '@/app/i18n/localized';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useTierConfig } from '@/perf/perfStore';
import type { GraphDef } from '@/physics/types';
import { EmptyState } from '@/ui/EmptyState';
import { ChartSpline } from 'lucide-react';
import { X_AXIS_SIZE, restLegend, yTickSpace } from '@/ui/charts/axes';
import { SERIES_VARS, loadUPlot } from '@/ui/charts/uplot';
import { PhaseChart } from './PhaseChart';
import { type Ghost, useCompareStore } from './compare';
import { alignRuns, graphData, graphDataWithGuides, visibleSeries } from './data';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { useTrailingRedraw } from './useTrailingRedraw';
import { subscriptElement } from '@/ui/subscripts';

/** Graphs of the running simulation: against time (uPlot, crosshair + live legend) or phase portraits. */
export function GraphPanel() {
  const t = useT();
  const L = useLocalized();
  const scene = useSimStore((s) => s.scene);
  const [graphId, setGraphId] = useState<string | null>(null);
  const params = useSimStore((s) => s.params);
  // A pinned run's curves are drawn too, dashed.
  const ghost = useCompareStore((s) => (s.ghost && s.ghost.sceneId === scene?.id ? s.ghost : null));
  // A graph whose every curve the parameters hide (the phase circle once there is damping) leaves
  // the picker.
  const offered = (g: GraphDef) => visibleSeries(g, params).length > 0;
  const picked =
    scene?.graphs.find((g) => g.id === graphId && offered(g)) ??
    scene?.graphs.find(offered) ??
    null;
  // A new chart only when the shown series change (uPlot's series are fixed at creation).
  const shownKey = picked
    ? visibleSeries(picked, params)
        .map((s) => s.id)
        .join(' ')
    : '';
  const graph = useMemo(
    () =>
      picked && {
        ...picked,
        series: picked.series.filter((s) => shownKey.split(' ').includes(s.id)),
      },
    [picked, shownKey],
  );
  if (!scene || !picked || !graph) {
    return (
      <EmptyState icon={ChartSpline} compact>
        {t('bottom.graphsEmpty')}
      </EmptyState>
    );
  }
  return (
    <div className="graph-panel">
      <div
        className="graph-panel__picker segmented"
        role="radiogroup"
        aria-label={t('graphs.choose')}
      >
        {scene.graphs.filter(offered).map((g) => (
          <button
            key={g.id}
            type="button"
            role="radio"
            aria-checked={g.id === graph.id}
            className="segmented__item"
            onClick={() => {
              setGraphId(g.id);
            }}
          >
            {L(g.title)}
          </button>
        ))}
      </div>
      {graph.x ? (
        <PhaseChart key={`${scene.id}-${graph.id}-${shownKey}`} graph={graph} />
      ) : (
        <Chart
          key={`${scene.id}-${graph.id}-${shownKey}-${ghost ? 'pin' : ''}`}
          graph={graph}
          full={picked}
          ghost={ghost}
        />
      )}
    </div>
  );
}

function Chart({
  graph,
  full,
  ghost,
}: {
  graph: GraphDef;
  /** The graph with the series this run hides too: the pinned run may have shown them. */
  full: GraphDef;
  ghost: Ghost | null;
}) {
  const t = useT();
  const L = useLocalized();
  const locale = useSettingsStore((s) => s.locale);
  const theme = useResolvedTheme();
  const tier = useTierConfig();
  const hostRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlotType | null>(null);
  // uPlot's plot area: the "no data" note goes there, never over the axes.
  const [plotArea, setPlotArea] = useState<HTMLElement | null>(null);
  const cursorT = useRef<number | null>(null);
  /** The moment on the stage: what the legend reads while no pointer is on the graph. */
  const shownT = useRef<number | undefined>(undefined);
  const dataVersion = useSimStore((s) => s.dataVersion);
  const scrubTime = useSimStore((s) => s.scrubTime);
  const params = useSimStore((s) => s.params);
  const hasData = sim.history.length > 1;
  const guideKey = (graph.guides?.(params) ?? []).map((guide) => L(guide.label)).join('\u0000');
  const guideLabels = useMemo(() => (guideKey ? guideKey.split('\u0000') : []), [guideKey]);
  // The pinned run's series that its own parameters showed, from its own samples.
  const pinned = useMemo(() => {
    if (!ghost) return null;
    const g = { ...full, series: visibleSeries(full, ghost.params) };
    const run = { ...ghost.run, length: ghost.run.times.length };
    return { graph: g, data: graphData(g, ghost.params, 4000, run) };
  }, [full, ghost]);

  // Create the plot (again on theme/locale/graph change).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void loadUPlot().then((UPlot) => {
      if (disposed) return;
      const cs = getComputedStyle(document.documentElement);
      const css = (v: string) => cs.getPropertyValue(v).trim();
      const axisStroke = css('--text-muted');
      const gridStroke = css('--stage-grid-major');
      const nf = {
        // Rounding noise of the engine is a zero, as in the phase charts.
        format: (v: number) =>
          formatNumber(locale, Math.abs(v) < 1e-12 ? 0 : v, { maximumSignificantDigits: 4 }),
      };
      const opts: uPlotType.Options = {
        width: host.clientWidth || 600,
        height: Math.max(120, host.clientHeight || 180),
        scales: { x: { time: false } },
        // Top: room for half the highest y value only (uPlot's automatic 17 px).
        padding: [8, null, null, null],
        // The live legend is a column beside the plot: the plot keeps the panel's whole height
        // whatever the number of series (a row under or above it took 24–48 px of a 144 px box).
        legend: {
          live: true,
          mount: (_u, el) => {
            legendRef.current?.appendChild(el);
          },
        },
        cursor: { drag: { x: false, y: false }, points: { size: 8 } },
        axes: [
          {
            stroke: axisStroke,
            grid: { stroke: gridStroke, width: 1 },
            ticks: { stroke: gridStroke, size: 6 },
            // Compact, as in the shared XYChart: uPlot's 50 + 30 px left a 35 px plot.
            ...X_AXIS_SIZE,
            label: t('graphs.time'),
            values: (_u, vals) => vals.map((v) => nf.format(v)),
          },
          {
            stroke: axisStroke,
            grid: { stroke: gridStroke, width: 1 },
            ticks: { stroke: gridStroke },
            label: L(graph.yLabel),
            size: 60,
            labelSize: 20,
            space: (_u, _axis, _min, _max, plotHeight) => yTickSpace(plotHeight),
            values: (_u, vals) => vals.map((v) => nf.format(v)),
          },
        ],
        series: [
          // No cursor: a dash, not "0 s" (Intl formats null as 0).
          {
            label: 't',
            value: (_u: uPlotType, v: number | null) => (v === null ? '—' : `${nf.format(v)} s`),
          },
          ...graph.series.map((s, i) => ({
            label: L(s.label),
            stroke: css(s.color ?? SERIES_VARS[i % SERIES_VARS.length] ?? '--chart-1'),
            width: 2,
            pxAlign: 0,
            ...(s.dash ? { dash: s.dash } : {}),
            // shortcut: beside a pinned run this also joins over a value that is undefined for a while
            // (tension while held); uPlot tells the two apart if alignRuns writes `undefined`.
            ...(pinned ? { spanGaps: true } : {}),
            points: { show: false },
            value: (_u: uPlotType, v: number | null) => (v === null ? '—' : nf.format(v)),
          })),
          ...guideLabels.map((label) => ({
            label,
            // Never sets the scale: a terminal speed of 147 m/s would flatten curves that end at 20.
            auto: false,
            stroke: css('--text-muted'),
            width: 1.5,
            pxAlign: 0,
            dash: [6, 4],
            spanGaps: true,
            points: { show: false },
            value: (_u: uPlotType, v: number | null) => (v === null ? '—' : nf.format(v)),
          })),
          // Same hue as its current curve, dashed (dotted under a curve that is dashed already).
          ...(pinned?.graph.series.map((s) => {
            const shown = graph.series.findIndex((c) => c.id === s.id);
            const i = shown < 0 ? full.series.findIndex((c) => c.id === s.id) : shown;
            return {
              label: `${L(s.label)} · ${t('stage.pinnedRun')}`,
              stroke: css(
                s.color ?? SERIES_VARS[Math.max(0, i) % SERIES_VARS.length] ?? '--chart-1',
              ),
              width: 1.5,
              pxAlign: 0,
              dash: s.dash ? [2, 4] : [6, 5],
              spanGaps: true,
              points: { show: false },
              value: (_u: uPlotType, v: number | null) => (v === null ? '—' : nf.format(v)),
            };
          }) ?? []),
        ],
        hooks: {
          setLegend: [
            (u) => {
              restLegend(u, shownT.current);
            },
          ],
          draw: [
            (u) => {
              const tt = cursorT.current;
              if (tt === null) return;
              const x = u.valToPos(tt, 'x', true);
              const ctx = u.ctx;
              ctx.save();
              ctx.strokeStyle = css('--stage-accent');
              ctx.lineWidth = 1.5 * devicePixelRatio;
              ctx.beginPath();
              ctx.moveTo(x, u.bbox.top);
              ctx.lineTo(x, u.bbox.top + u.bbox.height);
              ctx.stroke();
              ctx.restore();
            },
          ],
        },
      };
      const now = graphDataWithGuides(graph, useSimStore.getState().params);
      const data = (pinned ? alignRuns(now, pinned.data) : now) as uPlotType.AlignedData;
      const plot = new UPlot(opts, data, host);
      plotRef.current = plot;
      shownT.current = useSimStore.getState().scrubTime ?? now[0].at(-1) ?? undefined;
      restLegend(plot, shownT.current);
      plot.root.querySelectorAll('.u-legend .u-label').forEach(subscriptElement);
      setPlotArea(plot.over);
      ro = new ResizeObserver(() => {
        plot.setSize({ width: host.clientWidth, height: Math.max(120, host.clientHeight) });
      });
      ro.observe(host);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      setPlotArea(null);
      plotRef.current?.destroy();
      plotRef.current = null;
    };
  }, [graph, full, pinned, theme, locale, t, L, guideLabels]);

  const revision = useMemo(
    () => [dataVersion, scrubTime, params, graph, pinned],
    [dataVersion, scrubTime, params, graph, pinned],
  );
  useTrailingRedraw(
    () => {
      cursorT.current = scrubTime;
      const cur = graphDataWithGuides(graph, params);
      shownT.current = scrubTime ?? cur[0].at(-1) ?? undefined;
      const plot = plotRef.current;
      plot?.setData(pinned ? alignRuns(cur, pinned.data) : cur);
      if (plot) restLegend(plot, shownT.current);
    },
    revision,
    tier.graphHz,
    graph,
    scrubTime !== null,
  );

  return (
    <div className="chart chart--legend-side">
      <div ref={hostRef} className="chart__plot" />
      <div ref={legendRef} className="chart__legend" />
      {!hasData &&
        plotArea &&
        createPortal(<p className="chart__empty muted">{t('graphs.noData')}</p>, plotArea)}
    </div>
  );
}
