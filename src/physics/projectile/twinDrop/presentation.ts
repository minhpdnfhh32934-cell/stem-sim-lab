import type { Locale } from '@/app/i18n/types';
import { fmtQty } from '@/physics/common/tex';

export function twinDropHeightChips(locale: Locale, h1: number, h2: number): [string, string] {
  return [`h₁ = ${fmtQty(locale, h1, 'm')}`, `h₂ = ${fmtQty(locale, h2, 'm')}`];
}

export function twinDrop3DLabel(title: string, chips: readonly string[]): string {
  return `${title} (3D): ${chips.join(', ')}`;
}
