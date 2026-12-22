import { beforeEach, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { GameEvents } from '../../game/GameEvents';
import { bootTestGame, placePlayer } from '../../game/testing';
import { entityFromPlacement } from '../../world/World';
import { ItemDefinitionSchema } from '../item';
import { stopDistance } from './sprintStop';
import { BRACE_S, FALL_S } from './stumble';

// Rapier stores positions as 32-bit floats, so positions are compared to ~1e-4 m.
const run = (game: Game, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) game.update(dt);
};

describe('PlayerSystem', () => {
  let game: Game;

  beforeEach(async () => {
    ({ game } = await bootTestGame());
  });

  it('does not move the player outside of play', () => {
    game.input.press('moveForward');
    run(game, 1);
    expect(game.state.player.position).toEqual([0, 0, 0]);
  });

  it('walks forward at the configured speed and runs faster', async () => {
    await game.newGame('researcher-male');
    game.input.press('moveForward');
    run(game, 1);
    expect(game.state.player.position[2]).toBeCloseTo(1 - 2.2, 3);
    expect(game.state.player.position[1]).toBeCloseTo(0, 2); // feet stay on the floor (± 5 mm)
    game.input.release('moveForward');

    placePlayer(game, [0, 0, 2]);
    game.input.press('moveForward');
    game.input.press('run');
    run(game, 0.5);
    expect(game.state.player.position[2]).toBeCloseTo(2 - 4.5 * 0.5, 3);
  });

  it('runs by itself with auto-run (the default on a first visit); Shift walks', async () => {
    const auto = (await bootTestGame({ defaultRunMode: null })).game;
    expect(auto.controls.runMode).toBe('auto');
    await auto.newGame('researcher-male');
    auto.input.press('moveForward');
    run(auto, 0.5);
    expect(auto.state.player.position[2]).toBeCloseTo(1 - 4.5 * 0.5, 3); // the run speed
    auto.input.release('moveForward');
    run(auto, 2); // braking from the run

    placePlayer(auto, [0, 0, 2]);
    auto.input.press('moveForward');
    auto.input.press('run'); // Shift: walking
    run(auto, 1);
    expect(auto.state.player.position[2]).toBeCloseTo(2 - 2.2, 3);
    auto.input.release('moveForward');
    auto.input.release('run');

    auto.setControl('runMode', 'hold'); // the old way: walking unless Shift is held
    placePlayer(auto, [0, 0, 2]);
    auto.input.press('moveForward');
    run(auto, 1);
    expect(auto.state.player.position[2]).toBeCloseTo(2 - 2.2, 3);
    auto.dispose();
  });

  it('moves relative to where the player looks', async () => {
    await game.newGame('researcher-male');
    placePlayer(game, [0, 0, 0], Math.PI / 2); // facing -X
    game.input.press('moveForward');
    run(game, 0.5);
    const [x, , z] = game.state.player.position;
    expect(x).toBeCloseTo(-1.1, 3);
    expect(z).toBeCloseTo(0, 3);
  });

  it('stops at walls (capsule radius + skin) and slides along them', async () => {
    await game.newGame('researcher-male');
    placePlayer(game, [0, 0, 0], -Math.PI / 2); // facing +X, towards the east wall at x = 3
    game.input.press('moveForward');
    run(game, 3);
    expect(game.state.player.position[0]).toBeCloseTo(3 - 0.3 - 0.01, 3);

    game.input.press('moveLeft'); // still pushing into the wall while strafing along it
    // Every 1/60 s step slides the full 2.2/√2 m/s along the wall, except that Rapier's character
    // controller can drop the slide of one step entirely (its snap-to-ground and normal nudge
    // against a wall it touches: measured on walls with and without doorways, docs/physics.md).
    // Which step it drops follows the wall collider's exact size, so this test allows one such step
    // and nothing in between: no slowing down, no catching on the wall.
    const step = 2.2 / Math.SQRT2 / 60;
    let dropped = 0;
    for (let i = 0; i < 30; i++) {
      const before = game.state.player.position[2];
      game.update(1 / 60);
      const moved = before - game.state.player.position[2];
      if (Math.abs(moved - step) < 1e-3) continue;
      expect(Math.abs(moved)).toBeLessThan(1e-3);
      dropped++;
    }
    expect(dropped).toBeLessThanOrEqual(1);
    const [x, y, z] = game.state.player.position;
    expect(z).toBeCloseTo(-step * (30 - dropped), 2);
    expect(x).toBeCloseTo(2.69, 3);
    expect(y).toBeCloseTo(0, 2);
  });

  it('applies mouse look with clamped pitch', async () => {
    await game.newGame('researcher-male');
    game.input.addLook(100, 10_000);
    game.update(0.016);
    expect(game.state.player.yaw).toBeCloseTo(-0.25, 9);
    expect(game.state.player.pitch).toBeCloseTo(-1.45, 9);
  });

  it('let go at a walk stops at once; let go at a run brakes over a few steps', async () => {
    await game.newGame('researcher-male');
    placePlayer(game, [0, 0, 2]);
    run(game, 0.2);
    game.input.press('moveForward');
    run(game, 0.3);
    game.input.release('moveForward');
    run(game, 1 / 60); // the frame the keys are let go
    const walked = game.state.player.position[2];
    run(game, 0.5);
    expect(game.state.player.position[2]).toBeCloseTo(walked, 6); // as before: no coasting

    placePlayer(game, [0, 0, 2.5]);
    run(game, 0.2);
    game.input.press('moveForward');
    game.input.press('run');
    run(game, 0.4);
    game.input.release('moveForward');
    game.input.release('run');
    const released = game.state.player.position[2];
    run(game, 0.2);
    const early = released - game.state.player.position[2];
    run(game, 1);
    const slid = released - game.state.player.position[2];
    expect(early).toBeGreaterThan(0.4); // still going after the keys
    expect(slid).toBeCloseTo(stopDistance(4.5), 1);
    run(game, 0.5);
    expect(released - game.state.player.position[2]).toBeCloseTo(slid, 6); // and stopped
  });

  it('running into a desk braces on it with both hands, then stands; walking only stops', async () => {
    await game.newGame('researcher-male');
    const stumbled: GameEvents['PlayerStumbled'][] = [];
    game.events.subscribe('PlayerStumbled', (e) => stumbled.push(e));
    // Facing −z, the preparation room's desk ahead (its front at z = −2.2), clear of its chair.
    placePlayer(game, [1.65, 0, 0]);
    run(game, 0.2);
    game.input.press('moveForward');
    run(game, 1.5);
    expect(stumbled).toEqual([]); // walked into it: stopped as ever
    expect(game.state.player.stumble ?? null).toBeNull();
    const stopped = game.state.player.position[2];
    expect(stopped).toBeCloseTo(-2.2 + 0.31, 2);

    placePlayer(game, [1.65, 0, 0]);
    run(game, 0.2);
    game.input.press('run');
    run(game, 0.8);
    expect(stumbled).toHaveLength(1);
    expect(stumbled[0]?.kind).toBe('brace');
    expect(stumbled[0]?.entityId).toBe('preparation-room/desk');
    expect(game.state.player.stumble?.kind).toBe('brace');
    // Drawn only: the capsule stands at the desk where physics stopped it, the view as it was.
    expect(game.state.player.position[2]).toBeCloseTo(stopped, 2);
    expect(game.state.player.pitch).toBe(0);
    run(game, BRACE_S);
    expect(game.state.player.stumble ?? null).toBeNull();
    // Still pressing on into it: a run started against it is no new impact.
    run(game, 1);
    expect(stumbled).toHaveLength(1);
  });

  it('a slip at a run falls, slides a little, gets up; at a walk the object is only pushed', async () => {
    await game.newGame('researcher-male');
    const stumbled: GameEvents['PlayerStumbled'][] = [];
    game.events.subscribe('PlayerStumbled', (e) => stumbled.push(e));
    placePlayer(game, [0, 0, 2.5]);
    run(game, 0.2);
    game.input.press('moveForward');
    run(game, 0.2);
    game.events.publish('PlayerSteppedOn', { entityId: 'preparation-room/ball', speed: 2.2 });
    run(game, 1 / 60);
    expect(stumbled).toEqual([]);
    // Carrying a light ball as it runs.
    const ball = entityFromPlacement(
      'preparation-room',
      { id: 'carried', item: 'ball', position: [0, 1, 2], rotationY: 0, params: {} },
      ItemDefinitionSchema.parse({
        id: 'ball',
        displayName: 'Ball',
        category: 'equipment',
        physical: { massKg: 0.1, body: 'dynamic' },
        interactions: ['grab'],
        visual: { shape: 'sphere', size: [0.05, 0.05, 0.05], color: '#cccccc' },
      }),
    );
    game.world.spawn(ball);
    expect(game.interaction.grab(ball)).toBe(true);
    game.input.press('run');
    run(game, 0.2);
    game.events.publish('PlayerSteppedOn', { entityId: 'preparation-room/ball', speed: 4.5 });
    expect(stumbled).toEqual([]); // from inside the physics step: noted, acted on at the next update
    run(game, 1 / 60);
    expect(stumbled).toHaveLength(1);
    expect(stumbled[0]?.kind).toBe('fall');
    expect(stumbled[0]?.entityId).toBe('preparation-room/ball');
    expect(stumbled[0]?.speed).toBe(4.5);
    expect(stumbled[0]?.facing).toBeCloseTo(0, 6); // the way it ran (−z)
    // The hand opened: the ball flies on the way it ran (and up), out of the hand.
    expect(game.interaction.heldId).toBeNull();
    run(game, 1 / 60);
    expect(game.physics.body(ball.id)?.speed).toBeGreaterThan(2);
    const at = game.state.player.position[2];
    run(game, 1);
    const slid = at - game.state.player.position[2];
    expect(slid).toBeGreaterThan(0.2); // slid on a little, braking hard
    expect(slid).toBeLessThan(0.7);
    expect(game.state.player.stumble?.kind).toBe('fall'); // still down, though the keys are held
    run(game, FALL_S);
    expect(game.state.player.stumble ?? null).toBeNull();
    // Up again, the keys still held: running on.
    const up = game.state.player.position[2];
    run(game, 0.1);
    expect(up - game.state.player.position[2]).toBeGreaterThan(0.3);
  });

  it('publishes PlayerEnteredRoom when the room changes', async () => {
    const entered: GameEvents['PlayerEnteredRoom'][] = [];
    game.events.subscribe('PlayerEnteredRoom', (e) => entered.push(e));
    await game.newGame('researcher-male');
    game.update(0.016);
    game.update(0.016);
    expect(entered).toEqual([{ roomId: 'preparation-room', previousRoomId: null }]);
  });
});
