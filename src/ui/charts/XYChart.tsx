import { Download } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { formatNumber, useT } from '@/app/i18n';
import { exportCsv } from '@/app/project/actions';
import { X_AXIS_SIZE, axisLabel, legendValue, restLegend, yTickSpace } from './axes';
import { toCsv } from './csv';
import type uPlotType from 'uplot';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useTrailingRedraw } from '@/app/sim/useTrailingRedraw';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useTierConfig } from '@/perf/perfStore';
import { SERIES_VARS, loadUPlot } from './uplot';

export interface XYSeries {
  label: string;
  /** y values aligned with `x`; null = gap. */
  y: (number | null)[];
  /** The formula behind `y`: the legend writes its value at the marked x, not the nearest sample. */
  at?: (x: number) => number | null;
  /** How the legend writes a value of its own (default: 4 digits), as the page writes it. */
  write?: (y: number) => string;
  /** Draw as points only (e.g. Monte Carlo samples) instead of a line. */
  points?: boolean;
  /** A line with a marker on every value (a few measured values joined, e.g. one per period). */
  markers?: boolean;
  /** Dashed line (e.g. theory curve next to simulation data). */
  dash?: boolean;
  /** Index into the categorical palette (defaults to the series index). */
  color?: number;
  /** Draw as bars (histograms). */
  bars?: boolean;
  /** Join the line across nulls (series sampled on a different time grid than `x`). */
  spanGaps?: boolean;
}

export interface XYChartProps {
  x: number[];
  series: XYSeries[];
  xLabel: string;
  yLabel: string;
  /** Vertical marker at this x (e.g. the selected element). */
  marker?: number | null;
  /** A dot on the marker at this y (the point of a curve a running lesson has reached). */
  markerY?: number;
  /** The same for the x value. */
  xWrite?: (x: number) => string;
  xUnit?: string;
  yUnit?: string;
  yMin?: number;
  yMax?: number;
  height?: number;
  /** Bumps when data changes without a new array identity. */
  version?: number;
  /** Ticks on whole x values only (x is a count, e.g. the period). */
  xIntegers?: boolean;
  /** Base of the exported CSV file name (default: the y label). */
  csvName?: string;
}

interface Curves extends Pick<XYChartProps, 'x' | 'series'> {
  version: number | undefined;
}

const dataOf = ({ x, series }: Curves) => [x, ...series.map((s) => s.y)] as uPlotType.AlignedData;

const sameValues = (a: XYSeries['y'], b: XYSeries['y']) =>
  a === b || (a.length === b.length && a.every((v, i) => v === b[i]));

/** The same values, also in new arrays: a lesson may build them again on every render. */
const sameCurves = (a: Curves, b: Curves): boolean =>
  a.version === b.version &&
  a.series.length === b.series.length &&
  sameValues(a.x, b.x) &&
  a.series.every((s, i) => sameValues(s.y, b.series[i]?.y ?? []));

/**
 * Small uPlot line chart used by the chemistry and biology modules: one y scale (never a
 * dual axis), fixed-order palette, crosshair with a live legend.
 */
export function XYChart(props: XYChartProps) {
  const {
    x,
    series,
    xLabel,
    yLabel,
    marker,
    markerY,
    xWrite,
    xUnit,
    yUnit,
    yMin,
    yMax,
    height,
    version,
    csvName,
    xIntegers,
  } = props;
  const t = useT();
  const locale = useSettingsStore((s) => s.locale);
  const advanced = useSettingsStore((s) => s.uiMode === 'advanced');
  const theme = useResolvedTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlotType | null>(null);
  const graphHz = useTierConfig().graphHz;
  const shown = useMemo(
    () => ({ x, series, marker, markerY, version, xWrite }),
    [x, series, marker, markerY, version, xWrite],
  );
  /**
   * What the chart must show, and what it was last drawn with. The legend and the marker read
   * `drawn` only: between two draws the curves on screen are still those.
   */
  const latest = useRef(shown);
  const drawn = useRef(shown);

  const shape = series
    .map(
      (s) =>
        `${s.label}|${s.points ? 1 : 0}|${s.markers ? 1 : 0}|${s.dash ? 1 : 0}|${s.bars ? 1 : 0}`,
    )
    .join(';');

  useEffect(() => {
    latest.current = shown;
  }, [shown]);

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
        // Four digits, but never a whole number cut short (12 345 cells).
        format: (v: number) =>
          formatNumber(
            locale,
            v,
            Math.abs(v) >= 1e4 && Math.abs(v) < 1e6
              ? { maximumFractionDigits: 0 }
              : { maximumSignificantDigits: 4 },
          ),
      };
      const fmt = (v: number | null | undefined, unit?: string, write = nf.format) =>
        v === null || v === undefined ? '—' : `${write(v)}${unit ? ` ${unit}` : ''}`;
      const opts: uPlotType.Options = {
        width: host.clientWidth || 600,
        height: height ?? Math.max(140, host.clientHeight || 200),
        scales: {
          x: { time: false },
          // A fixed bound where given; the other side follows the data (with 5 % headroom).
          y:
            yMin !== undefined || yMax !== undefined
              ? {
                  range: (_u, dMin, dMax): uPlotType.Range.MinMax => {
                    const lo = yMin ?? dMin;
                    const span = Math.max(1e-12, dMax - lo);
                    return [lo, yMax ?? dMax + 0.05 * span];
                  },
                }
              : {},
        },
        legend: { live: true },
        cursor: { drag: { x: false, y: false }, points: { size: 8 } },
        axes: [
          {
            stroke: axisStroke,
            grid: { stroke: gridStroke, width: 1 },
            ticks: { stroke: gridStroke, size: 6 },
            // Compact: uPlot's 50 + 30 px left a short chart one or two y values.
            ...X_AXIS_SIZE,
            label: axisLabel(xLabel, xUnit),
            ...(xIntegers
              ? {
                  splits: (_u: uPlotType, _i: number, lo: number, hi: number) =>
                    Array.from(
                      { length: Math.max(0, Math.floor(hi) - Math.ceil(lo) + 1) },
                      (_, k) => Math.ceil(lo) + k,
                    ),
                }
              : {}),
            values: (_u, vals) => vals.map((v) => nf.format(v)),
          },
          {
            stroke: axisStroke,
            grid: { stroke: gridStroke, width: 1 },
            ticks: { stroke: gridStroke },
            label: axisLabel(yLabel, yUnit),
            size: 60,
            labelSize: 20,
            // At least about four numbers on a short chart (bottom panel), not one or two.
            space: (_u, _axis, _min, _max, plotHeight) => yTickSpace(plotHeight),
            values: (_u, vals) => vals.map((v) => nf.format(v)),
          },
        ],
        series: [
          {
            label: xLabel,
            value: (u, v: number | null) => {
              const now = drawn.current;
              const exact = now.series.some((s) => s.at) ? (m: number) => m : undefined;
              return fmt(legendValue(u, v, now.marker, exact), xUnit, now.xWrite);
            },
          },
          ...series.map((s, i) => {
            const stroke = css(SERIES_VARS[(s.color ?? i) % SERIES_VARS.length] ?? '--chart-1');
            const bars = s.bars ? UPlot.paths.bars?.({ size: [0.9, 64] }) : undefined;
            return {
              label: s.label,
              stroke,
              width: s.points ? 0 : 2,
              // Not rounded to whole pixels: a straight line stays straight.
              pxAlign: 0,
              ...(s.dash ? { dash: [6, 4] } : {}),
              ...(s.spanGaps ? { spanGaps: true } : {}),
              ...(bars ? { fill: `${stroke}59`, paths: bars } : {}),
              points:
                s.points || s.markers
                  ? { show: true, size: s.markers ? 7 : 5, fill: stroke }
                  : { show: false },
              value: (u: uPlotType, v: number | null) => {
                const now = drawn.current.series[i];
                return fmt(legendValue(u, v, drawn.current.marker, now?.at), yUnit, now?.write);
              },
            };
          }),
        ],
        hooks: {
          setLegend: [
            (u) => {
              restLegend(u, drawn.current.marker);
            },
          ],
          draw: [
            (u) => {
              // How many values the y axis shows (read by tests; uPlot draws them on canvas).
              const splits = (u.axes[1] as { _splits?: unknown[] } | undefined)?._splits;
              host.dataset.yTicks = String(splits?.length ?? 0);
            },
            (u) => {
              const { marker: m, markerY: my } = drawn.current;
              if (m === null || m === undefined) return;
              const px = u.valToPos(m, 'x', true);
              const ctx = u.ctx;
              ctx.save();
              ctx.strokeStyle = css('--stage-accent');
              ctx.lineWidth = 1.5 * devicePixelRatio;
              ctx.setLineDash([4 * devicePixelRatio, 3 * devicePixelRatio]);
              ctx.beginPath();
              ctx.moveTo(px, u.bbox.top);
              ctx.lineTo(px, u.bbox.top + u.bbox.height);
              ctx.stroke();
              if (my !== undefined) {
                ctx.fillStyle = css('--stage-accent');
                ctx.beginPath();
                ctx.arc(px, u.valToPos(my, 'y', true), 5 * devicePixelRatio, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            },
          ],
        },
      };
      drawn.current = latest.current;
      const plot = new UPlot(opts, dataOf(drawn.current), host);
      plotRef.current = plot;
      restLegend(plot, drawn.current.marker);
      // uPlot's cursor follows a mouse only: a finger dragged on the plot reads the values too
      // (#402; the listeners go with `plot.over` when the plot is destroyed).
      const follow = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') return;
        const r = plot.over.getBoundingClientRect();
        plot.setCursor({ left: e.clientX - r.left, top: e.clientY - r.top });
      };
      plot.over.addEventListener('pointerdown', follow);
      plot.over.addEventListener('pointermove', follow);
      // uPlot's height excludes the legend, so subtract it to keep the chart inside its box.
      const fit = () => {
        const legend = plot.root.querySelector<HTMLElement>('.u-legend');
        // In a low, wide box (the bottom panel) the legend stands beside the plot, which keeps
        // the whole height.
        const side = height === undefined && host.clientWidth >= 560 && host.clientHeight < 260;
        plot.root.classList.toggle('chart__uplot--side', side);
        const avail = host.clientHeight - (side ? 0 : (legend?.offsetHeight ?? 0));
        plot.setSize({
          width: host.clientWidth - (side ? (legend?.offsetWidth ?? 0) : 0),
          height: height ?? Math.max(120, avail),
        });
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(host);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
    // Recreate only when the chart's shape changes; data updates go through setData.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, xLabel, yLabel, xUnit, yUnit, yMin, yMax, height, theme, locale, xIntegers]);

  useTrailingRedraw(
    () => {
      const plot = plotRef.current;
      if (!plot) return;
      const before = drawn.current;
      drawn.current = shown;
      if (!sameCurves(before, shown)) plot.setData(dataOf(shown));
      // Only the marker moved: uPlot clears and paints the whole picture again, but from the paths,
      // scales and axes it has already worked out.
      else if (before.marker !== marker || before.markerY !== markerY) plot.redraw(false);
      restLegend(plot, marker);
    },
    shown,
    graphHz,
    shape,
  );

  return (
    <div className="chart">
      <div ref={hostRef} className="chart__plot" />
      {/* CSV export is an Advanced-mode tool (Basic: no data tab/CSV). */}
      {advanced && x.length > 0 && (
        <button
          type="button"
          className="chart__csv"
          aria-label={t('project.exportCsv')}
          data-tip={t('project.exportCsv')}
          data-tip-side="left"
          onClick={() => {
            const header = [
              axisLabel(xLabel, xUnit),
              ...series.map((s) => axisLabel(s.label, yUnit)),
            ];
            const rows = x.map((xv, i) => [xv, ...series.map((s) => s.y[i] ?? null)]);
            void exportCsv(csvName ?? yLabel, toCsv(header, rows));
          }}
        >
          <Download size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
