import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { sim } from './runtime';
import { Stopwatch } from './Stopwatch';

/** Plays about `seconds` of simulated time at speed 1, then pauses (the time shown is then exact). */
function play(seconds: number): void {
  act(() => {
    useWorkspaceStore.setState({ speed: 1 });
    if (!useWorkspaceStore.getState().playing) sim.togglePlay();
    for (let i = 0; i < Math.round(seconds * 60); i++) sim.tick(1 / 60);
    if (useWorkspaceStore.getState().playing) sim.togglePlay();
  });
}
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const reading = () => screen.getByRole('status').textContent;

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi' });
  // The clock stands still: a busy machine that held one frame for over the runner's 8 ms budget
  // dropped the rest of that frame's time (slow motion, as meant), and 1 s read 0,987 s (CI).
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  sim.shutdown();
  vi.restoreAllMocks();
});

describe('stopwatch', () => {
  it('times a fall from the finished picture: Play starts the run again from 0', async () => {
    await sim.open('freeFall');
    render(<Stopwatch />);
    play(5);
    press('Bắt đầu bấm giờ');
    play(1.8);
    expect(reading()).toBe('1,800 s');
    press('Dừng bấm giờ');
    expect(reading()).toBe('1,800 s');
  });

  it('goes on from 0 after a restart in the middle of a run', async () => {
    await sim.open('simplePendulum');
    render(<Stopwatch />);
    play(5);
    press('Bắt đầu bấm giờ');
    act(() => {
      sim.reset();
    });
    play(3);
    expect(reading()).toBe('3,000 s');
  });

  it('starts at the replayed moment on screen, not at the end of the recorded run', async () => {
    await sim.open('simplePendulum');
    render(<Stopwatch />);
    play(5);
    act(() => {
      sim.scrub(1);
    });
    press('Bắt đầu bấm giờ');
    play(2);
    expect(reading()).toBe('2,000 s');
  });

  it('looking back does not lose the time measured; only going on from there does', async () => {
    await sim.open('simplePendulum');
    render(<Stopwatch />);
    const lookAt = (t: number) => {
      act(() => {
        sim.scrub(t);
      });
    };
    play(2);
    press('Bắt đầu bấm giờ');
    play(3);
    lookAt(0.5);
    expect(reading()).toBe('0,000 s');
    lookAt(3);
    expect(reading()).toBe('1,000 s');
    lookAt(5);
    expect(reading()).toBe('3,000 s');
    lookAt(0.5);
    play(1);
    expect(reading()).toBe('1,000 s');
    press('Dừng bấm giờ');
    expect(reading()).toBe('1,000 s');
  });

  it('an ordinary run, and a start while it plays', async () => {
    await sim.open('simplePendulum');
    render(<Stopwatch />);
    press('Bắt đầu bấm giờ');
    play(1);
    expect(reading()).toBe('1,000 s');
    press('Dừng bấm giờ');
    press('Bắt đầu bấm giờ');
    play(2);
    expect(reading()).toBe('3,000 s');
  });
});
