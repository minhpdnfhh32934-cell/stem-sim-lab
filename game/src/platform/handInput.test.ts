import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../game/testing';
import { HandInput } from './handInput';
import type { HandPlay } from './net/simlabHost';

const H = 1 / 60;
const STILL: HandPlay = { walk: 0, run: false, turn: 0, lookX: 0, lookY: 0, uses: 0 };

async function setup() {
  const { game } = await bootTestGame();
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 30; i++) game.update(H);
  placePlayer(game, [-1, 0, 0], 0, 0);
  let now: HandPlay | null = STILL;
  const hands = new HandInput(game, () => now);
  const frames = (n: number, play: Partial<HandPlay> | null) => {
    now = play && { ...STILL, ...play };
    for (let i = 0; i < n; i++) {
      hands.update(H);
      game.update(H);
    }
  };
  return { game, hands, frames };
}

describe('hands before the camera', () => {
  it('walk, run and step back; a hand taken away stops the player', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    const moved = (n: number, play: Partial<HandPlay> | null) => {
      const before = player.position[2];
      frames(n, play);
      return before - player.position[2];
    };
    const walked = moved(40, { walk: 1 });
    expect(walked).toBeGreaterThan(0.3);
    expect(moved(30, { walk: -1 })).toBeLessThan(-0.2);
    expect(moved(40, { walk: 1, run: true })).toBeGreaterThan(walked * 1.3);
    frames(1, null);
    expect([game.input.stickX, game.input.stickY, game.input.isHeld('run')]).toEqual([0, 0, false]);
  });

  it('turn right while walking, and the view comes back to level', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    player.pitch = -0.6;
    frames(60, { walk: 1, turn: 1 });
    expect(player.yaw).toBeCloseTo(-1.6, 1);
    expect(Math.abs(player.pitch)).toBeLessThan(0.2);
  });

  it('an open hand draws the view along, once, whatever the frame rate', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    frames(1, {});
    frames(60, { lookX: 0.5, lookY: 0.25 });
    expect(player.yaw).toBeCloseTo(-1, 1); // to the right
    expect(player.pitch).toBeCloseTo(-0.3, 1); // down
    const { yaw } = player;
    frames(30, { lookX: 0.5, lookY: 0.25 });
    expect(player.yaw).toBeCloseTo(yaw, 3);
  });

  it('each fist presses "use" once', async () => {
    const { game, hands, frames } = await setup();
    let presses = 0;
    const press = game.input.press.bind(game.input);
    game.input.press = (action) => {
      if (action === 'interact') presses++;
      press(action);
    };
    frames(10, { uses: 0 });
    frames(10, { uses: 1 });
    expect(presses).toBe(1);
    expect(game.input.isHeld('interact')).toBe(false);
    frames(10, { uses: 2 });
    expect(presses).toBe(2);
    hands.dispose();
  });

  it('paused, the hands do nothing, and nothing is made up for afterwards', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    frames(5, { walk: 1, run: true });
    game.pause();
    const { yaw } = player;
    frames(20, { walk: 1, run: true, lookX: 2, uses: 3 });
    expect([game.input.stickY, game.input.isHeld('run')]).toEqual([0, false]);
    game.resume();
    frames(30, { lookX: 2, uses: 3 });
    expect(player.yaw).toBeCloseTo(yaw, 5);
    expect(game.input.isHeld('interact')).toBe(false);
  });
});
