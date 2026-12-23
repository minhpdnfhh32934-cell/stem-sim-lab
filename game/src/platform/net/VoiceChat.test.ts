import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../game/Game';
import type { LanRooms } from './LanRooms';
import { VoiceChat } from './VoiceChat';

// Voice in a LAN room: the microphone asked on entering a room, given back on leaving it — also
// when the browser answers only after the player left (and came into another room meanwhile).

const node = () => ({
  className: '',
  textContent: '',
  classList: { add: vi.fn(), toggle: vi.fn() },
  append: vi.fn(),
  remove: vi.fn(),
});

/** A microphone stream whose track says whether it was stopped. */
function stream() {
  const track = { enabled: true, stopped: false, stop: () => (track.stopped = true) };
  return { track, getTracks: () => [track], getAudioTracks: () => [track] };
}

function setup() {
  const asks: { resolve: (mic: ReturnType<typeof stream>) => void }[] = [];
  vi.stubGlobal('document', { createElement: node });
  vi.stubGlobal('window', { isSecureContext: true });
  vi.stubGlobal('AudioContext', vi.fn());
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((resolve: (mic: ReturnType<typeof stream>) => void) => asks.push({ resolve })),
    },
  });
  const game = {
    peers: { room: null as unknown, you: null as string | null, players: [] },
    texts: { ui: (_key: string, english: string) => english },
    config: { input: { bindings: { talk: ['KeyV'] } } },
  } as unknown as Game;
  const voice = new VoiceChat(node() as unknown as HTMLElement, game, {} as LanRooms);
  return { voice, game, asks };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('VoiceChat', () => {
  it('a microphone the browser gives after the player left is given back', async () => {
    const { voice, game, asks } = setup();
    const enter = () => {
      game.peers.room = { id: 'ABCDEF' } as Game['peers']['room'];
      game.peers.you = 'p1';
      voice.update(0);
    };
    enter();
    expect(asks).toHaveLength(1);
    game.peers.room = null; // out of the room while the browser still asks
    voice.update(0);
    enter(); // into another one: asked again
    expect(asks).toHaveLength(2);
    const [first, second] = [stream(), stream()];
    asks[0]?.resolve(first);
    asks[1]?.resolve(second);
    await new Promise((done) => setTimeout(done, 0));
    expect(first.track.stopped).toBe(true); // the ask given up: no microphone left on
    expect(second.track.stopped).toBe(false);
    expect(voice.state).toContain('mic on');
    game.peers.room = null;
    voice.update(0);
    expect(second.track.stopped).toBe(true);
  });
});
