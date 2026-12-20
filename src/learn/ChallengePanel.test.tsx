import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useProgressStore } from './progressStore';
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

it('a wrong POE prediction followed by Observe does not complete the shot-put challenge', async () => {
  useSettingsStore.setState({ locale: 'vi' });
  useProgressStore.getState().reset();
  await act(() => sim.open('shotPut'));
  render(<ChallengePanel />);

  await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu thử thách' }));
  await userEvent.click(screen.getAllByRole('radio')[2]!); // Predict greater than 45° (wrong).
  await userEvent.click(screen.getByRole('button', { name: 'Chạy để kiểm tra' }));

  expect(document.querySelector('.learn-success')).toBeNull();
  expect(screen.queryByText('Đã hoàn thành')).toBeNull();
  expect(useProgressStore.getState().challenges['shotPut.maxRange']).toBeUndefined();
});
