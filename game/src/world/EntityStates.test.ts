import { describe, expect, it } from 'vitest';
import { bootTestGame } from '../game/testing';

describe('EntityStates', () => {
  it('a name every object carries is no entity: nothing of the page changes', async () => {
    const { game } = await bootTestGame();
    for (const id of ['__proto__', 'constructor', 'toString']) {
      game.entityStates.set(id, 'ruptured', true);
    }
    expect(({} as Record<string, unknown>)['ruptured']).toBeUndefined();
    expect((Object as unknown as Record<string, unknown>)['ruptured']).toBeUndefined();
  });
});
