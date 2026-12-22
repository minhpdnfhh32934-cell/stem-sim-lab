import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootTestGame, flush } from '../game/testing';
import { LOAD_SLICE_MS } from './SceneManager';

// 2026-12-13 (N11 loading): a loaded scene's placements spawn a slice at a time, a frame between
// slices (the game's `pause`), the session still loading; nothing is drawn meanwhile (renderer).
describe('loading a scene a slice at a time', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('spawns everything over several pauses, still loading between them, then SceneLoaded', async () => {
    const seen: { phase: string; entities: number }[] = [];
    let game: Awaited<ReturnType<typeof bootTestGame>>['game'] | null = null;
    const pause = async () => {
      if (game) seen.push({ phase: game.state.session.phase, entities: game.world.entityCount });
      await flush();
    };
    const booted = await bootTestGame({ pause });
    game = booted.game;
    // A clock past the slice every few readings.
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += LOAD_SLICE_MS / 4 + 1));
    let loaded = 0;
    game.events.subscribe('SceneLoaded', () => loaded++);
    await game.newGame('researcher-male');
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every(({ phase }) => phase === 'loading')).toBe(true);
    const counts = seen.map(({ entities }) => entities);
    expect(counts).toEqual([...counts].sort((a, b) => a - b)); // growing, slice by slice
    expect(game.world.entityCount).toBeGreaterThan(counts.at(-1)!);
    expect(loaded).toBe(1);
    expect(game.state.session).toEqual({
      phase: 'playing',
      sceneId: 'preparation-room',
      paused: false,
    });
    game.dispose();
  });

  it('spawns all at once without a pause (no frames to let through)', async () => {
    const { game } = await bootTestGame();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += LOAD_SLICE_MS));
    await game.newGame('researcher-male');
    expect(game.state.session.phase).toBe('playing');
    expect(game.world.entityCount).toBeGreaterThan(0);
  });

  it('stops spawning when the game is disposed while it loads', async () => {
    const held: { release: (() => void) | null } = { release: null };
    const pause = () => new Promise<void>((resolve) => (held.release = resolve));
    const { game } = await bootTestGame({ pause });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += LOAD_SLICE_MS + 1));
    const entering = game.newGame('researcher-male');
    for (let i = 0; i < 50 && held.release === null; i++) await flush();
    expect(held.release).not.toBeNull();
    game.dispose();
    held.release?.();
    await expect(entering).rejects.toThrow('disposed while loading');
    expect(game.world.entityCount).toBe(0);
  });
});
