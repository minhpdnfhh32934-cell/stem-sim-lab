/**
 * The temperature that eight lessons turn by themselves (#495): where a substance stands at t° by
 * the points its own table records, the range of the run, its clock and its line on a canvas chart.
 */
import { formatNumber, type Locale } from '@/app/i18n';
import type { LocalizedText } from '@/core/data/dataset';
import { storeClock, type Track } from '@/modules/clock';
import { niceStep } from '@/physics/common/chart2d';
import { haloText, L } from './common';

/** A substance's recorded points, °C; one that its table does not give is null or left out. */
export interface Points {
  mp_C?: number | null;
  bp_C?: number | null;
}

export type State = 'solid' | 'liquid' | 'gas' | 'notBoiled' | 'boiled' | 'unknown';

export const STATE_NAME: Record<State, LocalizedText> = {
  solid: L('rắn', 'solid'),
  liquid: L('lỏng', 'liquid'),
  gas: L('khí', 'gas'),
  notBoiled: L('chưa sôi', 'not boiled'),
  boiled: L('đã sôi', 'boiled'),
  unknown: L('không rõ', 'unknown'),
};

/** The state at t °C, from the recorded points only: what they do not tell is never guessed. */
export function stateAt(t: number, { mp_C: mp = null, bp_C: bp = null }: Points): State {
  if (bp === null) return 'unknown';
  if (mp === null) return t < bp ? 'notBoiled' : 'boiled';
  if (t < Math.min(mp, bp)) return 'solid';
  if (t >= Math.max(mp, bp)) return 'gas';
  // Ethyne sublimes: the book prints its boiling point below its melting point.
  return mp < bp ? 'liquid' : 'unknown';
}

/** Ordinary temperature, °C. */
const ROOM = 25;

/**
 * From below the lowest recorded temperature on screen to above the highest, in whole fifties like
 * the charts' axes. The run that opens a lesson ends at `rest`: at ordinary temperature where it lies
 * among the points, else halfway, with some substances changed and some not.
 */
export function sweepRange(marks: readonly number[]) {
  const lo = Math.min(...marks);
  const hi = Math.max(...marks);
  const from = (Math.ceil(lo / 50) - 1) * 50;
  const to = (Math.floor(hi / 50) + 1) * 50;
  return { from, to, rest: lo < ROOM && ROOM < hi ? ROOM : (from + to) / 2 };
}

/** A set or saved temperature, checked: one that is not on this part's range is the part's `rest`. */
export function checkedTemperature(marks: readonly number[], v: unknown, old: number): number {
  const t = typeof v === 'number' && Number.isFinite(v) ? v : old;
  if (marks.length === 0) return t;
  const { from, to, rest } = sweepRange(marks);
  return t >= from && t <= to ? t : rest;
}

export type TemperatureUnit = 'C' | 'K';

/** "25 °C", or "298 K". */
export const temperatureText = (locale: Locale, t: number, unit: TemperatureUnit = 'C') =>
  unit === 'K'
    ? `${formatNumber(locale, t + 273.15, { maximumFractionDigits: 0 })} K`
    : `${formatNumber(locale, t)} °C`;

/** The run of the temperature over `marks`, now at `at` °C; no marks: nothing to heat here. */
export function temperatureTrack(
  marks: readonly number[],
  at: number,
  unit: TemperatureUnit = 'C',
): Track | null {
  if (marks.length === 0) return null;
  const { from, to } = sweepRange(marks);
  const text = (locale: Locale) =>
    `${unit === 'K' ? 'T' : 't°'} = ${temperatureText(locale, at, unit)}`;
  return {
    kind: 'sweep',
    at,
    from,
    to,
    step: niceStep((to - from) / 40),
    fine: 1,
    seconds: 10,
    text: L(text('vi'), text('en')),
  };
}

/** The clock of a lesson that keeps its temperature (°C) in `key`. */
export function temperatureClock<K extends string, S extends Record<K, number>>(
  store: { getState(): S; subscribe(listener: () => void): () => void },
  key: K,
  marks: (s: S) => readonly number[],
  write: (patch: Partial<S>) => void,
  unit: (s: S) => TemperatureUnit = () => 'C',
) {
  return storeClock<S>(
    store,
    (s) => temperatureTrack(marks(s), s[key], unit(s)),
    (t) => ({ [key]: t }) as Partial<S>,
    write,
  );
}

/** An axis number `dy` px from the line at t° gives its room to the line's own value. */
export const clearOfLine = (dy: number) => Math.abs(dy) > 13;

/**
 * The line at t° across a canvas chart, its value written where the line starts: among the axis
 * numbers left of a level line, above an upright one. Drawn before the chart's words, never over them.
 */
export function drawTemperature(
  ctx: CanvasRenderingContext2D,
  css: (name: string) => string,
  text: string,
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
) {
  ctx.save();
  ctx.strokeStyle = css('--stage-accent');
  ctx.fillStyle = css('--stage-accent');
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.font = '600 12px system-ui, sans-serif';
  const across = y0 === y1;
  ctx.textAlign = across ? 'right' : 'center';
  haloText(ctx, css('--bg-stage'), text, across ? x0 - 6 : x0, across ? y0 + 4 : y0 - 6);
  ctx.restore();
}

/** For the Science Card of each of these lessons (DATA_REVIEW CLK3-H1). */
export const TEMPERATURE_NOTE = L(
  'Khi chạy, nhiệt độ t° tự tăng: đó là một thông số, không phải thời gian đun nóng. Thể của mỗi chất ở t° được suy ra bằng cách so t° với nhiệt độ nóng chảy và nhiệt độ sôi ghi trong bảng; chất mà bảng không ghi thì không suy ra.',
  'While it plays, the temperature t° rises by itself: it is a parameter, not a heating time. Each substance’s state at t° comes from comparing t° with the melting and boiling points in the table; where the table gives none, none is worked out.',
);
