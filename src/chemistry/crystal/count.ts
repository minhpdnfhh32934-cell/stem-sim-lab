import {
  countInCell,
  countTerms,
  sitesByTerm,
  unitCell,
  type CrystalId,
  type SiteKind,
} from './lattice';

/** A share or a sum of shares as a fraction (1/8, 5/2…); a whole number as "1", "2". */
export function shareText(share: number): string {
  if (Math.abs(share - Math.round(share)) < 1e-9) return String(Math.round(share));
  for (let d = 2; d <= 12; d++) {
    const n = share * d;
    if (Math.abs(n - Math.round(n)) < 1e-9) return `${String(Math.round(n))}/${String(d)}`;
  }
  return String(share);
}

/** "8 × 1/8 + 1 = 2" for one kind of particle; of the first `shown` sites only while they appear. */
export function countLine(id: CrystalId, kind: SiteKind, shown = Infinity): string {
  const whole = unitCell(id);
  const cell = { ...whole, sites: sitesByTerm(whole).slice(0, shown) };
  const terms = countTerms(cell)
    .filter((t) => t.kind === kind)
    .map((t) => (t.share === 1 ? String(t.sites) : `${String(t.sites)} × ${shareText(t.share)}`));
  const total = shareText(countInCell(cell)[kind] ?? 0);
  return terms.length ? `${terms.join(' + ')} = ${total}` : '0';
}
