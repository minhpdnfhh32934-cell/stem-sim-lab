import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { fourierClock } from './clock';
import { setFourier, useFourierStore } from './store';
import { FourierPanel } from './views';

const N = () => useFourierStore.getState().N;

it.each([6, 7])(
  'another wave picked while order %i passes in the opening run keeps the learner’s N',
  (passing) => {
    setFourier({ wave: 'sawtooth', N: 20 });
    render(<FourierPanel />);
    act(() => {
      fourierClock.open();
      while (N() < passing) fourierClock.advance(1 / 60);
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Sóng vuông' }));
    act(() => {
      for (let i = 0; i < 60 * 30; i++) fourierClock.advance(1 / 60);
    });
    // The square wave has no order 20: 19 is the same sum.
    expect(N()).toBe(19);
  },
);
