import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTexts } from '../../core/i18n';
import type { Game } from '../../game/Game';
import type { CharacterDefinition } from '../../gameplay/character';
import type { LanRooms } from '../net/LanRooms';
import type { LineCheck } from '../net/simlabHost';
import { fakeDocument, type FakeEl } from './fakeDom';
import type { RoomPlayer, RoomTarget } from './MultiplayerPage';

const check = (text: string): LineCheck =>
  text.includes('muốn chết') ? 'crisis' : text.includes('0912') ? 'personalData' : 'ok';

/** The page inside SimLab (its flag is read once, as the module loads), the room server up. */
async function page() {
  vi.resetModules();
  vi.stubEnv('VITE_SIMLAB_EMBED', '1');
  vi.stubGlobal('document', fakeDocument());
  vi.stubGlobal('window', { parent: { simlabRooms: { check } } });
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  const { MultiplayerPage } = await import('./MultiplayerPage');
  const onPlay = vi.fn<(target: RoomTarget, player: RoomPlayer) => void>();
  const game = {
    texts: {
      ...createTexts({ vi: {}, en: {} }, () => 'en'),
      of: (o: { displayName: string }) => o.displayName,
    },
    language: 'en',
    peers: { room: null, players: [] },
    slots: { list: () => [], get: () => null },
  } as unknown as Game;
  const rooms = {
    available: true,
    lost: false,
    rooms: [],
    refusal: null,
    onChange: () => () => undefined,
    refresh: () => undefined,
  } as unknown as LanRooms;
  const p = new MultiplayerPage(
    game,
    rooms,
    (element, text) => (element.textContent = text()),
    () => ({ displayName: 'Researcher' }) as unknown as CharacterDefinition,
    () => undefined,
    onPlay,
  );
  const root = p.root as unknown as FakeEl;
  const [name, roomName] = root.all('multiplayer-input');
  const create = (player: string, room: string) => {
    name!.value = player;
    roomName!.value = room;
    root.all('mp-create')[0]!.all('menu-button')[0]!.fire('click');
    return root.all('multiplayer-status')[0]!.textContent;
  };
  return { create, onPlay, kept };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('names on the Multiplayer page inside SimLab', () => {
  it('a player or room name with personal details never leaves the page', async () => {
    const { create, onPlay, kept } = await page();
    expect(create('An 0912345678', 'Lớp 11A')).toMatch(/^Choose another name/);
    expect(create('An', 'Phòng 0912345678')).toMatch(/^Choose another name/);
    expect(onPlay).not.toHaveBeenCalled();
    expect([...kept.values()]).toEqual([]);
    create('An', 'Lớp 11A');
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0]?.[0]).toEqual({ kind: 'create', name: 'Lớp 11A' });
    expect(onPlay.mock.calls[0]?.[1].name).toBe('An');
  });

  it('a name that tells of a crisis is answered with the hotlines', async () => {
    const { create, onPlay } = await page();
    expect(create('An', 'em muốn chết')).toContain('111');
    expect(onPlay).not.toHaveBeenCalled();
  });
});
