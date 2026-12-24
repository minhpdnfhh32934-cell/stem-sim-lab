import { expect, it } from 'vitest';
import { writeAtomLabel } from './atomLabel';

it('a charge and an atom’s number are apart: C⁺ number 2 is never "C2+"', () => {
  const host = document.createElement('span');
  writeAtomLabel(host, { el: 'C', charge: '+', number: 2 });
  expect(host.querySelector('sup')?.textContent).toBe('+');
  expect(host.querySelector('.mol-viewer__number')?.textContent).toBe('2');
  expect(host.innerHTML.startsWith('C<sup>+</sup>')).toBe(true);
  // The next frame of the mechanism: bromide, then an atom without a charge.
  writeAtomLabel(host, { el: 'Br', charge: '−', number: 2 });
  expect(host.innerHTML.startsWith('Br<sup>−</sup>')).toBe(true);
  writeAtomLabel(host, { el: 'C', number: 1, after: ' δ+' });
  expect(host.querySelector('sup')).toBeNull();
  expect(host.textContent).toBe('C1 δ+');
});
