import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { LvChips } from './chips';
import { LV_DRIFT_WARN } from './ecology';
import { useLv3D } from './lv3d/store';

const drift = () => screen.queryByText(/Sai lệch của đại lượng bảo toàn V/);
const show = (uiMode: 'basic' | 'advanced') => {
  useSettingsStore.setState({ uiMode, locale: 'vi' });
  render(<LvChips />);
};

afterEach(() => {
  cleanup();
  useLv3D.setState(useLv3D.getInitialState());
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
  const { run } = useLv3D.getState();
  useLv3D.setState({
    active: true,
    run: { ...run, drift: 2 * LV_DRIFT_WARN } as NonNullable<typeof run>,
  });
  show('basic');
  expect(drift()).toHaveTextContent('đường đi kém tin cậy');
});
