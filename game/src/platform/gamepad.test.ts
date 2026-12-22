import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../game/testing';
import { GamepadInput, stickScale, type PadState } from './gamepad';

const H = 1 / 60;
const pad = (axes: number[], down: number[] = []): PadState => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
});

async function setup() {
  let now: PadState | null = null;
  let panel = false;
  // Registered as main.ts does: a pad read after the player has moved would be read in vain.
  const { game } = await bootTestGame({
    platformSystems: (g) => [
      new GamepadInput(
        g,
        () => panel,
        () => [null, now],
      ),
    ],
  });
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 30; i++) game.update(H);
  const frame = (state: PadState | null) => {
    now = state;
    game.update(H);
  };
  const openPanel = (open: boolean) => {
    panel = open;
  };
  return { game, frame, openPanel };
}

describe('gamepad', () => {
  it('a stick: nothing in its dead zone, then as far as it is pushed, 1 at the edge', () => {
    expect(stickScale(0.1, 0.1)).toBe(0);
    expect(stickScale(1, 0)).toBe(1);
    expect(0.59 * stickScale(0.59, 0)).toBeCloseTo(0.5, 2);
  });

  it('the left stick walks as far as pushed; let go, the player stops', async () => {
    const { game, frame } = await setup();
    placePlayer(game, [-1, 0, 0], 0, 0);
    const half = game.state.player.position[2];
    for (let i = 0; i < 60; i++) frame(pad([0, -0.59, 0, 0])); // half way up: forward (−z)
    const walkedHalf = half - game.state.player.position[2];
    const full = game.state.player.position[2];
    for (let i = 0; i < 60; i++) frame(pad([0, -1, 0, 0]));
    const walkedFull = full - game.state.player.position[2];
    expect(walkedHalf).toBeGreaterThan(0.3);
    expect(walkedFull / walkedHalf).toBeGreaterThan(1.6); // about twice as fast
    frame(pad([0, 0, 0, 0]));
    expect([game.input.stickX, game.input.stickY]).toEqual([0, 0]);
  });

  it('the right stick looks, scaled by the look sensitivity', async () => {
    const { game, frame } = await setup();
    const turn = () => {
      const before = game.state.player.yaw;
      for (let i = 0; i < 30; i++) frame(pad([0, 0, 1, 0]));
      frame(pad([0, 0, 0, 0]));
      return before - game.state.player.yaw;
    };
    const normal = turn();
    expect(normal).toBeCloseTo(2.6 * 0.5, 1); // 2.6 rad/s for half a second, to the right
    game.setControl('lookSensitivity', 2);
    expect(turn()).toBeCloseTo(2 * normal, 2);
  });

  it('buttons hold their actions; LB and the pressed stick both run; Start pauses', async () => {
    const { game, frame } = await setup();
    const presses: boolean[] = [];
    frame(pad([0, 0, 0, 0], [4, 10]));
    presses.push(game.input.isHeld('run'));
    frame(pad([0, 0, 0, 0], [10]));
    presses.push(game.input.isHeld('run'));
    frame(pad([0, 0, 0, 0]));
    presses.push(game.input.isHeld('run'));
    expect(presses).toEqual([true, true, false]);
    frame(pad([0, 0, 0, 0], [9]));
    expect(game.state.session.paused).toBe(true);
    frame(pad([0, 0, 0, 0]));
    frame(pad([0, 0, 0, 0], [9]));
    expect(game.state.session.paused).toBe(false);
  });

  it('a button pressed is seen by the game, once', async () => {
    const { game, frame } = await setup();
    let seen = 0;
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      if (game.input.wasPressed('interact')) seen++;
      update(dt);
    };
    for (let i = 0; i < 5; i++) frame(pad([0, 0, 0, 0], [0]));
    expect(seen).toBe(1);
  });

  it('paused, or with a panel open, the pad does nothing in the world, nor once it is over', async () => {
    const { game, frame, openPanel } = await setup();
    let seen = 0;
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      if (game.input.wasPressed('interact')) seen++;
      update(dt);
    };
    const stands = () => {
      const { yaw } = game.state.player;
      const position = [...game.state.player.position];
      const { selected } = game.inventory;
      frame(pad([0, 0, 0, 0]));
      for (let i = 0; i < 5; i++) frame(pad([0, -1, 1, 0], [0, 4, 15]));
      expect([seen, game.input.stickY, game.input.isHeld('run')]).toEqual([0, 0, false]);
      expect([yaw, ...position]).toEqual([game.state.player.yaw, ...game.state.player.position]);
      expect(game.inventory.selected).toBe(selected);
    };
    frame(pad([0, -1, 1, 0], [9])); // Start with both sticks pushed
    expect(game.state.session.paused).toBe(true);
    stands();
    game.resume();
    frame(pad([0, 0, 0, 0], [0])); // A still down from before
    expect(seen).toBe(0);
    frame(pad([0, -1, 0, 0])); // walking as the panel opens
    openPanel(true);
    stands();
    openPanel(false);
    frame(pad([0, 0, 0, 0]));
    frame(pad([0, 0, 0, 0], [0]));
    expect(seen).toBe(1);
  });

  it('the d-pad closes the Explain view it opened, once, and not while paused', async () => {
    const { game, frame, openPanel } = await setup();
    const press = (...down: number[]) => frame(pad([0, 0, 0, 0], down));
    const station = [...game.world.allEntities()].find(
      (e) => game.stations.view(e.id)?.definition.explain,
    );
    game.explain.open(station?.id ?? '');
    openPanel(true);
    press(9); // Start: paused
    press(13);
    expect(game.explain.current).not.toBeNull();
    press(9);
    for (let i = 0; i < 5; i++) press(13);
    expect(game.explain.current).toBeNull();
  });

  it('the button that opened a piece’s 3D window closes it, and opens it again', async () => {
    const { game, frame, openPanel } = await setup();
    const press = (...down: number[]) => {
      frame(pad([0, 0, 0, 0], down));
      openPanel(game.inspect.current !== null);
    };
    const piece = [...game.world.allEntities()].find((e) => typeof e.params.piece === 'string');
    game.inspect.open(piece?.id ?? '');
    openPanel(true);
    expect(game.inspect.current).toBe(piece?.id);
    press(0); // A: nothing in the world
    expect(game.inspect.current).not.toBeNull();
    for (const button of [11, 1]) {
      game.inspect.open(piece?.id ?? '');
      openPanel(true);
      for (let i = 0; i < 3; i++) press(button);
      expect(game.inspect.current).toBeNull();
      press();
    }
  });

  it('a button held since before a pause stays out of it, whatever another button does', async () => {
    const { game, frame } = await setup();
    const runs = (...down: number[]) => {
      frame(pad([0, 0, 0, 0], down));
      return game.input.isHeld('run');
    };
    expect(runs(4)).toBe(true);
    game.pause();
    expect(runs(4)).toBe(false);
    game.resume();
    expect(runs(4)).toBe(false);
    expect(runs(4, 10)).toBe(true); // the stick pressed in runs too
    expect(runs(4)).toBe(false);
    runs();
    expect(runs(4)).toBe(true);
    expect(runs(4, 10)).toBe(true);
    expect(runs(10)).toBe(true);
  });

  it('a turn in radians (the gyroscope) turns the view as far, once', async () => {
    const { game } = await setup();
    const { yaw, pitch } = game.state.player;
    game.input.turnYaw = 0.2;
    game.input.turnPitch = -0.1;
    game.update(H);
    expect(game.state.player.yaw - yaw).toBeCloseTo(0.2, 6);
    expect(game.state.player.pitch - pitch).toBeCloseTo(-0.1, 6);
    game.update(H);
    expect(game.state.player.yaw - yaw).toBeCloseTo(0.2, 6); // used up
  });

  it('the pad unplugged: nothing it held stays held', async () => {
    const { game, frame } = await setup();
    frame(pad([0, -1, 0, 0], [5]));
    expect(game.input.isHeld('pour')).toBe(true);
    frame(null);
    expect(game.input.isHeld('pour')).toBe(false);
    expect([game.input.stickX, game.input.stickY]).toEqual([0, 0]);
  });

  // N11, 2026-12-14: registered via Game.boot platformSystems (the real app path), gamepad-input
  // must run before player so right-stick look and button edges are consumed before input.endFrame()
  // clears them at the end of the frame — without disturbing mouse look.
  it('turns the view when registered in platformSystems and driven only by game.update()', async () => {
    let now: PadState | null = null;
    const { game } = await bootTestGame({
      platformSystems: (g) => [
        new GamepadInput(
          g,
          () => false,
          () => [now],
        ),
      ],
    });

    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 10; i++) game.update(H);

    // Hold right stick full right for 0.5 s (30 frames): yaw turns ~1.3 rad (was 0.000 rad).
    const beforePad = game.state.player.yaw;
    now = pad([0, 0, 1, 0]);
    for (let i = 0; i < 30; i++) game.update(H);
    const padTurn = beforePad - game.state.player.yaw;
    expect(padTurn).toBeCloseTo(2.6 * 0.5, 1);

    // Release stick and verify mouse look (addLook between frames) still turns yaw as before.
    now = pad([0, 0, 0, 0]);
    game.update(H);
    const beforeMouse = game.state.player.yaw;
    game.input.addLook(100, 0);
    game.update(H);
    const expectedMouse = 100 * game.config.input.mouseSensitivity;
    expect(beforeMouse - game.state.player.yaw).toBeCloseTo(expectedMouse, 6);

    game.dispose();
  });
});
