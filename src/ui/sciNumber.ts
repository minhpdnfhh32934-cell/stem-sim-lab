import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';

const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

/** "10⁻¹²". */
export const powerOfTen = (e: number) => `10${String(e).replace(/[-\d]/g, (c) => SUP[c] ?? c)}`;

/**
 * A number as the textbook writes large and small ones: "5·10¹⁴", "3,8·10⁻⁷", "1·10⁵" (Vietnamese
 * decimal comma), "10⁻¹²" for a power of ten; plain between 0,01 and 10 000.
 */
export function sci(locale: Locale, v: number, sig = 3): string {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(v)) + 1e-12);
  // Said to `formatNumber` as well: its own three decimals would cut 0,0126 to 0,013.
  const digits = { maximumSignificantDigits: sig };
  if (exp >= -2 && exp <= 4) return formatNumber(locale, Number(v.toPrecision(sig)), digits);
  // From the digits themselves: 10 ** -324 is 0.
  const [mant = NaN, e = 0] = v
    .toExponential(sig - 1)
    .split('e')
    .map(Number);
  const power = powerOfTen(e);
  const m = formatNumber(locale, mant, digits);
  return Math.abs(mant) === 1 ? m.replace('1', power) : `${m}·${power}`;
}
