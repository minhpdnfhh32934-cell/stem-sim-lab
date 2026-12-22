import { afterEach, describe, expect, it } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { closeGame, openGame, useGameStore } from './gameStore';

afterEach(() => {
  closeGame();
  sim.shutdown();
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
});
