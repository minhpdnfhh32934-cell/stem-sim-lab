import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setThermal } from './store';
import { ThermalBottom, ThermalStage } from './views';

afterEach(() => {
  act(() => {
    setThermal({ tab: 'heat', A: 300, Q: -100 });
  });
});

describe('the parts of the lesson "Nội năng, nhiệt độ và nhiệt lượng"', () => {
  it('the table of the heating shows only with the heating', () => {
    render(<ThermalBottom />);
    expect(screen.getByRole('table', { name: 'Các giai đoạn' })).toBeVisible();
    for (const tab of ['scale', 'firstLaw']) {
      act(() => {
        setThermal({ tab });
      });
      expect(screen.queryByRole('table', { name: 'Các giai đoạn' })).toBeNull();
      expect(screen.getByRole('table', { name: /Bảng 4\.1/ })).toBeVisible();
    }
  });

  it('first law: the arrows go into the body for a positive sign, out of it for a negative one', () => {
    setThermal({ tab: 'firstLaw', A: 300, Q: -100 });
    const { container } = render(<ThermalStage />);
    const ways = () =>
      [...container.querySelectorAll('.thermal-law__way')].map((w) =>
        w.classList.contains('lucide-arrow-right')
          ? '→'
          : w.classList.contains('lucide-arrow-left')
            ? '←'
            : '',
      );
    // A on the left, the body, Q on the right.
    expect(ways()).toEqual(['→', '→']);
    act(() => {
      setThermal({ A: -300, Q: 100 });
    });
    expect(ways()).toEqual(['←', '←']);
    act(() => {
      setThermal({ A: 0, Q: 100 });
    });
    expect(ways()).toEqual(['', '←']);
  });
});
