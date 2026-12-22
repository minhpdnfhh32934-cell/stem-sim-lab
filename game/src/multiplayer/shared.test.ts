import { describe, expect, it } from 'vitest';
import type { Game } from '../game/Game';
import type { GameEvents } from '../game/GameEvents';
import { bootTestGame, placePlayer } from '../game/testing';
import { CIRCUIT_KEY } from '../gameplay/circuit/CircuitSystem';
import { BURNING_AT_KEY, BURNING_KEY } from '../gameplay/fire/FireSystem';
import { oldPhysicsHall } from '../game/parkedPhysics';
import { CALL_RUN_MULT } from '../gameplay/npc/NpcSystem';
import { runShare } from '../gameplay/player/gait';
import { RoomEventSchema } from './protocol';

// Phase F-3: one world for the room's players — another player stands in physics, is hit by what
// this player throws, drives the teacher everyone sees, and lights or wires what everyone has.

const H = 1 / 60;
const room = { id: 'ABC234', name: 'Lớp 11A', host: 'An', players: 2, max: 8 };
const run = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};

async function inRoom(sceneId: string) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  await game.scenes.load(sceneId); // developer jump (setup only)
  run(game, 1);
  const character = game.content.characters.all()[1]!;
  game.peers.joined(room, 'p1', [{ id: 'p2', name: 'An', character }]);
  const blocked: string[] = [];
  game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { game, blocked, character };
}

/** Places player p2 at a world position (their pose is in their scene's own frame). */
function standPeer(game: Game, sceneId: string, x: number, z: number): void {
  const o = game.scenes.offsetOf(sceneId)!;
  game.peers.pose('p2', { scene: sceneId, x: x - o[0], y: 0, z: z - o[2], yaw: 0, speed: 0 });
}

describe('one world for the room (Phase F-3)', () => {
  it('another player stands in physics: this player walks into them and stops', async () => {
    const { game } = await inRoom('physics-lab');
    placePlayer(game, [-1, 0, 0], 0, 0); // facing −z, the floor clear ahead
    standPeer(game, 'physics-lab', -1, -1.2);
    run(game, 0.2);
    game.input.press('moveForward');
    run(game, 2);
    game.input.release('moveForward');
    // Stopped by their capsule: never past them (a capsule each, ~0.3 m round).
    expect(game.state.player.position[2]).toBeGreaterThan(-1.2 + 0.4);
    // Gone from the room: the way is free.
    game.peers.gone('p2');
    game.input.press('moveForward');
    run(game, 1.5);
    game.input.release('moveForward');
    expect(game.state.player.position[2]).toBeLessThan(-1.4);
  });

  it('what this player throws hits another player (PeerHit); their hit flashes this one', async () => {
    const { game } = await inRoom('physics-lab');
    const peerHits: GameEvents['PeerHit'][] = [];
    const hits: GameEvents['PlayerHit'][] = [];
    game.events.subscribe('PeerHit', (e) => peerHits.push(e));
    game.events.subscribe('PlayerHit', (e) => hits.push(e));
    const ball = game.world.entity('physics-lab/steel-ball')!;
    // Facing the teacher's bench, the ball 4.5 m ahead, looking up: it comes down ~2.5 m ahead.
    placePlayer(game, [-3.134, 0, 4.526], Math.PI, 1.45);
    expect(game.interaction.grab(ball)).toBe(true);
    run(game, 0.4); // in the hand (they would stand in its way from the table)
    standPeer(game, 'physics-lab', -2.874, 6.976); // where it comes down
    game.input.press('throw');
    game.update(H);
    game.input.release('throw');
    run(game, 2.6);
    expect(peerHits.map((e) => e.id)).toEqual(['p2']);
    expect(hits).toHaveLength(0);
    game.peers.event('p2', { k: 'hit', target: 'p1', speed: 4 });
    game.peers.event('p2', { k: 'hit', target: 'p3', speed: 4 }); // someone else's
    expect(hits).toEqual([{ entityId: 'peer:p2', speed: 4 }]);
  });

  it('a ball thrown straight at another player hits them at 8 frames a second too', async () => {
    const { game } = await inRoom('physics-lab');
    const peerHits: GameEvents['PeerHit'][] = [];
    game.events.subscribe('PeerHit', (e) => peerHits.push(e));
    const ball = game.world.entity('physics-lab/steel-ball')!;
    placePlayer(game, [-3.134, 0, 4.526], Math.PI, -0.12); // level at their chest, 3 m ahead
    expect(game.interaction.grab(ball)).toBe(true);
    run(game, 0.4);
    standPeer(game, 'physics-lab', -3.134, 7.526);
    game.update(H);
    game.input.press('throw');
    game.update(H);
    game.input.release('throw');
    // A software renderer's frame rate: the ball crosses most of a metre between two frames.
    for (let i = 0; i < 16; i++) game.update(1 / 8);
    expect(peerHits.map((e) => e.id)).toEqual(['p2']);
  });

  it('a throw by another player flies here, falls and rests on the floor', async () => {
    const { game } = await inRoom('physics-lab');
    const o = game.scenes.offsetOf('physics-lab')!;
    game.peers.event('p2', {
      k: 'throw',
      item: 'steel-ball',
      scene: 'physics-lab',
      from: [0, 1.5, 0],
      v: [2, 1, 0],
    });
    const ghost = game.peers.ghosts[0]!;
    expect(ghost.at).toEqual([o[0], 1.5 + o[1], o[2]]);
    run(game, 1);
    expect(ghost.at[0]).toBeGreaterThan(o[0] + 1);
    expect(ghost.at[1]).toBeCloseTo(0.05, 3);
    run(game, 2);
    expect(game.peers.ghosts).toHaveLength(0);
  });

  it('the teacher another player has is drawn as their game says; talking waits for them', async () => {
    const { game, blocked } = await inRoom('simlab-hub');
    const npcs = game.npcs;
    game.peers.setLocks({ 'npc:teacher': 'p2' });
    npcs.mirror('teacher', { sceneId: 'simlab-hub', x: 1.5, z: -2, gesture: 'write', pen: 'blue' });
    run(game, 0.2);
    const view = npcs.view('teacher')!;
    expect([view.x, view.z, view.gesture, view.pen]).toEqual([1.5, -2, 'write', 'blue']);
    expect(npcs.engaged('teacher')).toBe(false);
    expect(game.interaction.perform('simlab-hub/teacher', 'talk')).toBe(false);
    expect(blocked.at(-1)).toMatch(/helping An now/);
    // Done there: back to his own day, walking from where he is.
    game.peers.setLocks({});
    run(game, 0.1);
    expect(npcs.mode('teacher')).toBe('return');
    expect(view.pen).toBe('none');
  });

  it('the teacher’s day is the room’s: one game drives it, the others draw it, eased, and may talk to him', async () => {
    const { game, character } = await inRoom('simlab-hub');
    const npcs = game.npcs;
    // This game came last (p9): An's (p2) drives his day; with no one in the room but this game,
    // it would be this game's.
    expect(game.peers.dayDriver()).toBeNull();
    game.peers.joined(room, 'p9', [{ id: 'p2', name: 'An', character }]);
    expect(game.peers.dayDriver()).toBe('An');
    const view = npcs.view('teacher')!;
    npcs.mirror('teacher', {
      sceneId: view.sceneId,
      x: view.x,
      z: view.z,
      heading: 0,
      gesture: 'idle',
    });
    run(game, 0.1);
    // Half a metre on, as An's game says: eased there over a few frames, not jumped.
    const from = view.x;
    npcs.mirror('teacher', { sceneId: view.sceneId, x: from + 0.5, z: view.z, heading: 0.4 });
    game.update(H);
    expect(view.x - from).toBeGreaterThan(0);
    expect(view.x - from).toBeLessThan(0.2);
    run(game, 0.6);
    expect(view.x).toBeCloseTo(from + 0.5, 2);
    expect(view.heading).toBeCloseTo(0.4, 2);
    expect(npcs.mode('teacher')).toBe('day'); // still his day: nothing of his own here
    // This player may still go and talk to him: then he is this game's (and sent from here).
    expect(npcs.open('teacher')).toBe(true);
    game.update(H);
    expect(npcs.engaged('teacher')).toBe(true);
  });

  it('the teacher this player talks with is this game’s to send: engaged, with his snapshot', async () => {
    const { game } = await inRoom('simlab-hub');
    const npcs = game.npcs;
    expect(npcs.engaged('teacher')).toBe(false);
    expect(npcs.open('teacher')).toBe(true);
    expect(npcs.engaged('teacher')).toBe(true);
    game.update(H);
    const view = npcs.view('teacher')!;
    expect(npcs.snapshot('teacher')).toMatchObject({ sceneId: view.sceneId, talking: true });
  });

  it('a fire another player lit burns here too, and goes out when they put it out', async () => {
    const { game } = await inRoom('physics-lab');
    const board = [...game.circuits.all()][0]!.entity.id;
    game.entityStates.set(board, BURNING_AT_KEY, '0.000,0.000');
    game.entityStates.set(board, BURNING_KEY, 0.05);
    game.fires.adopt(board);
    expect(game.fires.burning(board)).toBe(true);
    game.entityStates.set(board, BURNING_KEY, 0);
    game.fires.adopt(board);
    expect(game.fires.burning(board)).toBe(false);
  });

  it('a part another player plugged into a board leaves this world; taken off, it is back', async () => {
    const { game } = await inRoom('physics-lab');
    const board = [...game.circuits.all()][0]!;
    const part = [...game.world.allEntities()].find((e) => e.item.circuit)!;
    const mounted = { id: part.id, item: part.item.id, edge: 0, flip: false, setting: 0 };
    const circuit = { parts: [mounted], wires: [], volts: 0 };
    game.entityStates.set(board.entity.id, CIRCUIT_KEY, JSON.stringify(circuit));
    game.circuits.adopt(board.entity.id);
    expect(game.world.entity(part.id)).toBeUndefined();
    expect(board.state.parts.map((p) => p.id)).toEqual([part.id]);
    game.entityStates.set(board.entity.id, CIRCUIT_KEY, JSON.stringify({ ...circuit, parts: [] }));
    game.circuits.adopt(board.entity.id);
    expect(game.world.entity(part.id)).toBeDefined();
    expect(board.state.parts).toEqual([]);
  });

  describe('Call Mr. Quang button in LAN multiplayer (owner, N11 2026-12-14)', () => {
    async function inWingRoom(sceneId: string) {
      const { game } = await bootTestGame();
      await game.newGame('researcher-male');
      await game.scenes.load(sceneId);
      run(game, 0.5);
      const character = game.content.characters.all()[1]!;
      game.peers.joined(room, 'p1', [{ id: 'p2', name: 'An', character }]);
      const notices: string[] = [];
      game.events.subscribe('GameNotice', ({ text }) => notices.push(text));
      return { game, notices };
    }

    it('engages the teacher with a valid call snapshot for RoomHub and releases on goodbye', async () => {
      const { game } = await inWingRoom('physics-lab');
      placePlayer(game, [-2, 0, -3.5], Math.PI, 0);
      run(game, 0.1);

      expect(game.npcs.engaged('teacher')).toBe(false);
      expect(game.interaction.perform('phys-kinematics/call-teacher', 'call-teacher')).toBe(true);
      expect(game.npcs.engaged('teacher')).toBe(true);

      const snap = game.npcs.snapshot('teacher')!;
      expect(snap.callScene).toBe('physics-lab');
      expect(typeof snap.callId).toBe('number');
      // Wire format stays inside the existing `npc` RoomEventSchema (no new top-level message).
      const wire = RoomEventSchema.safeParse({
        k: 'npc',
        npc: 'teacher',
        view: snap,
        say: null,
        board: null,
      });
      expect(wire.success).toBe(true);

      // Let him walk in, open the conversation, then say goodbye: engaged drops to false so
      // LanRooms emits `npcFree` and RoomHub releases `npc:teacher`.
      for (let i = 0; i < 60 * 8 && !game.state.session.conversation; i++) game.update(H);
      expect(game.npcs.engaged('teacher')).toBe(true);
      game.npcs.advance();
      game.npcs.pick('goodbye');
      game.npcs.advance();
      expect(game.npcs.engaged('teacher')).toBe(false);
    });

    it('shows a busy toast and does nothing when another player already holds the teacher', async () => {
      const { game, notices } = await inWingRoom('physics-lab');
      placePlayer(game, [-2, 0, -3.5], Math.PI, 0);
      game.peers.setLocks({ 'npc:teacher': 'p2' });
      run(game, 0.1);

      expect(game.npcs.call('teacher', 'phys-kinematics')).toBe(false);
      expect(notices.at(-1)).toBe('Mr. Quang is helping someone else');
      game.setLanguage('vi');
      expect(game.npcs.call('teacher', 'phys-kinematics')).toBe(false);
      expect(notices.at(-1)).toBe('Thầy Quang đang giúp bạn khác');
      expect(game.npcs.mode('teacher')).not.toBe('called');
      expect(game.npcs.engaged('teacher')).toBe(false);
    });

    it('runs Mr. Quang at 4–5× walk speed toward the caller on a remote peer in the same scene', async () => {
      const { game } = await inWingRoom('physics-lab');
      const view = game.npcs.view('teacher')!;
      // Start Mr. Quang further down the Physics Gallery in this peer's view.
      view.sceneId = 'physics-lab';
      view.x = 10;
      view.z = 0;
      game.update(H);

      // Another player (p2) calls Mr. Quang inside Kinematics at (-2, -4).
      game.peers.setLocks({ 'npc:teacher': 'p2' });
      game.npcs.mirror('teacher', {
        sceneId: 'physics-lab',
        x: -0.5,
        z: -1,
        heading: 0,
        speed: 1.1,
        callId: 1,
        callScene: 'physics-lab',
        callX: -2,
        callZ: -4,
        callEntryX: -0.5,
        callEntryZ: -1,
      });

      // Must NOT snap to the caller's walk-in point: starts running from x ≈ 10 at 4–5× walk speed.
      expect(view.x).toBeGreaterThan(8);
      let peakSpeed = 0;
      for (let i = 0; i < 60 * 5; i++) {
        game.update(H);
        peakSpeed = Math.max(peakSpeed, view.speed);
      }
      const expectedRun = view.npc.walkSpeed * CALL_RUN_MULT;
      expect(peakSpeed).toBeGreaterThanOrEqual(view.npc.walkSpeed * 4);
      expect(peakSpeed).toBeLessThanOrEqual(view.npc.walkSpeed * 5 + 0.1);
      expect(peakSpeed).toBeCloseTo(expectedRun, 2);
      // Fast enough to trigger Actor's full run animation (`runShare === 1`).
      expect(runShare(peakSpeed)).toBe(1);
      // Reached the caller inside Kinematics.
      expect(Math.hypot(view.x - -2, view.z - -4)).toBeLessThanOrEqual(1.4);
    });

    it('sprints Mr. Quang out of the hub toward the lab door when called from another scene', async () => {
      const { game } = await inWingRoom('simlab-hub');
      const view = game.npcs.view('teacher')!;
      expect(view.sceneId).toBe('simlab-hub');
      const startX = view.x;

      // Another player (p2) in Physics Lab calls Mr. Quang.
      game.peers.setLocks({ 'npc:teacher': 'p2' });
      game.npcs.mirror('teacher', {
        sceneId: 'physics-lab',
        x: -0.5,
        z: -1,
        heading: 0,
        speed: 1.1,
        callId: 2,
        callScene: 'physics-lab',
        callX: -2,
        callZ: -4,
        callEntryX: -0.5,
        callEntryZ: -1,
      });

      // He stays in simlab-hub and sprints east toward door-physics (x ≈ 12.95) at 4.5× speed.
      expect(view.sceneId).toBe('simlab-hub');
      let peakSpeed = 0;
      for (let i = 0; i < 60 * 2; i++) {
        game.update(H);
        peakSpeed = Math.max(peakSpeed, view.speed);
      }
      expect(peakSpeed).toBeGreaterThanOrEqual(view.npc.walkSpeed * 4);
      expect(view.x).toBeGreaterThan(startX + 4);
    });

    it('brings Mr. Quang running in through the caller’s room door when he was out of sight in another scene', async () => {
      const { game } = await inWingRoom('chemistry-lab');
      const view = game.npcs.view('teacher')!;
      // Peer is in chemistry-lab while Mr. Quang is out of sight in simlab-hub.
      expect(view.sceneId).toBe('simlab-hub');
      game.peers.setLocks({ 'npc:teacher': 'p2' });
      game.npcs.mirror('teacher', {
        sceneId: 'simlab-hub',
        x: 0,
        z: -10.95,
        heading: 0,
        speed: 1.1,
        callId: 3,
        callScene: 'chemistry-lab',
        callX: -3,
        callZ: -1,
        callEntryX: 0,
        callEntryZ: 2.95,
        callDoor: 'chemistry-lab/door-hub',
      });

      // Placed at Chemistry Lab's entrance running fast toward the caller inside the room.
      expect(view.sceneId).toBe('chemistry-lab');
      let peakSpeed = 0;
      for (let i = 0; i < 60 * 3; i++) {
        game.update(H);
        peakSpeed = Math.max(peakSpeed, view.speed);
      }
      expect(peakSpeed).toBeGreaterThanOrEqual(view.npc.walkSpeed * 4);
      expect(Math.hypot(view.x - -3, view.z - -1)).toBeLessThanOrEqual(1.4);
    });
  });
});
