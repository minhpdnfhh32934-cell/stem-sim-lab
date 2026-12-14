import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { historyBackend, initHistory } from './history';

let stop: () => void = () => {};
let update: MockInstance<typeof historyBackend.update>;

function hide(type: 'visibilitychange' | 'pagehide') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  if (type === 'pagehide') window.dispatchEvent(new Event('pagehide'));
  else document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(async () => {
  localStorage.clear();
  const add = vi.spyOn(historyBackend, 'add');
  update = vi.spyOn(historyBackend, 'update');
  stop = initHistory();
  await sim.open('obliqueProjectile');
  // The entry for the open topic exists before any change is saved into it.
  await vi.waitFor(() => {
    expect(add).toHaveBeenCalledTimes(1);
  });
  await add.mock.results[0]?.value;
});

afterEach(() => {
  vi.useRealTimers();
  // No topic open: the next test's topic is a new one for the history.
  useSimStore.setState({ scene: null });
  stop();
  sim.shutdown();
  Reflect.deleteProperty(document, 'visibilityState');
  vi.restoreAllMocks();
});

describe('history saves a waiting change when the page is hidden (#402 step 51)', () => {
  it('waits for the save delay while the page is shown', () => {
    vi.useFakeTimers();
    sim.setParam('v0', 12);
    expect(update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it.each(['visibilitychange', 'pagehide'] as const)('saves at once on %s', (type) => {
    vi.useFakeTimers();
    sim.setParam('v0', 12);
    hide(type);
    expect(update).toHaveBeenCalledTimes(1);
    // Saved once: neither the timer that was waiting nor a second hide saves it again.
    hide(type);
    vi.advanceTimersByTime(5000);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('a page hidden with nothing waiting saves nothing', () => {
    hide('visibilitychange');
    expect(update).not.toHaveBeenCalled();
  });
});
