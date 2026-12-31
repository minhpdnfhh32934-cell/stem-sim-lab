import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { goHome } from '@/app/topics';
import { useLogistic } from '@/biology/ecology/store';
import { vseprClock } from '@/chemistry/molecule/clock';
import { vsepr } from '@/chemistry/molecule/modules';
import { selectMolecule, useMoleculeStore } from '@/chemistry/molecule/store';
import { useModuleStore } from '@/modules/moduleStore';
import { magneticClock } from '@/physics/magnetic/clock';
import { magneticForce } from '@/physics/magnetic/modules';
import { setMagnetic, useMagneticStore } from '@/physics/magnetic/store';
import { restoreSnapshot, type Snapshot } from './snapshot';
import { GROUP_MS, UndoHistory, initUndo, undo, useUndoStore, type UndoTarget } from './undo';

function counter() {
  let value = 0;
  const listeners = new Set<() => void>();
  const target: UndoTarget = {
    read: () => ({ kind: 'module', state: { value } }),
    write: (e) => {
      if (e.kind === 'module') set(e.state.value as number);
    },
    subscribe: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  const set = (v: number) => {
    value = v;
    for (const l of listeners) l();
  };
  return { target, set, get: () => value };
}

describe('UndoHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('undoes and redoes separate changes', () => {
    const c = counter();
    const states: { canUndo: boolean; canRedo: boolean }[] = [];
    const h = new UndoHistory(c.target, (s) => states.push(s));
    c.set(1);
    vi.advanceTimersByTime(GROUP_MS + 1);
    c.set(2);
    vi.advanceTimersByTime(GROUP_MS + 1);
    expect(h.undo()).toBe(true);
    expect(c.get()).toBe(1);
    expect(h.undo()).toBe(true);
    expect(c.get()).toBe(0);
    expect(h.undo()).toBe(false);
    expect(h.redo()).toBe(true);
    expect(c.get()).toBe(1);
    expect(states.at(-1)).toEqual({ canUndo: true, canRedo: true });
    h.dispose();
  });

  it('groups rapid changes (slider drag) into one step', () => {
    const c = counter();
    const h = new UndoHistory(c.target, () => undefined);
    for (let v = 1; v <= 10; v++) {
      c.set(v);
      vi.advanceTimersByTime(50);
    }
    vi.advanceTimersByTime(GROUP_MS + 1);
    h.undo();
    expect(c.get()).toBe(0);
    h.redo();
    expect(c.get()).toBe(10);
    h.dispose();
  });

  it('a new change after undo clears the redo stack', () => {
    const c = counter();
    const h = new UndoHistory(c.target, () => undefined);
    c.set(1);
    vi.advanceTimersByTime(GROUP_MS + 1);
    h.undo();
    c.set(5);
    expect(h.redo()).toBe(false);
    h.undo();
    expect(c.get()).toBe(0);
    h.dispose();
  });

  it('a write that changes nothing is no step, and keeps the redo stack', () => {
    const c = counter();
    const h = new UndoHistory(c.target, () => undefined);
    c.set(1);
    vi.advanceTimersByTime(GROUP_MS + 1);
    h.undo();
    c.set(0);
    expect(h.undo()).toBe(false);
    expect(h.redo()).toBe(true);
    expect(c.get()).toBe(1);
    h.dispose();
  });
});

describe('a file or a history row opened', () => {
  const file = (topicId: string, inputs: Partial<Snapshot>): Snapshot => ({
    format: 'stemsim',
    version: 1,
    app: 'x',
    savedAt: 'now',
    topicId,
    ...inputs,
  });

  it.each([
    [
      'a module',
      file('logisticGrowth', { module: { state: { N0: 42 } } }),
      () => useLogistic.getState().N0,
      () => {
        useLogistic.setState({ N0: 7 });
      },
    ],
    [
      'a physics scene',
      file('freeFall', { physics: { params: { h0: 42 }, sources: { h0: 'user' }, problem: null } }),
      () => useSimStore.getState().params.h0,
      () => {
        sim.setParam('h0', 7);
      },
    ],
  ])('%s: its state is where undo starts', async (_, snapshot, value, change) => {
    const off = initUndo();
    await restoreSnapshot(snapshot);
    expect(value()).toBe(42);
    expect(useUndoStore.getState()).toEqual({ canUndo: false, canRedo: false });
    change();
    expect(value()).toBe(7);
    expect(undo()).toBe(true);
    expect(value()).toBe(42);
    expect(undo()).toBe(false);
    off();
    goHome();
  });
});

describe('undo around the opening run of a lesson', () => {
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) magneticClock.advance(1 / 60);
  };
  const alpha = () => useMagneticStore.getState().alpha;

  it.each([
    ['the run goes on', () => undefined, 60],
    [
      'the learner pauses it',
      () => {
        magneticClock.play(false);
      },
      30,
    ],
    [
      'the learner drags the time bar',
      () => {
        magneticClock.seek(150);
      },
      60,
    ],
  ])('%s: undo goes back to a moment the lesson stood at', (_, act, back) => {
    setMagnetic({ tab: 'force', alpha: 60, B: 0.05 });
    useModuleStore.setState({ active: { id: 'magneticForce', view: magneticForce } });
    const off = initUndo();
    magneticClock.open();
    for (let i = 0; i < 600 && alpha() < 30; i++) run(1 / 60);
    expect(alpha()).toBe(30);
    act();
    setMagnetic({ B: 0.1 });
    run(30);
    expect(undo()).toBe(true);
    expect([useMagneticStore.getState().B, alpha()]).toEqual([0.05, back]);
    off();
    useModuleStore.setState({ active: null });
  });

  it('a lesson that opens with its own molecule leaves nothing to undo', () => {
    selectMolecule('co2');
    useModuleStore.setState({ active: { id: 'vsepr', view: vsepr } });
    const off = initUndo();
    vsepr.start?.();
    vseprClock.open();
    expect(useMoleculeStore.getState().id).toBe('nh3');
    vseprClock.rest();
    expect(useUndoStore.getState()).toEqual({ canUndo: false, canRedo: false });
    selectMolecule('h2o');
    expect(undo()).toBe(true);
    expect(useMoleculeStore.getState().id).toBe('nh3');
    off();
    useModuleStore.setState({ active: null });
  });

  it('a step that lands on the moment the run ends at is no change to undo', () => {
    setMagnetic({ tab: 'force', alpha: 60, B: 0.05 });
    useModuleStore.setState({ active: { id: 'magneticForce', view: magneticForce } });
    const off = initUndo();
    magneticClock.open();
    for (let i = 0; i < 600 && alpha() < 50; i++) run(1 / 60);
    expect(alpha()).toBe(50);
    magneticClock.step();
    expect(alpha()).toBe(60);
    expect(useUndoStore.getState()).toEqual({ canUndo: false, canRedo: false });
    // The next change is one step of its own, back to 60°.
    magneticClock.step();
    expect(alpha()).toBeGreaterThan(60);
    expect(undo()).toBe(true);
    expect(alpha()).toBe(60);
    off();
    useModuleStore.setState({ active: null });
  });
});
