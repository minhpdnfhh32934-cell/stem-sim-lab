import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ELEMENTS } from '../data/elements';
import { PeriodicStage } from './PeriodicStage';
import { usePeriodicStore } from './store';

const initial = usePeriodicStore.getState();
afterEach(() => {
  usePeriodicStore.setState(initial, true);
});

describe('periodic table search', () => {
  it('a symbol, a number or a name opens its own element (Ca is not Carbon)', () => {
    render(<PeriodicStage />);
    const box = screen.getByRole('searchbox');
    const found = (q: string) => {
      fireEvent.change(box, { target: { value: q } });
      return usePeriodicStore.getState().selected;
    };
    const wrong = ELEMENTS.filter((el) => found(el.symbol) !== el.z).map((el) => el.symbol);
    expect(wrong).toEqual([]);
    expect(found('20')).toBe(20);
    expect(found('sắt')).toBe(26);
    expect(found('sodium')).toBe(11);
  });
});
