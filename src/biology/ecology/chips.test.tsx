import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { LvChips } from './chips';
import * as data from './data';
import { LV_DRIFT_WARN } from './ecology';

const drift = () => screen.queryByText(/Sai lệch của đại lượng bảo toàn V/);
const show = (uiMode: 'basic' | 'advanced') => {
  useSettingsStore.setState({ uiMode, locale: 'vi' });
  render(<LvChips />);
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSettingsStore.setState(useSettingsStore.getInitialState());
});

it('Basic keeps the accuracy check out of the picture; Advanced shows it', () => {
  show('basic');
  expect(drift()).toBeNull();
  cleanup();
  show('advanced');
  expect(drift()).toBeInTheDocument();
});

it('Basic is told when the result is no longer reliable', () => {
  const useLvRun = data.useLvRun;
  vi.spyOn(data, 'useLvRun').mockImplementation(() => ({
    ...useLvRun(),
    drift: 2 * LV_DRIFT_WARN,
  }));
  show('basic');
  expect(drift()).toHaveTextContent('đường đi kém tin cậy');
});
