import { getUnit, isKnownUnit, sameDimension } from '@/core/units';
import type { GraphDef, Params, PhysicsScene } from '@/physics/types';
import type { History } from './history';
import { sim } from './runtime';

/** Times, then one column per curve (null: no value then). */
export type GraphData = [number[], ...(number | null)[][]];

/** Every k-th of n samples and always the last one: it is where the run ended. */
export function* sampled(n: number, stride: number): Generator<number> {
  for (let i = 0; i < n; i += stride) yield i;
  if (n > 0 && (n - 1) % stride !== 0) yield n - 1;
}

/**
 * Builds uPlot data arrays [t, s1, s2, …] from the recorded history: recorded states only, at
 * most `maxPoints` of them (every k-th). 4000 keeps ≥ 15 points per period of a 0,3 s
 * oscillation over a minute at ×1 (UI-22); 1500 left 6, so peaks looked angular.
 */
export function graphData(
  graph: GraphDef,
  p: Params,
  maxPoints = 4000,
  h: Pick<History, 'times' | 'states' | 'length'> = sim.history,
): GraphData {
  const n = h.length;
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const seriesCols: (number | null)[][] = graph.series.map(() => []);
  const cols: GraphData = [[], ...seriesCols];
  for (const i of sampled(n, stride)) {
    const s = h.states[i];
    const t = h.times[i];
    if (!s || t === undefined) continue;
    cols[0].push(t);
    graph.series.forEach((ser, k) => {
      const value = ser.value(s, p);
      seriesCols[k]?.push(Number.isFinite(value) ? value : null);
    });
  }
  return cols;
}

/** Adds fixed reference curves to a time chart without interpolating recorded states. */
export function graphDataWithGuides(
  graph: GraphDef,
  p: Params,
  maxPoints = 4000,
  h: Pick<History, 'times' | 'states' | 'length'> = sim.history,
): GraphData {
  const data: GraphData = graphData(graph, p, maxPoints, h);
  if (graph.x) return data;
  for (const guide of graph.guides?.(p) ?? []) {
    const values = data[0];
    data.push(
      values.map((x) => {
        for (let i = 1; i < guide.points.length; i++) {
          const a = guide.points[i - 1];
          const b = guide.points[i];
          if (!a || !b || x < Math.min(a[0], b[0]) || x > Math.max(a[0], b[0])) continue;
          if (a[0] === b[0]) return a[1];
          const f = (x - a[0]) / (b[0] - a[0]);
          return a[1] + f * (b[1] - a[1]);
        }
        return null;
      }),
    );
  }
  return data;
}

/** A phase portrait: per series the recorded (x, y) points, and the point now. */
export interface PhaseData {
  series: [number, number][][];
  /** Each series' point at the scrubbed time (or the latest state); null without data. */
  current: [number, number][] | null;
}

/**
 * Points of a graph whose horizontal axis is a state quantity (`graph.x`): recorded states only,
 * every k-th of at most `maxPoints` and always the latest, in recording order.
 */
export function phaseData(
  graph: GraphDef,
  p: Params,
  at: number | null,
  maxPoints = 4000,
): PhaseData {
  const axis = graph.x;
  const h = sim.history;
  const n = h.length;
  const series = graph.series.map(() => [] as [number, number][]);
  if (!axis || n === 0) return { series, current: null };
  const stride = Math.max(1, Math.ceil(n / maxPoints));
  const add = (i: number) => {
    const s = h.states[i];
    if (s) graph.series.forEach((ser, k) => series[k]?.push([axis.value(s, p), ser.value(s, p)]));
  };
  for (const i of sampled(n, stride)) add(i);
  // The last recorded state at or before the scrubbed time (times only grow).
  let i = n - 1;
  if (at !== null) {
    let lo = 0;
    while (lo < i) {
      const mid = (lo + i + 1) >> 1;
      if ((h.times[mid] ?? 0) <= at) lo = mid;
      else i = mid - 1;
    }
  }
  const s = h.states[i];
  return {
    series,
    current: s
      ? graph.series.map((ser): [number, number] => [axis.value(s, p), ser.value(s, p)])
      : null,
  };
}

/**
 * One uPlot table for two runs that kept their own times (the current run `a` and the pinned run
 * `b`): x is the union of both, sorted; each run's series are `undefined` at the other run's times.
 * uPlot joins a line over `undefined` and breaks it at `null` (a value the run itself does not have),
 * but only up to the points beside that `null`: between a gap and its neighbours it is `null` too.
 */
export function alignRuns(
  a: GraphData,
  b: GraphData,
): [number[], ...(number | null | undefined)[][]] {
  const ax = a[0];
  const bx = b[0];
  const as = a.slice(1);
  const bs = b.slice(1);
  const x: number[] = [];
  const outA: (number | null | undefined)[][] = as.map(() => []);
  const outB: (number | null | undefined)[][] = bs.map(() => []);
  const between = (col: (number | null)[], next: number) =>
    col[next - 1] === null || col[next] === null ? null : undefined;
  let i = 0;
  let j = 0;
  while (i < ax.length || j < bx.length) {
    const ta = ax[i];
    const tb = bx[j];
    const takeA = ta !== undefined && (tb === undefined || ta <= tb);
    const takeB = tb !== undefined && (ta === undefined || tb <= ta);
    x.push((takeA ? ta : tb) ?? 0);
    as.forEach((col, k) => outA[k]?.push(takeA ? (col[i] ?? null) : between(col, i)));
    bs.forEach((col, k) => outB[k]?.push(takeB ? (col[j] ?? null) : between(col, j)));
    if (takeA) i++;
    if (takeB) j++;
  }
  return [x, ...outA, ...outB];
}

export interface Column {
  id: string;
  header: string;
  value: (s: Float64Array, p: Params) => number;
}

/** The series the parameters show (body B's curves leave the chart, table and CSV when "1 vật"). */
export const visibleSeries = (g: GraphDef, p: Params) =>
  g.series.filter((s) => s.when?.(p) ?? true);

/**
 * Flattens the graph series into table columns (deduplicated by id): those the parameters `p` show
 * (the Số liệu table and CSV pass them), every series when `p` is left out.
 */
export function columnsFor(
  scene: PhysicsScene,
  label: (t: { vi: string; en: string }) => string,
  p?: Params,
) {
  const cols: Column[] = [];
  const seen = new Set<string>();
  for (const g of scene.graphs) {
    for (const s of p ? visibleSeries(g, p) : g.series) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const unit = /\(([^)]+)\)/.exec(label(g.yLabel))?.[1] ?? '';
      const name = label(s.label);
      // The last bracket of a series label is its own unit only when it reads as one ("F_ms (N)");
      // "x (A)" or "α (chính xác)" still need the axis unit. A list of units from the axis
      // ("N; m/s²") belongs to no single column.
      const own = /\(([^()]*)\)\s*$/.exec(name)?.[1];
      // "(A)" is also the ampere: a bracket counts only with the axis unit's dimension.
      const axisDim = isKnownUnit(unit) ? getUnit(unit).dim : null;
      const hasUnit =
        own !== undefined &&
        (own === unit ||
          (isKnownUnit(own) && (axisDim === null || sameDimension(getUnit(own).dim, axisDim))));
      const header = hasUnit || !unit || unit.includes(';') ? name : `${name} (${unit})`;
      cols.push({ id: s.id, header, value: s.value });
    }
  }
  return cols;
}

/** CSV (RFC 4180, dot decimal, UTF-8 BOM so Excel opens Vietnamese headers correctly). */
export { toCsv } from '@/ui/charts/csv';
