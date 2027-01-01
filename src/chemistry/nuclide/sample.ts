/**
 * Atoms of an element drawn at random by the table's percentages (#495): the mean mass number of a
 * few is off, that of many comes to Ā. A seeded draw by the computer, no measurement.
 */
import { gone } from '@/biology/view3d/primitives/story';
import { rng } from '@/biology/genetics/stats';
import type { Isotope } from '../data/isotopes';

/** Atoms the picture draws one by one, and the size of the whole sample. */
export const DRAWN = 100;
export const SAMPLE = 10_000;

/** The isotope (its place in the list) of each atom of the sample; the same for the same `seed`. */
export function sampleOf(isotopes: readonly Isotope[], seed: number): Uint8Array {
  const total = isotopes.reduce((s, i) => s + i.abundance_pct, 0);
  const next = rng(seed);
  return Uint8Array.from({ length: SAMPLE }, () => {
    let left = next() * total;
    const k = isotopes.findIndex((i) => (left -= i.abundance_pct) < 0);
    return k < 0 ? isotopes.length - 1 : k;
  });
}

/** How many atoms have been drawn at a place in the story. */
export const drawnAt = (course: number | null): number =>
  Math.floor(DRAWN * gone(course, 0) + (SAMPLE - DRAWN) * gone(course, 1) ** 2 + 1e-9);

/** Atoms of each isotope among the first `n`, and their mean mass number (null: none yet). */
export function tally(isotopes: readonly Isotope[], sample: Uint8Array, n: number) {
  const counts = isotopes.map(() => 0);
  for (let i = 0; i < n; i++) counts[sample[i] ?? 0] = (counts[sample[i] ?? 0] ?? 0) + 1;
  const sum = isotopes.reduce((s, iso, k) => s + iso.a * (counts[k] ?? 0), 0);
  return { counts, mean: n > 0 ? sum / n : null };
}
