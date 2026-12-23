import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { closeModule, openModule } from '@/modules/moduleStore';
import { inductionClock } from '@/physics/induction/clock';
import { setInduction } from '@/physics/induction/store';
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

  it('a topic opened while the last one is still being added keeps a row of its own', async () => {
    const waiting: ((id: number) => void)[] = [];
    vi.spyOn(historyBackend, 'add').mockImplementation(
      () => new Promise<number>((done) => waiting.push(done)),
    );
    await sim.open('freeFall');
    await sim.open('horizontalProjectile');
    await sim.open('freeFall');
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(3);
    });
    // The newest opening's row is known first; a late one must not replace it, not even one of the
    // same topic opened before.
    for (const [i, id] of [
      [2, 303],
      [1, 202],
      [0, 101],
    ] as const) {
      waiting[i]?.(id);
      await Promise.resolve();
    }
    sim.setParam('h0', 7);
    hide('pagehide');
    expect(update.mock.calls.map(([id]) => id)).toEqual([303]);
  });

  it('a page hidden with nothing waiting saves nothing', () => {
    hide('visibilitychange');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('a lesson that runs until paused (#495)', () => {
  it('a value changed while it plays is saved after the usual delay; the playing itself is not', async () => {
    const add = vi.spyOn(historyBackend, 'add');
    setInduction({ tab: 'generator', t: 0 });
    await openModule('induction');
    await vi.waitFor(() => {
      expect(add).toHaveBeenCalledTimes(2);
    });
    await add.mock.results[1]?.value;
    vi.useFakeTimers();
    const run = (ms: number) => {
      for (let i = 0; i < ms / 50; i++) {
        expect(inductionClock.advance(0.05)).toBe(true);
        vi.advanceTimersByTime(50);
      }
    };
    run(3000);
    expect(update).not.toHaveBeenCalled();
    setInduction({ gN: 300 });
    run(1600);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]?.[1]).toContain('"gN": 300');
    closeModule();
  });
});
