import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';

/** Uses one decimal below 10 and whole numbers from 10 upward for illustration scale labels. */
export function formatEnlargementFactor(locale: Locale, factor: number): string {
  const rounded = factor < 10 ? Math.round(factor * 10) / 10 : Math.round(factor);
  return formatNumber(locale, rounded, { maximumFractionDigits: rounded < 10 ? 1 : 0 });
}
