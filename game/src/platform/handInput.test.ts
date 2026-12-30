import { describe, expect, it } from 'vitest';
import { bootTestGame, lookAt, placePlayer } from '../game/testing';
import { HandInput } from './handInput';
import { STILL } from './handPlayTesting';
import type { HandPlay } from './net/simlabHost';

const H = 1 / 60;

async function setup() {
  let now: HandPlay | null = STILL;
  let readings = 0;
  let told = '';
  let panel = false;
  let stops = 0;
  const inputs: HandInput[] = [];
  // Registered as main.ts does: hands read after the player has moved would be read in vain.
  const { game } = await bootTestGame({
    platformSystems: (g) => {
      const play = (shows: string) => {
        told = shows;
        return now;
      };
      const simlab = { play, watch: () => undefined, stop: () => stops++ };
      inputs.push(
        new HandInput(
          g,
          () => panel,
          () => simlab,
        ),
      );
      return inputs;
    },
  });
  await game.newGame('researcher-male');
  await game.scenes.load('physics-lab');
  for (let i = 0; i < 30; i++) game.update(H);
  placePlayer(game, [-1, 0, 0], 0, 0);
  const frames = (n: number, play: Partial<HandPlay> | null, dt = H) => {
    if (!play) now = null;
    else {
      const next = { ...STILL, ...play };
      now = {
        ...next,
        n: ++readings,
        world: inputs[0]?.world() ?? null,
        usesByHand: play.usesByHand ?? [next.uses, 0],
      };
    }
    for (let i = 0; i < n; i++) game.update(dt);
  };
  const openPanel = (open: boolean) => {
    panel = open;
  };
  return {
    game,
    frames,
    openPanel,
    told: () => told,
    stops: () => stops,
    world: () => inputs[0]?.world(),
  };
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
    expect([game.input.stickX, game.input.stickY, game.input.handRun]).toEqual([0, 0, false]);
  });

  it('walks and runs as fast whichever way the run key works', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    const speeds = (['hold', 'auto'] as const).map((mode) => {
      game.setControl('runMode', mode);
      return ([{ walk: 1 }, { walk: 1, run: true }, { walk: -1 }] as const).map((play) => {
        placePlayer(game, [-1, 0, 0], 0, 0);
        frames(30, play);
        const [, , from] = player.position;
        frames(30, play);
        const moved = from - player.position[2];
        frames(30, {});
        return moved;
      });
    });
    const [walk = 0, run = 0, back = 0] = speeds[0] ?? [];
    expect(run).toBeGreaterThan(walk * 1.3);
    expect(back).toBeLessThan(0);
    for (const [i, moved] of (speeds[1] ?? []).entries()) {
      expect(moved).toBeCloseTo(speeds[0]?.[i] ?? 0, 3);
    }
    expect(game.input.handRun).toBe(false);
  });

  it('turn right while walking, and the view comes back to level', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    player.pitch = -0.6;
    frames(60, { walk: 1, turn: 1 });
    expect(player.yaw).toBeCloseTo(-1.6, 1);
    expect(Math.abs(player.pitch)).toBeLessThan(0.2);
  });

  it('turn on the spot: the view turns, the player stays where it stood', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    const [x, z] = [player.position[0], player.position[2]];
    frames(60, { walk: 0, turn: -0.75 });
    expect(player.yaw).toBeCloseTo(1.2, 1); // to the left
    expect(Math.hypot(player.position[0] - x, player.position[2] - z)).toBeLessThan(0.01);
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

  it('what another person asked for and the game has not read yet is not done', async () => {
    const { game, frames } = await setup();
    const done: string[] = [];
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      for (const action of ['interact', 'jump', 'throw'] as const) {
        if (game.input.wasPressed(action)) done.push(action);
      }
      update(dt);
    };
    frames(10, { walk: 1 });
    const { yaw } = game.state.player;
    const counts = { uses: 1, opened: [1, 0], jumps: 1, throws: 1, items: 1, lookX: 0.5 } as const;
    const { selected } = game.inventory;
    frames(30, { ...counts, person: 2 });
    expect(done).toEqual([]);
    expect(game.input.stickY).toBe(0);
    expect(game.inventory.selected).toBe(selected);
    expect(game.state.player.yaw).toBeCloseTo(yaw, 5);
    // From there on this person's own commands count.
    frames(10, { ...counts, uses: 2, person: 2 });
    expect(done).toEqual(['interact']);
  });

  /** The steel ball on its bench, taken by the first fist. */
  async function holding(owner: 0 | 1 = 0) {
    const { game, frames } = await setup();
    frames(120, {}); // the ball settles
    const ball = 'phys-kinematics/steel-ball';
    const released: string[] = [];
    game.events.subscribe('ObjectReleased', ({ reason }) => released.push(reason));
    placePlayer(game, [-3, 0, -3.8]);
    lookAt(game, [-3, 0.94, -4.6]);
    frames(1, {});
    frames(2, { uses: 1, usesByHand: owner === 0 ? [1, 0] : [0, 1] });
    expect(game.interaction.heldId).toBe(ball);
    return { game, frames, released, held: () => game.interaction.heldId === ball };
  }

  it('a fist that took a thing throws it when it swings forward', async () => {
    const { frames, released, held } = await holding();
    frames(20, { uses: 1 });
    expect(held()).toBe(true);
    frames(2, { uses: 1, throws: 1 });
    expect(released).toEqual(['throw']);
  });

  it('closed on a thing held, a fist puts it down when it opens, not before it can swing', async () => {
    const { frames, released, held } = await holding();
    frames(20, { uses: 1, opened: [1, 0] });
    frames(30, { uses: 2, opened: [1, 0] });
    expect(held()).toBe(true);
    frames(2, { uses: 2, opened: [2, 0] });
    expect(held()).toBe(false);
    expect(released).toHaveLength(1);
    expect(released).not.toContain('throw');
  });

  it('a second fist that swings sideways steps through the hotbar and keeps what is held', async () => {
    const { game, frames, released, held } = await holding();
    const from = game.inventory.selected;
    frames(20, { uses: 2 });
    frames(2, { uses: 2, items: 1 });
    expect(game.inventory.selected).toBe(from + 1);
    frames(2, { uses: 2, items: 0 });
    expect(game.inventory.selected).toBe(from);
    frames(20, { uses: 2 });
    expect([held(), released]).toEqual([true, []]);
  });

  it('the hand that took a thing may open while the other is a fist: nothing is put down', async () => {
    const { frames, held } = await holding();
    frames(10, { uses: 2, usesByHand: [1, 1], closed: [false, true] });
    frames(10, { uses: 2, usesByHand: [1, 1], opened: [1, 0], closed: [false, true] });
    expect(held()).toBe(true);
    frames(2, { uses: 2, usesByHand: [1, 1], opened: [1, 1], closed: [false, false] });
    expect(held()).toBe(false);
  });

  it.each([10, 20, 30])(
    'a held item waits for the opening of its own hand (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding();
      const ticks = Math.round(60 / hz);

      frames(ticks * 2, {
        uses: 2,
        usesByHand: [1, 1],
      }); // slot 1 starts a new fist two readings before slot 0 closes
      frames(ticks, {
        uses: 3,
        usesByHand: [2, 1],
      });
      frames(ticks, {
        uses: 3,
        usesByHand: [2, 1],
        opened: [2, 0],
      });
      expect(held()).toBe(true);
      frames(ticks, {
        uses: 3,
        usesByHand: [2, 1],
        opened: [2, 1],
      });

      expect(held()).toBe(false);
    },
  );

  it.each([10, 20, 30])(
    'the other hand may put down an item after its owner is lost (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding(1);
      const ticks = Math.round(60 / hz);
      frames(ticks * 2, {
        uses: 2,
        usesByHand: [0, 2],
        closed: [false, true],
      });
      expect(held()).toBe(true);

      frames(hz * 2 * ticks, {
        uses: 2,
        usesByHand: [0, 2],
        closed: [false, false],
      }); // slot 1 has been unseen beyond SAME_WALK
      frames(ticks, {
        uses: 2,
        usesByHand: [0, 2],
        opened: [1, 0],
        closed: [false, false],
      }); // slot 0 opens

      expect(held()).toBe(false);
    },
  );

  it.each([10, 20, 30])(
    'an opening of the other hand before the owner was lost does not count later (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding(1);
      const ticks = Math.round(60 / hz);
      frames(ticks * 2, { uses: 2, usesByHand: [0, 2], closed: [false, true] });
      // Slot 0 opens while slot 1 still holds its fist: not slot 1's opening, nothing is put down.
      frames(ticks, { uses: 2, usesByHand: [0, 2], opened: [1, 0], closed: [false, true] });
      expect(held()).toBe(true);
      // Slot 1 is then lost beyond SAME_WALK: that earlier opening must not drop the item now.
      frames(hz * 2 * ticks, {
        uses: 2,
        usesByHand: [0, 2],
        opened: [1, 0],
        closed: [false, false],
      });
      expect(held()).toBe(true);
      // A new opening of slot 0 after the loss puts it down.
      frames(ticks, { uses: 2, usesByHand: [0, 2], opened: [2, 0], closed: [false, false] });
      expect(held()).toBe(false);
    },
  );

  it.each([10, 20, 30])(
    'an owner seen again with its fist closed holds the item again (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding(1);
      const ticks = Math.round(60 / hz);
      frames(ticks * 2, { uses: 2, usesByHand: [0, 2], closed: [false, true] });
      frames(hz * 2 * ticks, { uses: 2, usesByHand: [0, 2], closed: [false, false] }); // slot 1 lost
      frames(ticks * 3, { uses: 2, usesByHand: [0, 2], closed: [false, true] }); // back, still closed
      frames(ticks, { uses: 2, usesByHand: [0, 2], opened: [1, 0], closed: [false, true] });
      expect(held()).toBe(true);
      frames(ticks, { uses: 2, usesByHand: [0, 2], opened: [1, 2], closed: [false, false] });
      expect(held()).toBe(false);
    },
  );

  it.each([7, 10, 25])(
    'a hand gone before the game read its fist: the other one puts the item down (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding(1);
      const ticks = Math.round(60 / hz);
      const gone = { uses: 2, usesByHand: [1, 1] } as const;
      frames(ticks * 3, { ...gone, closed: [false, false], opened: [0, 1] });
      expect(held()).toBe(true);
      frames(ticks * 3, { uses: 3, usesByHand: [1, 2], closed: [false, true], opened: [0, 1] });
      expect(held()).toBe(true);
      frames(ticks, { uses: 3, usesByHand: [1, 2], closed: [false, false], opened: [0, 2] });
      expect(held()).toBe(false);
    },
  );

  it.each([7, 10, 25])(
    'a swing cancels the putting down: the hand that took the item may open (%i readings a second)',
    async (hz) => {
      const { frames, held } = await holding(1);
      const ticks = Math.round(60 / hz);
      const both = { uses: 2, usesByHand: [1, 1], items: 1 } as const;
      frames(ticks * 3, { ...both, items: 0, closed: [true, true] });
      frames(ticks * 3, { ...both, closed: [true, true] });
      // Opened after a swing it is not told to have opened (`HandPlay.opened`).
      frames(ticks * 3, { ...both, closed: [false, true] });
      frames(ticks * 3, { ...both, closed: [false, false], opened: [0, 1] });
      expect(held()).toBe(true);
    },
  );

  it('does not let go of what the mouse or a key holds down', async () => {
    const { game, frames } = await holding();
    game.input.press('jump');
    frames(1, { uses: 1 });
    frames(3, { uses: 1, jumps: 1 });
    expect(game.input.isHeld('jump')).toBe(true);
  });

  it('a key pressed right after the hand’s own press is a press of its own, and stays held', async () => {
    const { game, frames } = await setup();
    frames(1, {});
    frames(1, { jumps: 1 });
    game.input.press('jump'); // the keyboard, before the next frame
    expect(game.input.wasPressed('jump')).toBe(true);
    frames(3, { jumps: 1 });
    expect(game.input.isHeld('jump')).toBe(true);
  });

  it('a fist swung up jumps once; swung forward with empty hands, it clicks nothing', async () => {
    const { game, frames } = await setup();
    const pressed: string[] = [];
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      for (const action of ['jump', 'throw'] as const)
        if (game.input.wasPressed(action)) pressed.push(action);
      update(dt);
    };
    frames(10, {});
    const from = game.inventory.selected;
    frames(10, { uses: 1, jumps: 1, items: 2 }); // both hands at once, two steps
    expect(game.inventory.selected).toBe(from + 2);
    expect(game.input.isHeld('jump')).toBe(false);
    frames(10, { uses: 1, jumps: 1, items: 2, throws: 1 });
    expect(pressed).toEqual(['jump']);
  });

  it('a panel that has the mouse: the player stands still until it closes', async () => {
    const { game, frames, openPanel } = await setup();
    frames(10, { walk: 1, run: true });
    openPanel(true);
    frames(1, { walk: 1, run: true });
    expect([game.input.stickY, game.input.handRun]).toEqual([0, false]);
    openPanel(false);
    frames(1, {}); // A sign held over the panel is not a new world command.
    expect(game.input.stickY).toBe(0);
    frames(1, { walk: 1 }); // A sign made after it closes may walk.
    expect([game.input.stickY, game.input.isHeld('interact')]).toEqual([-1, false]);
  });

  it('a fist closed over a panel cannot become use when it closes between game frames', async () => {
    const { game, frames, openPanel } = await setup();
    const presses: string[] = [];
    const update = game.interaction.update.bind(game.interaction);
    game.interaction.update = (dt) => {
      if (game.input.wasPressed('interact')) presses.push('interact');
      update(dt);
    };

    frames(1, { uses: 0 });
    openPanel(true);
    frames(1, { uses: 0 });
    openPanel(false);
    frames(1, { uses: 1 }); // the fist closed after the last panel frame
    expect(presses).toEqual([]);
    frames(1, { uses: 2 }); // a new fist made in the world still works
    expect(presses).toEqual(['interact']);
  });

  it.each([10, 20, 30])(
    'a fist begun over a panel needs to open before it can press use (%i readings a second)',
    async (hz) => {
      const { game, frames, openPanel } = await setup();
      const presses: string[] = [];
      const update = game.interaction.update.bind(game.interaction);
      game.interaction.update = (dt) => {
        if (game.input.wasPressed('interact')) presses.push('interact');
        update(dt);
      };

      const ticks = Math.round(60 / hz);
      const state = (uses: number, handUse: number): Partial<HandPlay> => ({
        uses,
        usesByHand: [handUse, 0],
      });

      frames(ticks, state(0, 0));
      openPanel(true);
      frames(ticks, state(0, 0));
      frames(ticks, state(0, 0));
      expect(presses).toEqual([]);

      openPanel(false);
      frames(1, state(0, 0)); // the game is shown again before the next camera reading
      for (let i = 0; i < hz; i++) {
        if (i % 5 === 4)
          frames(ticks, null); // one missed reading in five
        else if (i % 7 === 6)
          frames(ticks, state(0, 0)); // one misread in seven
        else frames(ticks, state(0, 0));
      }
      expect(presses).toEqual([]);

      for (let i = 0; i < Math.ceil(hz * 0.3) + 2; i++) frames(ticks, state(1, 0));
      for (let i = 0; i < Math.ceil(hz * 0.3) + 2; i++) frames(ticks, state(2, 1));
      expect(presses).toEqual(['interact']);
    },
  );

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

  it('the world shown is another one in each scene and after all that covered it, and none meanwhile', async () => {
    const { game, openPanel, world } = await setup();
    const seen = [world()];
    const next = () => {
      const now = world();
      expect(world()).toBe(now); // asked again, it is the same one
      expect(seen).not.toContain(now);
      seen.push(now);
    };
    for (const [cover, uncover] of [
      [() => openPanel(true), () => openPanel(false)],
      [() => game.pause(), () => game.resume()],
    ] as const) {
      cover();
      expect(world()).toBeNull();
      uncover();
      next();
    }
    const loading = game.scenes.load('physics-lab');
    expect(world()).toBeNull();
    await loading;
    next();
    game.state.session.sceneId = 'simlab-hub'; // through a door
    next();
  });

  it('through a door a key pressed in that frame stays pressed, also with a fist beside it', async () => {
    const { game } = await setup();
    const { input } = game;
    input.press('interact');
    input.release('interact');
    input.tap('interact');
    input.tap('jump');
    input.dropTaps();
    expect([input.wasPressed('interact'), input.wasPressed('jump')]).toEqual([true, false]);
    input.tap('jump');
    input.press('jump');
    input.dropTaps();
    expect(input.wasPressed('jump')).toBe(true);
  });

  it('the camera goes off in the main menu, and stays on from room to room', async () => {
    const { game, stops } = await setup();
    const before = stops();
    await game.scenes.load('simlab-hub');
    expect(stops()).toBe(before);
    await game.scenes.load('main-menu');
    expect(stops()).toBe(before + 1);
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

  it('a run key held meanwhile stays held when the hand stops running or is let down', async () => {
    const { game, frames } = await setup();
    frames(5, { walk: 1, run: true });
    expect(game.input.handRun).toBe(true);
    game.input.press('run'); // a key, or the gamepad's button, after the hand's
    frames(5, { walk: 1 });
    expect([game.input.handRun, game.input.isHeld('run')]).toEqual([false, true]);
    game.setControl('runMode', 'auto');
    frames(5, { walk: 1 });
    expect(game.input.handRun).toBe(true);
    frames(5, {});
    expect([game.input.handRun, game.input.isHeld('run')]).toEqual([false, true]);
  });

  it('paused, the hands do nothing, and nothing is made up for afterwards', async () => {
    const { game, frames } = await setup();
    const { player } = game.state;
    frames(5, { walk: 1, run: true });
    game.pause();
    const { yaw } = player;
    frames(20, { walk: 1, run: true, lookX: 2, uses: 3 });
    expect([game.input.stickY, game.input.handRun]).toEqual([0, false]);
    game.resume();
    frames(30, { lookX: 2, uses: 3 });
    expect(player.yaw).toBeCloseTo(yaw, 5);
    expect(game.input.isHeld('interact')).toBe(false);
  });
});
