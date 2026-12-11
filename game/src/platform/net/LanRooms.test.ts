import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../../game/testing';
import type { RoomEvent } from '../../multiplayer/protocol';
import { LanRooms } from './LanRooms';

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
