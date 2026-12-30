import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTexts } from '../../core/i18n';
import type { Game } from '../../game/Game';
import type { CharacterDefinition } from '../../gameplay/character';
import type { LanRooms } from '../net/LanRooms';
import type { SaveSlot } from '../../persistence/saveSlots';
import type { LineCheck } from '../net/simlabHost';
import { fakeDocument, type FakeEl } from './fakeDom';
import type { RoomPlayer, RoomTarget } from './MultiplayerPage';

const check = (text: string): LineCheck =>
  text.includes('muốn chết') ? 'crisis' : text.includes('0912') ? 'personalData' : 'ok';

/** The page inside SimLab (its flag is read once, as the module loads), the room server up. */
async function page(
  played: SaveSlot[] = [],
  open: { id: string; name: string }[] = [],
  available = true,
) {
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
    slots: { list: () => played, get: (id: string) => played.find((s) => s.id === id) },
  } as unknown as Game;
  const rooms = {
    available,
    lost: false,
    rooms: open.map((r) => ({ ...r, host: 'An', players: 1, max: 8 })),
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
  const status = () => root.all('multiplayer-status')[0]!.textContent;
  /** Chooses the room played before, then Play, with a new name typed for it if there is one. */
  const replay = (rename?: string) => {
    root.all('mp-saved')[0]!.all('multiplayer-room-pick')[0]!.fire('click');
    const field = root.all('multiplayer-selected')[0]!.all('multiplayer-input')[0];
    if (rename !== undefined) field!.value = rename;
    root.all('multiplayer-play')[0]!.fire('click');
    return { asked: field !== undefined, status: status() };
  };
  return { create, replay, status, name: name!, onPlay, kept };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('without a room server', () => {
  it('a learner is told what to do in the app; the commands are for a development build', async () => {
    vi.stubEnv('DEV', false);
    const { status } = await page([], [], false);
    expect(status()).toMatch(/^The room server is not running.*open the game again\.$/);
    expect(status()).not.toContain('npm');
    vi.stubEnv('DEV', true);
    expect((await page([], [], false)).status()).toContain('npm run dev:lan');
  });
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

  it('a blocked player name is not kept on this computer either', async () => {
    const { name, kept } = await page();
    name.value = 'An 0912345678';
    name.fire('change');
    expect([...kept.values()]).toEqual([]);
    name.value = 'An';
    name.fire('change');
    expect([...kept.values()]).toEqual(['An']);
  });

  const at = '2026-12-01T00:00:00.000Z';
  const slot = (name: string): SaveSlot => ({
    id: 'room-1',
    kind: 'room',
    n: 1,
    createdAt: at,
    playedAt: at,
    room: { id: 'ABC234', name },
  });

  it('a room played before opens again under another name when its own may not be seen', async () => {
    const old = slot('Phòng 0912345678');
    const { replay, onPlay } = await page([old]);
    expect(replay()).toEqual({
      asked: true,
      status: expect.stringMatching(/^Choose another name/) as string,
    });
    expect(replay('Nhà 0912345678').status).toMatch(/^Choose another name/);
    expect(onPlay).not.toHaveBeenCalled();
    replay('Lớp 11A');
    expect(onPlay.mock.calls[0]?.[0]).toEqual({ kind: 'saved', slot: old, name: 'Lớp 11A' });
  });

  it('a played room with a fit name, or one open already, is gone into as it is', async () => {
    const fit = slot('Lớp 11A');
    const one = await page([fit]);
    expect(one.replay().asked).toBe(false);
    expect(one.onPlay.mock.calls[0]?.[0]).toEqual({ kind: 'saved', slot: fit });
    const old = slot('Phòng 0912345678');
    const two = await page([old], [{ id: 'ABC234', name: 'Phòng 0912345678' }]);
    expect(two.replay().asked).toBe(false);
    expect(two.onPlay.mock.calls[0]?.[0]).toEqual({ kind: 'saved', slot: old });
  });

  it('a name that tells of a crisis is answered with the hotlines', async () => {
    const { create, onPlay } = await page();
    expect(create('An', 'em muốn chết')).toContain('111');
    expect(onPlay).not.toHaveBeenCalled();
  });
});
