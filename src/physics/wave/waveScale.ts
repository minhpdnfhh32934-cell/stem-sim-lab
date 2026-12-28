/** Round scales of the wave benches (pure): the factor of an enlargement, the marks of a rule. */
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import type { LocalizedText } from '@/core/data/dataset';

/** The largest 1, 2, 5 × 10ⁿ not above `raw`, below 1 too: a round factor to enlarge or shrink by. */
export function roundFactor(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  // A hair above, so that a factor that is round already stays itself.
  const x = raw * (1 + 1e-9);
  const p = Math.floor(Math.log10(x));
  const m = x / 10 ** p;
  const lead = m >= 5 ? 5 : m >= 2 ? 2 : 1;
  return p < 0 ? lead / 10 ** -p : lead * 10 ** p;
}

export interface RuleMarks {
  unit: 'mm' | 'cm' | 'm';
  /** Metres between two numbers, and the metres of one unit. */
  step: number;
  per: number;
  /** The numbers printed, in `unit`. */
  values: number[];
}

/**
 * What a rule of `metres` prints: 5 to 12 round numbers, in the unit that keeps them short; nothing
 * for a length that is none (0 or negative, from a typed problem or a file).
 */
export function ruleMarks(metres: number): RuleMarks {
  if (!(metres > 0) || !Number.isFinite(metres)) return { unit: 'm', step: 0, per: 1, values: [] };
  const raw = metres / 12;
  const p = 10 ** Math.floor(Math.log10(raw));
  const lead = [1, 2, 5, 10].find((k) => k * p >= raw * (1 - 1e-9)) ?? 10;
  const step = lead * p;
  const unit = step >= 0.1 * (1 - 1e-9) ? 'm' : step >= 0.001 * (1 - 1e-9) ? 'cm' : 'mm';
  const per = unit === 'm' ? 1 : unit === 'cm' ? 0.01 : 0.001;
  const count = Math.floor((metres / step) * (1 + 1e-9));
  const values = Array.from({ length: count + 1 }, (_, i) =>
    Number(((i * step) / per).toPrecision(6)),
  );
  return { unit, step, per, values };
}

/** "Độ dời phóng to ×5", "… thu nhỏ còn 1/2" for a round factor; null when nothing is changed. */
export function stretchText(locale: Locale, S: number, what: LocalizedText): string | null {
  if (S === 1) return null;
  const vi = locale === 'vi';
  return S > 1
    ? `${what[locale]} ${vi ? 'phóng to' : 'enlarged'} ×${formatNumber(locale, S)}`
    : `${what[locale]} ${vi ? 'thu nhỏ còn' : 'shrunk to'} 1/${formatNumber(locale, Math.round(1 / S))}`;
}
