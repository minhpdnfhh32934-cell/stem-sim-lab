import { describe, expect, it } from 'vitest';
import { MemorySaveStorage } from '../persistence/SaveSystem';
import { bootTestGame } from './testing';

// Phase N11: a game saved in the Physics wing before it was rebuilt by topic room (v17) is
// continued at the hub door with one notice that the wing was rebuilt; the notice is never saved,
// so the next Continue says nothing.

describe('Continue across the Physics wing’s rebuild (v17 → v18)', () => {
  it('tells a player who was in the wing once, at its hub door', async () => {
    const storage = new MemorySaveStorage();
    const first = await bootTestGame({ storage });
    await first.game.newGame('researcher-male');
    await first.game.scenes.load('physics-lab');
    expect(first.game.save()?.ok).toBe(true);
    first.game.dispose();
    // The same save, as the game before Phase N11 wrote it: a player deep in the old hall.
    const key = [...storage.data.keys()].find(
      (k) => k.startsWith('simlab.save.') && !k.endsWith('.backup'),
    )!;
    const saved = JSON.parse(storage.read(key) ?? '{}') as {
      version: number;
      player: { position: number[] };
    };
    storage.write(
      key,
      JSON.stringify({ ...saved, version: 17, player: { ...saved.player, position: [12, 0, 6] } }),
    );

    const { game } = await bootTestGame({ storage });
    const notices: string[] = [];
    game.events.subscribe('GameNotice', ({ text }) => notices.push(text));
    expect((await game.continueGame()).ok).toBe(true);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/Physics wing has been rebuilt/);
    expect(game.state.player.position).toEqual([-4, 0, 0]);
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    const later: string[] = [];
    again.events.subscribe('GameNotice', ({ text }) => later.push(text));
    expect((await again.continueGame()).ok).toBe(true);
    expect(later).toEqual([]);
  });
});
