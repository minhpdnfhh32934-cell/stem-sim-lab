/**
 * Colours of the 3D unit cell. Metal atoms are coloured by the share of each inside the drawn
 * cell (the terms of the count "8 × 1/8 + 1 = 2"), so the picture shows where each term comes
 * from; Na⁺ and Cl⁻ keep their element colours. Pure: tokens and Jmol colours only.
 */
import { elementBySymbol } from '../data/elements';
import { countTerms, type Site, type SiteKind, type UnitCell } from './lattice';

/** Theme token of a metal site's share: whole 1, half 1/2, quarter 1/4, a corner (1/8, 1/6). */
export function shareToken(share: number): string {
  if (share > 0.99) return '--chart-2';
  if (share > 0.49) return '--chart-1';
  if (share > 0.24) return '--chart-5';
  return '--chart-3';
}

/** CSS colour of a site: a token for metal atoms, the Jmol colour for an ion. */
export function siteColor(site: Site, token: (name: string) => string): string {
  return site.kind === 'M'
    ? token(shareToken(site.share))
    : (elementBySymbol(site.kind)?.jmol_color ?? token('--text-muted'));
}

export interface LegendItem {
  kind: SiteKind;
  /** Set for metal atoms (one item per share); null for an ion (one item per element). */
  share: number | null;
  /** A CSS colour (`var(--chart-n)` or an element colour). */
  color: string;
}

/** The legend of the cell: one entry per metal share (largest last), or per ion. */
export function legend(cell: UnitCell): LegendItem[] {
  const terms = countTerms(cell);
  if (terms.every((t) => t.kind === 'M'))
    return terms.map((t) => ({
      kind: t.kind,
      share: t.share,
      color: `var(${shareToken(t.share)})`,
    }));
  return [...new Set(terms.map((t) => t.kind))].map((kind) => ({
    kind,
    share: null,
    color: elementBySymbol(kind)?.jmol_color ?? 'currentColor',
  }));
}
