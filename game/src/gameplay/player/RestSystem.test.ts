import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame, lookAt, placePlayer } from '../../game/testing';
import { FALL_ASLEEP_S, placeTaken, RISE_S, SEAT_HIP, TAKEN_M } from './RestSystem';
import { oldPhysicsHall } from '../../game/parkedPhysics';

const H = 1 / 60;
const run = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
/** One frame with the key pressed (as a key or a touch button gives it), then let go. */
const tap = (game: Game, action: 'interact' | 'jump') => {
  game.input.press(action);
  game.update(H);
  game.input.release(action);
};

async function scene(id: string) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  await game.scenes.load(id); // developer jump (setup only)
  const changes: GameEvents['RestChanged'][] = [];
  game.events.subscribe('RestChanged', (e) => changes.push(e));
  const blocked: string[] = [];
  game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  return { game, changes, blocked };
}

// ring-bench-4: a 2 m backless bench at (-3.394, 0.394) turned -45°, its seat's top 0.45 m up and
// its places 0.6 m apart along it (x' = ±0.6: ±0.424 on both x and z).
const BENCH = 'simlab-hub/ring-bench-4';
const MIDDLE: Vec3 = [-3.394, 0.45, 0.394];
const END: Vec3 = [-3.394 + 0.424, 0.45, 0.394 + 0.424];
const OTHER_END: Vec3 = [-3.394 - 0.424, 0.45, 0.394 - 0.424];
const FRONT: Vec3 = [-3.394 + 0.9, 0, 0.394 - 0.9];

/** The player before ring-bench-4, looking at `at` on it, the focus taken. */
function before(game: Game, at: Readonly<Vec3> = MIDDLE) {
  placePlayer(game, FRONT);
  lookAt(game, [at[0], 0.3, at[2]]);
  game.update(H);
}

const across = (a: Readonly<Vec3>, b: Readonly<Vec3>) => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('resting on furniture', () => {
  it('sits on a hub bench: the view from the seat, no walking; a step gets up, easing back', async () => {
    const { game, changes } = await scene('simlab-hub');
    before(game);
    expect(game.interaction.primaryAction(BENCH)?.label).toBe('Sit down');
    expect(game.interaction.perform(BENCH, 'rest')).toBe(true);
    const player = game.state.player;
    const rest = player.rest!;
    expect(rest.kind).toBe('sit');
    expect(across(rest.at, MIDDLE)).toBeLessThan(1e-3);
    // The seated eye: the hip joints SEAT_HIP over the 45 cm seat, the eye 0.40 of the height over.
    expect(rest.eye[1]).toBeCloseTo(0.45 + SEAT_HIP + player.eyeHeight - 0.53 * player.height, 6);
    expect(rest.eye[1]).toBeGreaterThan(1.1);
    expect(rest.eye[1]).toBeLessThan(1.35);
    expect(across(rest.from, FRONT)).toBeLessThan(1e-3);
    // Facing out of the bench, towards where the player stood.
    expect(rest.facing).toBeCloseTo(
      Math.atan2(-(FRONT[0] - MIDDLE[0]), -(FRONT[2] - MIDDLE[2])),
      6,
    );
    game.update(H); // the keys let go: a step now gets up
    game.input.press('moveForward');
    game.update(H);
    expect(player.rest).toBeNull(); // a step gets up
    game.input.release('moveForward');
    expect(player.rising?.t).toBe(0); // eased from the next frame
    run(game, RISE_S);
    expect(player.rising).toBeNull();
    expect(across(player.position, FRONT)).toBeLessThan(0.3);
    expect(changes.map((c) => c.kind)).toEqual(['sit', null]);
  });

  it('E sits down and stays seated (the same E does not get up); E again, or Space, stands up', async () => {
    const { game, changes } = await scene('simlab-hub');
    before(game);
    tap(game, 'interact');
    expect(game.state.player.rest?.kind).toBe('sit');
    run(game, 0.5);
    expect(game.state.player.rest).not.toBeNull();
    tap(game, 'interact');
    expect(game.state.player.rest).toBeNull();
    run(game, RISE_S + 0.1);
    before(game);
    tap(game, 'interact');
    run(game, 0.2);
    expect(game.state.player.rest).not.toBeNull();
    tap(game, 'jump');
    expect(game.state.player.rest).toBeNull();
    run(game, 0.5);
    expect(game.state.player.position[1]).toBeLessThan(0.05); // got up, not jumped
    expect(changes.map((c) => c.kind)).toEqual(['sit', null, 'sit', null]);
  });

  it('a walking key held as they sit down must be let go before a step gets them up', async () => {
    const { game } = await scene('simlab-hub');
    before(game);
    game.input.press('moveForward');
    tap(game, 'interact');
    run(game, 0.3);
    expect(game.state.player.rest).not.toBeNull(); // still held from walking up: no step yet
    game.input.release('moveForward');
    game.update(H);
    game.input.press('moveForward');
    game.update(H);
    game.input.release('moveForward');
    expect(game.state.player.rest).toBeNull();
  });

  it('physics holds the capsule at the seat, walking does nothing, and puts it back where they stood', async () => {
    const { game } = await scene('simlab-hub');
    before(game);
    tap(game, 'interact');
    run(game, 0.2);
    const player = game.state.player;
    expect(across(player.position, MIDDLE)).toBeLessThan(1e-3); // the capsule at the seat
    expect(player.position[1]).toBeCloseTo(0, 2); // its feet on the floor under it
    // No walking: the walking intent is dropped and the capsule stays put.
    expect(player.moveIntent[0]).toBe(0);
    expect(player.moveIntent[2]).toBe(0);
    run(game, 1);
    expect(across(player.position, MIDDLE)).toBeLessThan(1e-3);
    // A save meanwhile stands them where they stood.
    const saved = game.saves.capture().player.position;
    expect(across(saved, FRONT)).toBeLessThan(1e-3);
    tap(game, 'interact');
    run(game, 0.1);
    expect(across(player.position, FRONT)).toBeLessThan(1e-3);
    // Walking again from there.
    game.input.press('moveBack');
    run(game, 0.5);
    game.input.release('moveBack');
    expect(across(player.position, FRONT)).toBeGreaterThan(0.5);
  });

  it('sits on the place looked at: the end of the bench aimed at', async () => {
    const { game } = await scene('simlab-hub');
    before(game, END);
    tap(game, 'interact');
    expect(across(game.state.player.rest!.at, END)).toBeLessThan(1e-3);
    tap(game, 'interact');
    run(game, RISE_S + 0.1);
    before(game, OTHER_END);
    tap(game, 'interact');
    expect(across(game.state.player.rest!.at, OTHER_END)).toBeLessThan(1e-3);
  });

  it('another player seated there takes the place: the next free one; all taken, refused with why', async () => {
    const { game, blocked } = await scene('simlab-hub');
    const character = game.content.characters.all()[1]!;
    const room = { id: 'ABC234', name: 'Lớp 11A', host: 'An', players: 4, max: 8 };
    game.peers.joined(room, 'p1', [
      { id: 'p2', name: 'An', character },
      { id: 'p3', name: 'Bình', character },
      { id: 'p4', name: 'Chi', character },
    ]);
    const sit = (id: string, at: Readonly<Vec3>) =>
      game.peers.pose(id, {
        scene: 'simlab-hub',
        x: at[0],
        y: 0,
        z: at[2],
        yaw: 0,
        speed: 0,
        rest: 'sit',
        restAt: [at[0], at[1], at[2], 0],
      });
    sit('p2', MIDDLE);
    before(game, MIDDLE);
    tap(game, 'interact');
    expect(across(game.state.player.rest!.at, MIDDLE)).toBeGreaterThan(0.5); // beside them
    tap(game, 'interact');
    run(game, RISE_S + 0.1);
    sit('p3', END);
    sit('p4', OTHER_END);
    before(game, MIDDLE);
    const action = game.interaction.primaryAction(BENCH)!;
    expect(game.interaction.blockedReason(BENCH, action)).toBe('Someone is already there.');
    tap(game, 'interact');
    expect(game.state.player.rest).toBeNull();
    expect(blocked).toContain('Someone is already there.');
    // One gets up and walks off: a place is free again.
    game.peers.pose('p4', { scene: 'simlab-hub', x: 0, y: 0, z: -3, yaw: 0, speed: 0 });
    tap(game, 'interact');
    expect(across(game.state.player.rest!.at, OTHER_END)).toBeLessThan(1e-3);
  });

  it('lies on the teacher’s bed, falls asleep, and a hit wakes them with a start', async () => {
    const { game, changes } = await scene('teacher-room');
    placePlayer(game, [1.95, 0, -0.4]);
    lookAt(game, [1.95, 0.4, 0.8]);
    game.update(H);
    expect(game.interaction.perform('teacher-room/bed', 'rest')).toBe(true);
    expect(game.state.player.rest?.kind).toBe('lie');
    expect(game.state.player.pitch).toBeGreaterThan(1); // looking up at the ceiling
    run(game, FALL_ASLEEP_S + 0.2);
    expect(game.state.player.rest?.asleep).toBe(true);
    // Nothing is taken in hand meanwhile: E gets up, nothing else.
    expect(game.interaction.perform('teacher-room/bed', 'rest')).toBe(true); // refused inside
    game.events.publish('PlayerHit', { entityId: 'x', speed: 4 });
    expect(game.state.player.rest).toBeNull();
    expect(changes.at(-1)).toEqual({ kind: null, asleep: false, jolted: true });
    expect(game.state.player.rising?.t).toBeCloseTo(0.3, 6); // a start: part way up at once
  });
});

describe('placeTaken', () => {
  const offsets: Record<string, Vec3> = { hub: [0, 0, 0], lab: [10, 0, 0] };
  const offsetOf = (id: string) => offsets[id] ?? null;

  it('counts a person of the world seated or sitting down near the place, in their scene’s frame', () => {
    const person = { sceneId: 'hub', x: 1, z: 2, sit: 1 };
    expect(placeTaken(1, 2, [person], [], offsetOf)).toBe(true);
    expect(placeTaken(1 + TAKEN_M + 0.01, 2, [person], [], offsetOf)).toBe(false);
    expect(placeTaken(1, 2, [{ ...person, sit: 0 }], [], offsetOf)).toBe(false); // standing by
    expect(placeTaken(1, 2, [{ ...person, sit: 0.3 }], [], offsetOf)).toBe(true); // on the way down
    expect(placeTaken(11, 2, [{ ...person, sceneId: 'lab' }], [], offsetOf)).toBe(true);
    expect(placeTaken(1, 2, [{ ...person, sceneId: 'gone' }], [], offsetOf)).toBe(false);
  });

  it('counts another player seated or lying there, never one standing there', () => {
    const restAt = [1, 0.45, 2, 0] as const;
    const seated = { sceneId: 'lab', target: { rest: 'sit' as const, restAt } };
    expect(placeTaken(11, 2, [], [seated], offsetOf)).toBe(true);
    expect(placeTaken(1, 2, [], [seated], offsetOf)).toBe(false); // the lab is 10 m along
    const lying = { sceneId: 'lab', target: { rest: 'asleep' as const, restAt } };
    expect(placeTaken(11, 2, [], [lying], offsetOf)).toBe(true);
    const standing = { sceneId: 'lab', target: { rest: null, restAt } };
    expect(placeTaken(11, 2, [], [standing], offsetOf)).toBe(false);
    expect(placeTaken(11, 2, [], [{ sceneId: null, target: null }], offsetOf)).toBe(false);
  });
});

describe('being hit', () => {
  it('a ball thrown up comes down on the player standing under it: hit once', async () => {
    const { game } = await scene('physics-lab');
    const hits: GameEvents['PlayerHit'][] = [];
    game.events.subscribe('PlayerHit', (e) => hits.push(e));
    run(game, 1);
    const ball = game.world.entity('physics-lab/steel-ball')!;
    // Facing the teacher's bench, the ball 4.5 m ahead (as it was from the middle of the old
    // floor), looking straight up.
    placePlayer(game, [-3.134, 0, 4.526], Math.PI, 1.45);
    expect(game.interaction.grab(ball)).toBe(true);
    run(game, 0.4);
    game.input.press('throw');
    game.update(H);
    game.input.release('throw');
    // The hold cannot point straight up: it flies up and on, coming down ~2.5 m ahead. Someone
    // standing there (the thrower, stepped under it) is hit as it comes down.
    run(game, 0.6);
    expect(hits).toHaveLength(0); // rising, from the hand: no hit
    placePlayer(game, [-2.874, 0, 6.976], Math.PI, 1.4);
    run(game, 2);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.speed).toBeGreaterThan(1.5);
  });
});
