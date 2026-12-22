import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { initUndo, redo, undo } from '@/app/project/undo';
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

it('a challenge and a prediction start with the g of Settings, not one left on the slider', async () => {
  useSettingsStore.setState({ locale: 'vi', defaultGravity: 9.8 });
  await act(() => sim.open('kiteBalance'));
  render(<ChallengePanel />);
  // With g = 1.62 m/s² no string tension of the slider doubles the lift.
  act(() => {
    sim.setParams({ g: 1.62 });
  });
  await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu thử thách' }));
  expect(useSimStore.getState().params.g).toBe(9.8);
  act(() => {
    sim.setParams({ g: 1.62 });
  });
  await userEvent.click(screen.getAllByRole('radio')[0]!);
  await userEvent.click(screen.getByRole('button', { name: 'Chạy để kiểm tra' }));
  expect(useSimStore.getState().params.g).toBe(9.8);
});

it('a wrong POE prediction followed by Observe, Undo and Redo does not complete the challenge', async () => {
  useSettingsStore.setState({ locale: 'vi' });
  useProgressStore.getState().reset();
  await act(() => sim.open('shotPut'));
  const stopUndo = initUndo();
  try {
    render(<ChallengePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu thử thách' }));
    expect(useProgressStore.getState().challenges['shotPut.maxRange']).toBeUndefined();
    await userEvent.click(screen.getAllByRole('radio')[2]!);
    expect(useProgressStore.getState().challenges['shotPut.maxRange']).toBeUndefined();
    await userEvent.click(screen.getByRole('button', { name: 'Chạy để kiểm tra' }));
    expect(useProgressStore.getState().challenges['shotPut.maxRange']).toBeUndefined();
    expect(useSimStore.getState().lastChangeOrigin).toBe('observe');

    act(() => {
      expect(undo()).toBe(true);
    });
    act(() => {
      expect(redo()).toBe(true);
    });

    expect(useSimStore.getState().lastChangeOrigin).toBe('observe');
    expect(document.querySelector('.learn-success')).toBeNull();
    expect(screen.queryByText('Đã hoàn thành')).toBeNull();
    expect(useProgressStore.getState().challenges['shotPut.maxRange']).toBeUndefined();
  } finally {
    stopUndo();
  }
});

it('a learner-set correct value still counts after Undo and Redo', async () => {
  useSettingsStore.setState({ locale: 'vi' });
  useProgressStore.getState().reset();
  await act(() => sim.open('shotPut'));
  const stopUndo = initUndo();
  try {
    render(<ChallengePanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu thử thách' }));
    await new Promise((resolve) => setTimeout(resolve, 510));
    act(() => {
      sim.setParam('angle', (42 * Math.PI) / 180);
    });
    await waitFor(() => {
      expect(document.querySelector('.learn-success')).not.toBeNull();
    });

    act(() => {
      expect(undo()).toBe(true);
    });
    await waitFor(() => {
      expect(document.querySelector('.learn-success')).toBeNull();
    });
    act(() => {
      expect(redo()).toBe(true);
    });
    await waitFor(() => {
      expect(document.querySelector('.learn-success')).not.toBeNull();
    });
    expect(useSimStore.getState().lastChangeOrigin).toBe('learner');
  } finally {
    stopUndo();
  }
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

it('a started challenge shows the current value before the learner changes anything', async () => {
  useSettingsStore.setState({ locale: 'vi' });
  useProgressStore.getState().reset();
  await act(() => sim.open('horizontalProjectile'));
  render(<ChallengePanel />);
  await userEvent.click(screen.getAllByRole('button', { name: 'Bắt đầu thử thách' })[0]!);
  expect(useSimStore.getState().lastChangeOrigin).toBe('system');
  await waitFor(() => {
    expect(screen.getAllByText(/Hiện tại/).length).toBeGreaterThan(0);
  });
  expect(document.querySelector('.learn-success')).toBeNull();
});
