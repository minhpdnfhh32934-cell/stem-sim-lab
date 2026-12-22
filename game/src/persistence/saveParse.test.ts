import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../core/EventBus';
import type { GameEvents } from '../game/GameEvents';
import { createGameState } from '../game/GameState';
import { captureLogger } from '../game/testing';
import { parseSave } from './saveData';
import type * as SaveDataModule from './saveData';
import { MemorySaveStorage, SaveSystem } from './SaveSystem';

// parseSave, counted: saving must not parse again a save this system wrote itself.
vi.mock('./saveData', async (actual) => {
  const real = await actual<typeof SaveDataModule>();
  return { ...real, parseSave: vi.fn(real.parseSave) };
});
const parsed = vi.mocked(parseSave);

const KEY = 'simlab.save.slot';

function setup() {
  const { log } = captureLogger();
  const storage = new MemorySaveStorage();
  const state = createGameState();
  state.session = { phase: 'playing', sceneId: 'physics-lab', paused: false };
  state.player.characterId = 'researcher-male';
  state.player.position = [1, 0, -2];
  const saves = new SaveSystem({
    storage,
    state,
    events: new EventBus<GameEvents>(log),
    log,
    now: () => new Date('2026-12-16T00:00:00Z'),
  });
  parsed.mockClear();
  return { storage, state, saves };
}

describe('SaveSystem: the previous save is not parsed again', () => {
  it('saving twice (a door crossing) parses nothing: the previous save is its own', () => {
    const { storage, state, saves } = setup();
    saves.save('slot');
    const first = storage.read(KEY);
    state.player.position = [3, 0, 3];
    saves.save('slot');
    expect(parsed).not.toHaveBeenCalled();
    expect(storage.read(`${KEY}.backup`)).toBe(first); // still kept as the backup
  });

  it('a save loaded (and so validated) is not parsed again by the next save', () => {
    const { storage, saves } = setup();
    saves.save('slot');
    const written = storage.read(KEY);
    const fresh = setup(); // a new session, the same storage text
    fresh.storage.write(KEY, written ?? '');
    expect(fresh.saves.load('slot').ok).toBe(true);
    expect(parsed).toHaveBeenCalledTimes(1);
    fresh.saves.save('slot');
    expect(parsed).toHaveBeenCalledTimes(1);
    expect(fresh.storage.read(`${KEY}.backup`)).toBe(written);
  });

  it('a save it did not write is still parsed, and a damaged one not kept as the backup', () => {
    const { storage, saves } = setup();
    saves.save('slot');
    saves.save('slot');
    const goodBackup = storage.read(`${KEY}.backup`);
    storage.write(KEY, 'garbage'); // changed behind its back
    saves.save('slot');
    expect(parsed).toHaveBeenCalledTimes(1);
    expect(storage.read(`${KEY}.backup`)).toBe(goodBackup);
  });
});
