import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { goHome, openTopic } from '@/app/topics';
import { useMendel } from '@/biology/genetics/store';
import { selectMolecule, useMoleculeStore } from '@/chemistry/molecule/store';
import { closeModule, openModule, useModuleStore } from '@/modules/moduleStore';
import { inductionClock } from '@/physics/induction/clock';
import { setInduction } from '@/physics/induction/store';
import { clearHistory, historyBackend, initHistory, latestEntry } from './history';
import { HistoryList } from './HistoryList';
import { parseSnapshot, restoreSnapshot } from './snapshot';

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

describe('every opening keeps its own row', () => {
  it('a change made just before leaving a topic is saved in its row', async () => {
    const [row] = await historyBackend.list();
    sim.setParam('v0', 12);
    await sim.open('freeFall');
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]?.[0]).toBe(row?.id);
    const saved = parseSnapshot(update.mock.calls[0]?.[1] ?? '');
    expect(saved).toMatchObject({
      snapshot: { topicId: 'obliqueProjectile', physics: { params: { v0: 12 } } },
    });
  });

  it.each([
    ['at once', false],
    ['while its save is being written', true],
  ])('its row reopened %s after a change gives that change back', async (_when, writing) => {
    render(createElement(HistoryList));
    const row = await screen.findByRole('button', { name: /Ném xiên/ });
    sim.setParam('v0', 12);
    if (writing) hide('pagehide');
    fireEvent.click(row);
    await vi.waitFor(async () => {
      expect(await historyBackend.list()).toHaveLength(2);
    });
    expect(useSimStore.getState().params.v0).toBe(12);
    const saved = (await historyBackend.list()).map((e) => {
      const r = parseSnapshot(e.snapshot);
      return r.ok ? r.snapshot.physics?.params.v0 : r.error;
    });
    expect(saved).toEqual([12, 12]);
  });

  it.each(['a full storage', 'a failing disk'])(
    'its row reopened again and again gives back a change that %s did not save',
    async (why) => {
      const add = vi.spyOn(historyBackend, 'add'); // the one of beforeEach, its first call counted
      render(createElement(HistoryList));
      const row = await screen.findByRole('button', { name: /Ném xiên/ });
      sim.setParam('v0', 11);
      hide('pagehide');
      const [saved] = await historyBackend.list();
      expect(saved?.snapshot).toContain('"v0": 11');
      if (why === 'a failing disk') {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        update.mockRejectedValue(new Error('disk'));
      } else {
        const setItem = localStorage.setItem.bind(localStorage);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => {
          // The history is what fills it; the small keys still fit.
          if (k === 'stemsim.history') throw new DOMException('full', 'QuotaExceededError');
          setItem(k, v);
        });
      }
      sim.setParam('v0', 12);
      for (let i = 0; i < 2; i++) {
        fireEvent.click(row);
        await vi.waitFor(() => {
          expect(add).toHaveBeenCalledTimes(i + 2);
        });
        expect(useSimStore.getState().params.v0).toBe(12);
      }
    },
  );

  it('a new row with the id of a cleared one keeps its own state', async () => {
    const [first] = await historyBackend.list();
    sim.setParam('v0', 12);
    hide('pagehide');
    await clearHistory();
    await sim.open('freeFall');
    await vi.waitFor(async () => {
      expect(await historyBackend.list()).toHaveLength(1);
    });
    const [row] = await historyBackend.list();
    if (!row) throw new Error('no row');
    expect(row.id).toBe(first?.id);
    expect((await latestEntry(row)).snapshot).toBe(row.snapshot);
  });

  it('an older row reopened over the same lesson leaves the newer row alone', async () => {
    const p1 = async () =>
      (await historyBackend.list())
        .filter((e) => e.topicId === 'mendel')
        .map(
          (e) => (JSON.parse(e.snapshot) as { module: { state: { p1: string } } }).module.state.p1,
        );
    const rows = async (n: number) => {
      await vi.waitFor(async () => {
        expect(await p1()).toHaveLength(n);
      });
    };
    await openTopic('mendel');
    await rows(1);
    useMendel.setState({ p1: 'AABB' });
    goHome();
    await openTopic('mendel');
    await rows(2);
    useMendel.setState({ p1: 'aabb' });
    hide('pagehide');
    expect(await p1()).toEqual(['aabb', 'AABB']);

    const older = (await historyBackend.list()).filter((e) => e.topicId === 'mendel')[1];
    const parsed = parseSnapshot(older?.snapshot ?? '');
    if (!parsed.ok) throw new Error(parsed.error);
    await restoreSnapshot(parsed.snapshot);
    hide('pagehide');
    expect(useMendel.getState().p1).toBe('AABB');
    expect(await p1()).toEqual(['AABB', 'aabb', 'AABB']);
    goHome();
  });
});

describe('a change made before the row is ready (a slow disk)', () => {
  /** The next rows get their id only when the test says so. */
  function slowAdd() {
    vi.spyOn(historyBackend, 'add').mockRestore();
    const add = historyBackend.add.bind(historyBackend);
    let ready: () => void = () => {};
    const wait = new Promise<void>((done) => {
      ready = done;
    });
    vi.spyOn(historyBackend, 'add').mockImplementation((e) => wait.then(() => add(e)));
    return () => {
      ready();
    };
  }
  const p1OfRows = async () =>
    (await historyBackend.list())
      .filter((e) => e.topicId === 'mendel')
      .map(
        (e) => (JSON.parse(e.snapshot) as { module: { state: { p1: string } } }).module.state.p1,
      );

  it('a restored state reaches the new row of its lesson', async () => {
    useMendel.setState({ p1: 'aabb' });
    await openTopic('mendel');
    await vi.waitFor(async () => {
      expect(await p1OfRows()).toEqual(['aabb']);
    });
    const [row] = await historyBackend.list();
    const older = parseSnapshot((row?.snapshot ?? '').replace('"aabb"', '"AABB"'));
    if (!older.ok) throw new Error(older.error);
    const ready = slowAdd();
    await restoreSnapshot(older.snapshot);
    hide('pagehide');
    ready();
    await vi.waitFor(async () => {
      expect(await p1OfRows()).toEqual(['AABB', 'aabb']);
    });
    goHome();
  });

  it('it is still saved there when the lesson has been left by then', async () => {
    useMendel.setState({ p1: 'aabb' });
    const ready = slowAdd();
    await openTopic('mendel');
    useMendel.setState({ p1: 'AaBb' });
    await openTopic('freeFall');
    ready();
    await vi.waitFor(async () => {
      expect(await p1OfRows()).toEqual(['AaBb']);
    });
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

it('a lesson that opens with its own molecule is saved with it', async () => {
  selectMolecule('co2');
  await openModule('vsepr');
  await vi.waitFor(() => {
    expect(update).toHaveBeenCalled();
  }, 4000);
  const saved = parseSnapshot(update.mock.calls.at(-1)?.[1] ?? '');
  expect(JSON.stringify(saved)).toContain('"nh3"');
  // Asked for again while it is open, the learner's own molecule stays.
  selectMolecule('co2');
  await openModule('vsepr');
  expect(useMoleculeStore.getState().id).toBe('co2');
  closeModule();
  await openModule('vsepr');
  expect(useMoleculeStore.getState().id).toBe('nh3');
  closeModule();
});

it('a lesson shown again (after AI Teacher) keeps the molecule the learner chose', async () => {
  await openModule('molecule3d');
  expect(useMoleculeStore.getState().id).toBe('c2h5oh');
  selectMolecule('ch4');
  const Stage = useModuleStore.getState().active?.view.Stage;
  if (!Stage) throw new Error('no stage');
  render(createElement(Stage)).unmount();
  render(createElement(Stage));
  expect(useMoleculeStore.getState().id).toBe('ch4');
  closeModule();
});
