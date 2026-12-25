/**
 * An atom's name on a 3D molecule: the element with its charge raised beside it, then its number
 * small and muted. In one plain string a carbocation numbered 2 read "C2+" and a bromide ion
 * "Br2−", which are other particles.
 */
export function writeAtomLabel(
  host: HTMLElement,
  { el, charge = '', number, after = '' }: AtomName,
): void {
  const key = [el, charge, number ?? '', after].join('|');
  // Asked for on every frame of a mechanism: written only when it changes.
  if (host.dataset.name === key) return;
  host.dataset.name = key;
  const parts: (string | HTMLElement)[] = [el];
  if (charge) {
    const sup = document.createElement('sup');
    sup.textContent = charge;
    parts.push(sup);
  }
  if (number !== undefined) {
    const small = document.createElement('small');
    small.className = 'mol-viewer__number';
    small.textContent = String(number);
    parts.push(small);
  }
  host.replaceChildren(...parts, after);
}

interface AtomName {
  el: string;
  /** "+", "2−", "•". */
  charge?: string;
  /** The atom's number in the text and the tables. */
  number?: number;
  /** A partial charge, " δ+". */
  after?: string;
}
