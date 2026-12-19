import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { ChallengePanel } from './ChallengePanel';

it.each([
  ['gravityTiming', { s: 0.9 }, 'nhỏ nhất'],
  ['obliqueProjectile', { angle: Math.PI / 4 }, 'lớn nhất'],
])('%s: the success message names the kind of optimum reached', async (id, best, kind) => {
  useSettingsStore.setState({ locale: 'vi' });
  await act(() => sim.open(id));
  render(<ChallengePanel />);
  await userEvent.click(screen.getAllByRole('button', { name: 'Bắt đầu thử thách' })[0]!);
  act(() => {
    for (const [key, value] of Object.entries(best)) sim.setParams({ [key]: value });
  });
  expect(document.querySelector('.learn-success')).toHaveTextContent(`giá trị ${kind} có thể là`);
});
