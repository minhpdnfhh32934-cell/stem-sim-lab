import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AXES, place } from './model';
import { setNs } from './store';
import { NsPanel, NsStage } from './views';

afterEach(() => {
  act(() => {
    setNs({ element: 'N', extraN: [], extraS: [] });
  });
});

describe('nitrogen and sulfur: placing a formula', () => {
  it.each(['N', 'S'] as const)('the examples in the %s box can be placed', (el) => {
    setNs({ element: el });
    render(<NsPanel />);
    const examples = screen
      .getByRole<HTMLInputElement>('textbox')
      .placeholder.split(/[,…]/)
      .map((f) => f.trim())
      .filter(Boolean);
    expect(examples.length).toBeGreaterThan(1);
    for (const f of examples) {
      expect(place(el, f).ok, f).toBe(true);
      expect(AXES[el].species, f).not.toContain(f);
    }
  });

  it('names both unknown elements, and says how SO42- was read', () => {
    setNs({ element: 'S', extraS: ['FeS', 'SO42-', 'NaCl'] });
    render(<NsStage />);
    const reason = (f: string) => screen.getByText(f).closest('li');
    expect(reason('FeS')).toHaveTextContent('còn hai nguyên tố chưa biết (Fe, S)');
    expect(reason('SO₄₂⁻')).toHaveTextContent('Nếu là ion SO₄²⁻, hãy viết SO4^2-');
    expect(reason('NaCl')).toHaveTextContent('không có nguyên tố S trong công thức');
  });

  it('Ag(NH3)2+ is refused for its two unknown elements, and "SO3 2-" is placed as the ion', () => {
    setNs({ element: 'N', extraN: ['Ag(NH3)2+'] });
    const { unmount } = render(<NsStage />);
    expect(screen.getByText('Ag(NH₃)₂⁺').closest('li')).toHaveTextContent(
      'còn hai nguyên tố chưa biết (Ag, N)',
    );
    unmount();
    expect(place('S', 'SO3 2-')).toMatchObject({ ok: true, value: 4 });
  });

  it.each([
    ['N', 'NO 3-', 5],
    ['N', 'NH 4+', -3],
    ['S', 'HSO 4-', 6],
    ['S', 'HSO 3-', 4],
  ] as const)('%s in "%s" (a space before the index) is %i', (el, typed, value) => {
    expect(place(el, typed)).toMatchObject({ ok: true, value });
  });
});
