/**
 * How the biomolecule pictures (3D and 2D) size and colour atoms.
 * No three.js here: the 2D picture uses it too.
 */
import { elementBySymbol } from '@/chemistry/data/elements';

/** Ball radius (Å): the covalent radius (Cordero) scaled as in the chemistry viewer. */
export function atomRadius(el: string): number {
  const r = elementBySymbol(el)?.covalent_radius_pm ?? 75;
  return Math.max(0.18, (r / 100) * 0.42);
}

/** The element's Jmol colour (data/elements.json), or null when the data has none. */
export function atomColor(el: string): string | null {
  return elementBySymbol(el)?.jmol_color ?? null;
}
