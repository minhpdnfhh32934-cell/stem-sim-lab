import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../game/Game';
import { bootTestGame, placePlayer } from '../../game/testing';
import type { CharacterDefinition } from '../../gameplay/character';
import { ROOM_PATH, type RoomEvent } from '../../multiplayer/protocol';
import { CIRCUIT_KEY } from '../../gameplay/circuit/CircuitSystem';
import { SAVE_VERSION } from '../../persistence/saveData';
import { LanRooms } from './LanRooms';

// The browser's room client (LanRooms): its stream to a room server, this page's or another
// computer's (through this page's server), on a fake EventSource and fetch.

class FakeSource {
  static readonly CLOSED = 2;
  static readonly opened: FakeSource[] = [];
  readyState = 0;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.opened.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close(): void {
    this.readyState = 2;
  }
  /** The server's `hello`, naming the connection. */
  hello(id: string): void {
    const event = { data: JSON.stringify({ id }) } as MessageEvent<string>;
    for (const listener of this.listeners.get('hello') ?? []) listener(event);
  }
  /** Failed, as a browser fails a stream answered with an error status (404, 502): for good. */
  fail(): void {
    this.readyState = 2;
    const event = {} as MessageEvent<string>;
    for (const listener of this.listeners.get('error') ?? []) listener(event);
    this.onerror?.();
  }
}

const json = () =>
  new Response('{"rooms":true}', { headers: { 'content-type': 'application/json' } });

/** `fetch`: each `hello` answered when the test says (by URL), every POST at once. */
function fakeFetch() {
  const waiting: { url: string; answer: () => void }[] = [];
  const posts: { url: string; body: string }[] = [];
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      posts.push({ url, body: typeof init.body === 'string' ? init.body : '' });
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return new Promise<Response>((resolve) => waiting.push({ url, answer: () => resolve(json()) }));
  });
  /** Answers the `hello` asked of `url` (waits for it to be asked). */
  const answer = async (url: string) => {
    await vi.waitFor(() => expect(waiting.some((w) => w.url === url)).toBe(true));
    const at = waiting.findIndex((w) => w.url === url);
    waiting.splice(at, 1)[0]?.answer();
    await flush();
  };
  return { fetch, posts, answer };
}

const flush = () => new Promise((done) => setTimeout(done, 0));

function setup(subjects = ['physics']) {
  const net = fakeFetch();
  vi.stubGlobal('fetch', net.fetch);
  vi.stubGlobal('EventSource', FakeSource);
  const peers = { room: null as unknown, left: vi.fn() };
  // What `update` reads, on the menu (no pose, no people of the world, no call).
  const game = {
    peers,
    content: { laboratories: { all: () => subjects.map((type) => ({ type })) } },
    log: { warn: vi.fn() },
    events: { subscribe: () => () => undefined },
    state: {
      session: { phase: 'menu', sceneId: null },
      player: { position: [0, 0, 0], rest: null },
    },
    scenes: { origin: [0, 0, 0] },
    interaction: { heldEntity: null },
    phone: { out: false },
    npcs: { views: [] },
    emergency: { active: false, drivenBy: null },
  } as unknown as Game;
  const rooms = new LanRooms(game);
  return { rooms, net, peers };
}

const character = {} as CharacterDefinition;
const via = (at: string) => `${ROOM_PATH}/via/${encodeURIComponent(at)}`;

beforeEach(() => {
  FakeSource.opened.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LanRooms (the browser side of LAN rooms)', () => {
  it("joining a room whose server's stream fails at once says so and goes back home", async () => {
    const { rooms, net } = setup();
    rooms.rooms = [{ id: 'ABCDEF', name: 'R', host: 'H', players: 1, max: 8, at: '10.0.0.5:5190' }];
    rooms.join('ABCDEF', 'Phú', character);
    await net.answer(`${via('10.0.0.5:5190')}/hello`);
    const there = FakeSource.opened.at(-1);
    expect(there?.url).toBe(`${via('10.0.0.5:5190')}/events`);
    // That computer's server went away: this page's server answers its stream with 404.
    there?.fail();
    await flush();
    expect(rooms.refusal).toBe('unknown-room');
    expect(there?.readyState).toBe(2);
    // Back on this page's server (a new stream there once it answers).
    await net.answer(`${ROOM_PATH}/hello`);
    expect(FakeSource.opened.at(-1)?.url).toBe(`${ROOM_PATH}/events`);
    expect(net.posts.some((p) => p.body.includes('"join"'))).toBe(false);
  });

  it('games with other subjects open never share a room: their content numbers differ', async () => {
    const at = '10.0.0.5:5190';
    const asked = async (types: string[]) => {
      const { rooms, net } = setup(types);
      rooms.rooms = [{ id: 'ABCDEF', name: 'R', host: 'H', players: 1, max: 8, at }];
      rooms.join('ABCDEF', 'Phú', character);
      await net.answer(`${via(at)}/hello`);
      FakeSource.opened.at(-1)?.hello('c-1');
      await flush();
      const join = net.posts.find((p) => p.body.includes('"join"'));
      return Number(/"content":(\d+)/.exec(join?.body ?? '')?.[1]);
    };
    const physics = await asked(['physics']);
    expect(physics).toBe(SAVE_VERSION * 8 + 1);
    expect(await asked(['physics', 'chemistry', 'biology'])).toBe(SAVE_VERSION * 8 + 7);
  });

  it('a join given up for another one opens no stream of its own', async () => {
    const { rooms, net } = setup();
    rooms.rooms = [
      { id: 'BBBBBB', name: 'B', host: 'H', players: 1, max: 8, at: '10.0.0.5:5190' },
      { id: 'CCCCCC', name: 'C', host: 'H', players: 1, max: 8, at: '10.0.0.6:5190' },
    ];
    rooms.join('BBBBBB', 'Phú', character);
    rooms.join('CCCCCC', 'Phú', character); // clicked before the first server answered
    await net.answer(`${via('10.0.0.6:5190')}/hello`);
    await net.answer(`${via('10.0.0.5:5190')}/hello`); // the first answers late
    expect(FakeSource.opened.map((s) => s.url)).toEqual([`${via('10.0.0.6:5190')}/events`]);
    const c = FakeSource.opened[0];
    c?.hello('c-1');
    await flush();
    expect(rooms.available).toBe(true);
    const join = net.posts.find((p) => p.body.includes('"join"'));
    expect(join?.url).toBe(`${via('10.0.0.6:5190')}/send`);
    expect(join?.body).toContain('CCCCCC');
    expect(net.posts.some((p) => p.body.includes('BBBBBB'))).toBe(false);
  });

  it("a superseded stream's hello is not taken as this game's connection", async () => {
    const { rooms, net } = setup();
    rooms.rooms = [
      { id: 'BBBBBB', name: 'B', host: 'H', players: 1, max: 8, at: '10.0.0.5:5190' },
      { id: 'CCCCCC', name: 'C', host: 'H', players: 1, max: 8, at: '10.0.0.6:5190' },
    ];
    rooms.join('BBBBBB', 'Phú', character);
    await net.answer(`${via('10.0.0.5:5190')}/hello`);
    const b = FakeSource.opened[0];
    rooms.join('CCCCCC', 'Phú', character);
    await net.answer(`${via('10.0.0.6:5190')}/hello`);
    const c = FakeSource.opened[1];
    expect(b?.readyState).toBe(2);
    c?.hello('c-1');
    b?.hello('b-1'); // late, from the stream given up
    await flush();
    rooms.chat('hi');
    rooms.refresh();
    await flush();
    const ids = net.fetch.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => (init?.headers as Record<string, string>)['x-room-client']);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids)).toEqual(new Set(['c-1']));
  });

  it('a round-trip probe never answered is given up: the next ones still go', async () => {
    const { rooms, net, peers } = setup();
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    rooms.init();
    await net.answer(`${ROOM_PATH}/hello`);
    FakeSource.opened[0]?.hello('me');
    peers.room = { id: 'ABCDEF' };
    const probes = () => net.posts.filter((p) => p.body.includes('"ping"')).length;
    rooms.update(2);
    await flush();
    expect(probes()).toBe(1);
    // Its answer never comes (dropped past the server's rate, or the stream moved to another one).
    now.mockReturnValue(4000);
    rooms.update(2);
    await flush();
    expect(probes()).toBe(1); // still waited for
    now.mockReturnValue(20_000);
    rooms.update(2);
    rooms.update(2);
    await flush();
    expect(probes()).toBe(2);
  });
});

describe('teacher lines in a LAN room (LanRooms)', () => {
  it("a test's score stays with the graded player; an ordinary line is heard by the room", async () => {
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('simlab-hub');
    const rooms = new LanRooms(game);
    // No room server here: the teacher's events are caught instead of posted.
    const heard: (string | null)[] = [];
    (rooms as unknown as { event(event: RoomEvent): void }).event = (event) => {
      if (event.k === 'npc' && event.npc === 'teacher') heard.push(event.say);
    };
    game.peers.joined({ id: 'room-1', name: 'Lớp', host: 'An', players: 2, max: 8 }, 'me', []);
    const view = game.npcs.view('teacher')!;
    placePlayer(game, [view.x, 0, view.z + 2.4], 0, -0.25);
    game.update(1 / 60);
    expect(game.npcs.open('teacher')).toBe(true);

    rooms.update(1);
    expect(heard.at(-1)).toBe(game.npcs.say?.text); // his greeting
    expect(heard.at(-1)).toBeTruthy();

    // The line PaperSystem says with a marked paper (PaperSystem.test checks it is personal).
    game.npcs.speak('teacher', { text: 'You scored 7 out of 10.', personal: true });
    rooms.update(1);
    expect(game.npcs.say?.text).toBe('You scored 7 out of 10.');
    expect(heard.at(-1)).toBeNull();

    game.npcs.speak('teacher', { text: 'Thank you! Let me mark it…' });
    rooms.update(1);
    expect(heard.at(-1)).toBe('Thank you! Let me mark it…');
  });
});

describe('the shelves in a LAN room (LanRooms)', () => {
  it("another player's circuit takes and gives back a resistor: the shelf's views are told", async () => {
    const { game } = await bootTestGame();
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    const rooms = new LanRooms(game);
    const resistor = 'phys-electricity/ohm-resistor-100-1';
    const slot = game.stock.slotOf(resistor)!;
    const all = game.stock.stored(slot);
    // What the drawn copies and the wall screen show: counted again at each `StockChanged` only.
    let shown = all;
    game.events.subscribe('StockChanged', (e) => {
      if (e.slot === slot.key) shown = game.stock.stored(slot);
    });
    const remote = (entityId: string, parts: unknown[]) =>
      (rooms as unknown as { apply(from: string, event: RoomEvent): void }).apply('peer', {
        k: 'state',
        entityId,
        key: CIRCUIT_KEY,
        value: JSON.stringify({ parts, wires: [], volts: 0 }),
      });
    const plugged = [{ id: resistor, item: slot.item.id, edge: 0, flip: false, setting: 0 }];

    // The Ohm's-law board is still on this player's own shelf: no entity here.
    const board = 'phys-electricity/ohm-baseboard';
    expect(game.world.entity(board)).toBeUndefined();
    remote(board, plugged);
    expect(game.stock.stored(slot)).toBe(all - 1);
    expect(shown).toBe(all - 1);
    remote(board, []);
    expect(shown).toBe(game.stock.stored(slot));

    remote('phys-electricity/circuit-trainer', plugged);
    expect(game.stock.stored(slot)).toBe(all - 1);
    expect(shown).toBe(all - 1);
  });
});
