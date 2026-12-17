import { describe, expect, it } from 'vitest';
import { bootTestGame, placePlayer } from '../game/testing';
import { HandInput } from './handInput';
import type { HandPlay } from './net/simlabHost';

const H = 1 / 60;
const STILL: HandPlay = { walk: 0, run: false, turn: 0, lookX: 0, lookY: 0, fall: 0, uses: 0 };

async function setup() {
  let now: HandPlay | null = STILL;
  let told = '';
  let panel = false;
  // Registered as main.ts does: hands read after the player has moved would be read in vain.
  const { game } = await bootTestGame({
    platformSystems: (g) => [
      new HandInput(
        g,
        () => panel,
        (shows) => {
          told = shows;
          return now;
        },
      ),
    ],
  });
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 30; i++) game.update(H);
  placePlayer(game, [-1, 0, 0], 0, 0);
  const frames = (n: number, play: Partial<HandPlay> | null, dt = H) => {
    now = play && { ...STILL, ...play };
    for (let i = 0; i < n; i++) game.update(dt);
  };
  const openPanel = (open: boolean) => {
    panel = open;
  };
  return { game, frames, openPanel, told: () => told };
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

  it('the view follows an open hand as fast at 30 frames a second as at 120', async () => {
    const after = async (fps: number) => {
      const { game, frames } = await setup();
      frames(1, {});
      frames(fps / 10, { lookX: 0.5 }, 1 / fps);
      return game.state.player.yaw;
    };
    const [slow, fast] = [await after(30), await after(120)];
    expect(slow).toBeLessThan(-0.5);
    expect(Math.abs(slow - fast)).toBeLessThan(0.15);
  });

  it('an open hand draws the view along, once', async () => {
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
    const { game, frames } = await setup();
    let presses = 0;
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      if (game.input.wasPressed('interact')) presses++;
      update(dt);
    };
    frames(10, { uses: 0 });
    frames(10, { uses: 1 });
    expect(presses).toBe(1);
    expect(game.input.isHeld('interact')).toBe(false);
    frames(10, { uses: 2 });
    expect(presses).toBe(2);
  });

  it('a panel that has the mouse: the player stands still until it closes', async () => {
    const { game, frames, openPanel } = await setup();
    frames(10, { walk: 1, run: true });
    openPanel(true);
    frames(1, { walk: 1, run: true, uses: 1 });
    expect([game.input.stickY, game.input.isHeld('run')]).toEqual([0, false]);
    openPanel(false);
    frames(1, { walk: 1, uses: 1 });
    expect([game.input.stickY, game.input.isHeld('interact')]).toEqual([-1, false]);
  });

  it('SimLab is told while the game does not show what the hands do', async () => {
    const { game, frames, openPanel, told } = await setup();
    const after = (change: () => void) => {
      change();
      frames(1, {});
      return told();
    };
    expect(after(() => undefined)).toBe('world');
    expect(
      after(() => {
        openPanel(true);
      }),
    ).toBe('panel');
    expect(
      after(() => {
        openPanel(false);
      }),
    ).toBe('world');
    expect(
      after(() => {
        game.pause();
      }),
    ).toBe('menu');
    expect(
      after(() => {
        game.resume();
      }),
    ).toBe('world');
  });

  it.each([1, 2] as const)(
    'a bench looked down at: an arm let down takes back what was seen (%i×)',
    async (x) => {
      const { game, frames } = await setup();
      const { player } = game.state;
      game.setControl('lookSensitivity', x);
      for (const from of [0, -0.8, -1.2]) {
        player.pitch = from;
        frames(1, {});
        for (let k = 1; k <= 20; k++) frames(3, { lookY: 0.04 * k, fall: 0.04 * k });
        expect(player.pitch).toBeLessThan(-0.9);
        frames(40, {});
        expect(player.pitch).toBeCloseTo(from, 1);
      }
    },
  );

  it('drawn past straight down, and the arm has rested: up begins at once', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    player.pitch = -1.2;
    frames(1, {});
    frames(30, { lookY: 0.6, fall: 0.6 });
    frames(30, { lookY: 0.6 });
    frames(40, { lookY: 0.3 });
    expect(player.pitch).toBeCloseTo(-1.45 + 0.3 * 1.2, 1);
  });

  it('run held by a key goes on when the hand stops running', async () => {
    const { game, frames } = await setup();
    game.input.press('run');
    frames(5, { walk: 1, run: true });
    frames(5, { walk: 1 });
    expect(game.input.isHeld('run')).toBe(true);
    game.input.release('run');
    frames(5, { walk: 1, run: true });
    expect(game.input.isHeld('run')).toBe(true);
    frames(5, { walk: 1 });
    expect(game.input.isHeld('run')).toBe(false);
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
