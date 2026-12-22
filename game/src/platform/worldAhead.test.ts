import { describe, expect, it } from 'vitest';
import { Logger } from '../core/Logger';
import { flush } from '../game/testing';
import { WorldAhead } from './worldAhead';

// 2026-12-13 (N11 loading): the world's chunks and set-up made ahead from the menu, one step per
// idle moment, after the player's first pointer or key, stopped by the first world entry.

function harness(stepCount = 3) {
  const lines: string[] = [];
  const log = Logger.create('debug', (_level, _channel, message) => lines.push(message));
  const tasks: (() => void)[] = [];
  const idle = (task: () => void) => {
    tasks.push(task);
    return () => {
      const at = tasks.indexOf(task);
      if (at >= 0) tasks.splice(at, 1);
    };
  };
  const calls: number[] = [];
  const settle: ((ok: boolean) => void)[] = [];
  const steps = Array.from(
    { length: stepCount },
    (_, i) => () =>
      new Promise<void>((resolve, reject) => {
        calls.push(i);
        settle[i] = (ok) => (ok ? resolve() : reject(new Error(`step ${i} failed`)));
      }),
  );
  const state = { atMenu: true };
  const ahead = new WorldAhead({ steps, atMenu: () => state.atMenu, log, idle });
  const runIdle = () => tasks.shift()?.();
  return { ahead, tasks, calls, settle, state, lines, runIdle };
}

describe('WorldAhead', () => {
  it('starts nothing before it is armed', () => {
    const { tasks, calls } = harness();
    expect(tasks).toHaveLength(0);
    expect(calls).toEqual([]);
  });

  it('runs the steps one per idle moment, each after the one before has settled', async () => {
    const { ahead, tasks, calls, settle, runIdle } = harness();
    ahead.arm();
    ahead.arm(); // once
    expect(tasks).toHaveLength(1);
    runIdle();
    expect(calls).toEqual([0]);
    expect(tasks).toHaveLength(0); // the next waits for the first to settle
    settle[0]!(true);
    await flush();
    expect(tasks).toHaveLength(1);
    runIdle();
    settle[1]!(true);
    await flush();
    runIdle();
    settle[2]!(true);
    await flush();
    expect(calls).toEqual([0, 1, 2]);
    expect(ahead.done).toBe(3);
    expect(tasks).toHaveLength(0);
  });

  it('logs a failed step and goes on to the next', async () => {
    const { ahead, calls, settle, lines, runIdle } = harness(2);
    ahead.arm();
    runIdle();
    settle[0]!(false);
    await flush();
    runIdle();
    expect(calls).toEqual([0, 1]);
    expect(lines.some((line) => line.includes('step 0 failed'))).toBe(true);
  });

  it('waits while the menu is not shown', async () => {
    const { ahead, calls, state, tasks, runIdle } = harness(1);
    state.atMenu = false;
    ahead.arm();
    runIdle();
    expect(calls).toEqual([]);
    expect(tasks).toHaveLength(1); // asked again later
    state.atMenu = true;
    runIdle();
    expect(calls).toEqual([0]);
    await flush();
  });

  it('starts no step after stop; one under way finishes', async () => {
    const { ahead, calls, settle, tasks, runIdle } = harness();
    ahead.arm();
    runIdle();
    ahead.stop();
    settle[0]!(true);
    await flush();
    expect(tasks).toHaveLength(0);
    expect(calls).toEqual([0]);
    ahead.arm(); // stopped for good
    expect(tasks).toHaveLength(0);
  });

  it('is armed by a pointer or key on its target, and stopped by a world entry', () => {
    const target = new EventTarget();
    let entry: (() => void) | null = null;
    const tasks: (() => void)[] = [];
    const ahead = new WorldAhead({
      steps: [() => Promise.resolve()],
      atMenu: () => true,
      log: Logger.create('error'),
      idle: (task) => {
        tasks.push(task);
        return () => tasks.splice(tasks.indexOf(task), 1);
      },
      target,
      entryBegins: (listener) => {
        entry = listener;
        return () => (entry = null);
      },
    });
    ahead.init();
    expect(tasks).toHaveLength(0);
    target.dispatchEvent(new Event('pointermove'));
    expect(tasks).toHaveLength(1);
    entry!();
    expect(tasks).toHaveLength(0); // the waiting step cancelled
    ahead.dispose();
    expect(entry).toBeNull();
  });

  it('cancels a waiting idle callback when stopped', () => {
    const { ahead, tasks } = harness();
    ahead.arm();
    expect(tasks).toHaveLength(1);
    ahead.dispose();
    expect(tasks).toHaveLength(0);
  });
});
