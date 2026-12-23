import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { inductionClock } from './clock';
import { setInduction } from './store';
import { InductionPanel, InductionStage } from './views';

afterEach(() => {
  act(() => {
    inductionClock.speed.set(1);
    setInduction({ tab: 'flux', B1: 0.1, B2: 0.1, alpha1: 0, alpha2: 90 });
  });
});

describe('what the lesson says while the coil moves (#495)', () => {
  it('a coil that ends with the flux it had: the mean e.m.f. is 0, the flux did change', () => {
    for (const [alpha1, alpha2] of [
      [90, 270],
      [0, 360],
      [60, 300],
    ]) {
      setInduction({ tab: 'flux', alpha1, alpha2 });
      const { unmount } = render(<InductionPanel />);
      expect(screen.getByText(/bằng lúc đầu nên suất điện động trung bình/)).toBeVisible();
      expect(screen.queryByText(/Từ thông không đổi/)).toBeNull();
      unmount();
    }
    setInduction({ alpha1: 30, alpha2: 30 });
    render(<InductionPanel />);
    expect(screen.getByText(/Từ thông không đổi/)).toBeVisible();
  });

  it('the generator says how long one period takes at the speed chosen on the time bar', () => {
    setInduction({ tab: 'generator', f: 50 });
    render(<InductionStage />);
    expect(screen.getByText('Chu kì 20 ms chiếu trong 4 s')).toBeVisible();
    act(() => {
      inductionClock.speed.set(2);
    });
    expect(screen.getByText('Chu kì 20 ms chiếu trong 2 s')).toBeVisible();
    act(() => {
      inductionClock.speed.set(0.5);
    });
    expect(screen.getByText('Chu kì 20 ms chiếu trong 8 s')).toBeVisible();
  });
});
