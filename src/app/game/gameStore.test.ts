import { afterEach, describe, expect, it, vi } from 'vitest';
import { setBuiltinClientForTests, type BuiltinClient } from '@/ai/builtin/client';
import { whileAnswering } from '@/ai/onDevice';
import { useAnalyzeStore } from '@/app/ai/analyze';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { pageCovered } from '@/perf/frames';
import { useChatStore } from '@/teacher/chat/chatStore';
import { closeGame, openGame, useGameStore } from './gameStore';

afterEach(() => {
  closeGame();
  sim.shutdown();
  setBuiltinClientForTests(null);
  useChatStore.setState({ answering: false });
  useAnalyzeStore.setState({ phase: 'idle' });
});

describe('opening SimLab 3D over a lesson (#402)', () => {
  it('pauses a playing lesson, and closing the game does not play it again', async () => {
    await sim.open('simplePendulum');
    sim.togglePlay();
    for (let i = 0; i < 30; i++) sim.tick(1 / 60);
    expect(useWorkspaceStore.getState().playing).toBe(true);
    const t = sim.latest?.t ?? 0;
    openGame('vi');
    expect(useGameStore.getState().open).toBe(true);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    // Paused where it was, like the Pause button.
    expect(useWorkspaceStore.getState().simTime).toBe(t);
    closeGame();
    for (let i = 0; i < 30; i++) sim.tick(1 / 60);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    expect(sim.latest?.t).toBe(t);
  });

  it('leaves a paused lesson paused', async () => {
    await sim.open('simplePendulum');
    openGame('en');
    expect(useWorkspaceStore.getState().playing).toBe(false);
    closeGame();
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('the lessons behind it draw nothing until it closes (#481)', () => {
    openGame('vi');
    expect(pageCovered()).toBe(true);
    closeGame();
    expect(pageCovered()).toBe(false);
  });

  it('leaves an AI explanation to finish (#481)', async () => {
    const stop = vi.fn(() => Promise.resolve());
    setBuiltinClientForTests({ stop } as unknown as BuiltinClient);
    let answer = () => {};
    const asked = whileAnswering(() => new Promise<void>((done) => (answer = done)));
    openGame('vi');
    expect(stop).not.toHaveBeenCalled();
    closeGame();
    answer();
    await asked;
    openGame('vi');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('takes the AI model off the card, unless it is answering or reading a problem (#481)', () => {
    const stop = vi.fn(() => Promise.resolve());
    setBuiltinClientForTests({ stop } as unknown as BuiltinClient);
    useChatStore.setState({ answering: true });
    openGame('vi');
    expect(stop).not.toHaveBeenCalled();
    closeGame();
    useChatStore.setState({ answering: false });
    useAnalyzeStore.setState({ phase: 'running' });
    openGame('vi');
    expect(stop).not.toHaveBeenCalled();
    closeGame();
    useAnalyzeStore.setState({ phase: 'idle' });
    openGame('vi');
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
