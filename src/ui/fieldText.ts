import { formatNumber } from '@/app/i18n';

/** `least` decimals, or as many as keep what the page says of the number true of what is written. */
export function decimalsFor(value: number, least: number, says: (v: number) => unknown): number {
  let d = least;
  while (d < 15 && says(Number(value.toFixed(d))) !== says(value)) d++;
  return d;
}

/**
 * What the field shows when not being edited: at most 6 significant digits, decimal comma in
 * Vietnamese. A number that does not end there was computed (T = π s): 4 digits, as on the stage.
 * `says`: what the page says of the number (acid or base, below or in the best range); it gets as
 * many digits as keep that true of what is written.
 */
export function fieldText(
  locale: 'vi' | 'en',
  value: number,
  says?: (value: number) => unknown,
): string {
  const short = Number(value.toPrecision(6));
  const computed = Math.abs(value) < 1000 && Math.abs(short - value) > 1e-9 * Math.abs(value);
  let shown = computed ? Number(value.toPrecision(4)) : short;
  let digits = 6;
  while (says && digits < 17 && says(shown) !== says(value))
    shown = Number(value.toPrecision(++digits));
  return formatNumber(locale, shown, { maximumSignificantDigits: digits, useGrouping: false });
}

/**
 * A typed number → value, or NaN. One "." or "," is the decimal mark, in either language
 * ("0,25" = "0.25"); a parameter never needs thousands, so two separators ("1.000.5") are refused,
 * as are hex ("0x10"), "Infinity" and values beyond the number range ("1e400").
 */
export function parseField(text: string): number {
  const t = text.trim().replace('−', '-');
  if ((t.match(/[.,]/g) ?? []).length > 1) return Number.NaN;
  const n = t.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(n)) return Number.NaN;
  const v = Number(n);
  return Number.isFinite(v) ? v : Number.NaN;
}

/**
 * A typed count of whole things (individuals, bases, generations): "1.200" in Vietnamese and
 * "1,200" in English are 1200, as the app itself writes them, and so is "1 200" in both, as books
 * write it (any space character: copied text often holds a no-break or narrow one). Anything else is
 * read as `parseField` reads it, so "7,2" is still 7.2 (the field then rounds it) and "0.125" is
 * never 125.
 */
export function parseCount(locale: 'vi' | 'en', text: string): number {
  const grouped = locale === 'vi' ? /^[1-9]\d{0,2}(\.\d{3})+$/ : /^[1-9]\d{0,2}(,\d{3})+$/;
  const t = text.trim();
  return grouped.test(t) || /^[1-9]\d{0,2}(\p{Zs}\d{3})+$/u.test(t)
    ? Number(t.replace(/\D/g, ''))
    : parseField(t);
}
