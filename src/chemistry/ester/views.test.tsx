import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { loadQuestion7, setEster, useEsterStore } from './store';
import { EsterPanel } from './views';

const initial = useEsterStore.getState();
afterEach(() => {
  act(() => {
    useEsterStore.setState(initial, true);
  });
});

describe('esterification yield', () => {
  const masses = { tab: 'reactions', acyl: 'acetic', alkyl: 'ethyl', acidG: 6, alcoholG: 4.6 };

  it('more ester than the theoretical mass is pointed out', () => {
    setEster({ ...masses, esterG: 14.16 });
    render(<EsterPanel />);
    expect(screen.getByText(/Lớn hơn 100 %/)).toBeInTheDocument();
  });

  it('no remark for the theoretical mass as rounded (8,8 g), nor for the book’s question', () => {
    setEster({ ...masses, esterG: 8.8 });
    render(<EsterPanel />);
    expect(screen.queryByText(/Lớn hơn 100 %/)).toBeNull();
    act(() => {
      loadQuestion7();
    });
    expect(screen.queryByText(/Lớn hơn 100 %/)).toBeNull();
  });
});
