import { describe, expect, it } from 'vitest';
import type { Game } from '../game/Game';
import { bootTestGame, flush, placePlayer, untilIdle } from '../game/testing';

// Where players got stuck in the real game (2026-12-29): in a door still sliding open, and at the
// front of the wardrobe. Real scenes, real Rapier.

const H = 1 / 60;

const frames = (game: Game, count: number) => {
  for (let i = 0; i < count; i++) game.update(H);
};

function walk(game: Game, way: 'moveForward' | 'moveBack', count: number) {
  game.input.press(way);
  frames(game, count);
  game.input.release(way);
  frames(game, 10);
}

async function start(sceneId: string): Promise<Game> {
  const { game } = await bootTestGame();
  await game.newGame('researcher-male');
  await game.scenes.load(sceneId);
  frames(game, 2);
  return game;
}

describe('walking into a door that is still sliding open', () => {
  // The leaf carried whoever touched it along with it into its pocket: held W then met the wall.
  // From arm's length, a step back and a walk away; W held 0 to 0.7 s after E.
  it.each([0, 0.15, 0.3, 0.45, 0.7])('goes through, W held %s s after E', async (delay) => {
    const game = await start('simlab-hub');
    const door = game.world.entity('simlab-hub/door-physics')!;
    const [x, , z] = door.pose.position;
    const stuck: string[] = [];
    for (const [back, aside] of [
      [0.35, 0],
      [0.35, 0.12],
      [0.65, -0.12],
      [0.65, -0.3],
      [1.35, 0],
      [1.35, 0.3],
    ] as const) {
      placePlayer(game, [x - back, 0, z + aside], -Math.PI / 2);
      frames(game, 10);
      expect(game.doors.state(door.id)).toBe('closed');
      expect(game.interaction.perform(door.id, 'travel')).toBe(true);
      untilIdle(game);
      await flush(); // the corridor behind it is attached
      frames(game, 1);
      expect(game.doors.state(door.id)).toBe('opening');
      frames(game, Math.round(delay / H));
      walk(game, 'moveForward', 150);
      const at = game.state.player.position;
      if (at[0] < x + 0.7) stuck.push(`${back}/${aside}: ${at[0].toFixed(2)}, ${at[2].toFixed(2)}`);
      await game.scenes.load('simlab-hub'); // the door shut again
      frames(game, 2);
    }
    expect(stuck).toEqual([]);
    game.dispose();
  });
});

describe('walking at a door, looking a little past its middle', () => {
  // E, then W held: the player slid along the leaf not open yet and past the doorway, to the wall.
  // [back from the door, aside of its middle, looking this far aside of it 1.5 m ahead].
  const RUNNING = [
    [1.3, 0, 0.1],
    [1.3, 0.36, -0.15],
    [1.3, -0.36, 0.3],
    [0.5, -0.12, 0.42],
    [0.8, 0, -0.4],
    [1.1, 0, 0.5],
  ];
  // From close by at a walk: they stopped dead at the edge of the open doorway instead.
  const WALKING = [
    [0.45, 0, -1],
    [0.45, 0.2, -1.13],
    [0.45, 0.2, -1.47],
    [0.45, 0.4, -0.93],
    [0.45, 0.4, -1.27],
  ];
  it.each([
    ['the hub', 'simlab-hub', 'simlab-hub/door-physics', 1, 'run', RUNNING],
    ['the corridor', 'physics-lab', 'physics-lab/door-hub', -1, 'run', RUNNING],
    ['the corridor, close by', 'physics-lab', 'physics-lab/door-hub', -1, 'walk', WALKING],
  ] as const)(
    'waits before it and goes through, from %s',
    async (_from, sceneId, doorId, way, pace, starts) => {
      const game = await start(sceneId);
      const door = game.world.entity(doorId)!;
      const [x, , z] = door.pose.position;
      const missed: string[] = [];
      for (const [back = 0, aside = 0, look = 0] of starts) {
        placePlayer(game, [x - back * way, 0, z + aside], Math.atan2(-1.5 * way, aside - look));
        frames(game, 10);
        expect(game.interaction.perform(door.id, 'travel')).toBe(true);
        if (pace === 'run') game.input.press('run'); // the pace of the game's default setting
        game.input.press('moveForward'); // at once: against the leaf while the way is made ready
        untilIdle(game);
        await flush(); // what is behind it is attached
        walk(game, 'moveForward', 150);
        game.input.release('run');
        const at = game.state.player.position;
        if ((at[0] - x) * way < 0.7) {
          missed.push(`${back}/${aside}/${look}: ${at[0].toFixed(2)}, ${at[2].toFixed(2)}`);
        }
        await game.scenes.load(sceneId); // the door shut again
        frames(game, 2);
      }
      expect(missed).toEqual([]);
      game.dispose();
    },
  );
});

describe('walking at a leaf half open', () => {
  // Its edge is passed sideways: held off that way as before a shut leaf, the player was led up to
  // 0.22 m into it (21 of 210 walks, 2026-12-30). [aside of its middle, looking this far aside (rad)].
  it('stops at its edge or goes round it, never into it', async () => {
    const game = await start('simlab-hub');
    const door = game.world.entity('simlab-hub/door-physics')!;
    const [x, , z] = door.pose.position;
    const [width, , depth] = door.item.visual.size;
    const { radius } = game.config.player;
    game.events.publish('DoorChanged', { doorIds: [door.id, door.id], state: 'opening' });
    game.physics.setDoorOpening(door.id, 0.5);
    frames(game, 2);
    const middle = z - door.item.door!.travel / 2; // it slides towards −z
    for (const [aside = 0, look = 0] of [
      [-0.36, -0.8],
      [-0.18, -0.8],
      [0.12, 0],
      [0.06, -0.15],
      [0.3, 0.4],
    ]) {
      placePlayer(game, [x - 0.6, 0, z + aside], -Math.PI / 2 + look);
      frames(game, 3);
      game.input.press('moveForward');
      let nearest = Infinity;
      for (let i = 0; i < 50; i++) {
        game.update(H);
        const at = game.state.player.position;
        const front = Math.abs(at[0] - x) - depth / 2;
        const side = Math.abs(at[2] - middle) - width / 2;
        nearest = Math.min(nearest, Math.hypot(Math.max(front, 0), Math.max(side, 0)));
      }
      game.input.release('moveForward');
      expect(nearest, `${aside}, ${look}`).toBeGreaterThan(radius - 0.005);
      expect(nearest, `${aside}, ${look}`).toBeLessThan(radius + 0.03); // they did reach it
    }
    game.dispose();
  });
});

describe('stepping back from what the player walked against', () => {
  it('leaves the wardrobe’s front from wherever they reached it', async () => {
    const game = await start('preparation-room');
    const stuck: string[] = [];
    for (let i = 0; i < 48; i++) {
      placePlayer(
        game,
        [-1.3 - (i % 7) * 0.011, 0, -0.55 - 0.05 * (i % 14) - (i % 5) * 0.003],
        Math.atan2(1.45, 0.7 * (i % 3)),
      );
      frames(game, 6);
      walk(game, 'moveForward', 30);
      const [x, , z] = game.state.player.position;
      walk(game, 'moveBack', 24);
      const at = game.state.player.position;
      const moved = Math.hypot(at[0] - x, at[2] - z);
      if (moved < 0.5) stuck.push(`${x.toFixed(3)}, ${z.toFixed(3)}: ${moved.toFixed(3)} m`);
    }
    expect(stuck).toEqual([]);
    game.dispose();
  });

  it('stands still against it while the player walks into it', async () => {
    const game = await start('preparation-room');
    placePlayer(game, [-1.6, 0, -1.2], Math.PI / 2);
    game.input.press('moveForward');
    frames(game, 60);
    const [x, y, z] = game.state.player.position;
    let most = 0;
    for (let i = 0; i < 120; i++) {
      game.update(H);
      const at = game.state.player.position;
      most = Math.max(most, Math.abs(at[0] - x), Math.abs(at[1] - y), Math.abs(at[2] - z));
    }
    game.input.release('moveForward');
    expect(most).toBeLessThan(1e-4);
    game.dispose();
  });

  it('stops at the edge of a screen on the wall, not inside it', async () => {
    const game = await start('physics-lab');
    const screen = game.world.entity('phys-optics/wall-screen')!;
    const [width, , depth] = screen.item.visual.size;
    const [x, , z] = screen.pose.position;
    const [, turn, , w] = screen.pose.rotation;
    const facing = 2 * Math.atan2(turn, w);
    const out = [Math.sin(facing), Math.cos(facing)] as const;
    const along = [out[1], -out[0]] as const;
    const radius = game.config.player.radius;
    for (const degrees of [14, 24]) {
      // At the wall beside it, walking at the wall and by this little towards the screen.
      const a = (degrees * Math.PI) / 180;
      const off = depth / 2 + 0.33;
      const aside = -(width / 2 + 0.6);
      placePlayer(
        game,
        [x + out[0] * off + along[0] * aside, 0, z + out[1] * off + along[1] * aside],
        Math.atan2(
          out[0] * Math.cos(a) - along[0] * Math.sin(a),
          out[1] * Math.cos(a) - along[1] * Math.sin(a),
        ),
      );
      frames(game, 6);
      game.input.press('moveForward');
      let nearest = Infinity;
      for (let i = 0; i < 600; i++) {
        game.update(H);
        const at = game.state.player.position;
        const front = (at[0] - x) * out[0] + (at[2] - z) * out[1] - depth / 2;
        const side = Math.abs((at[0] - x) * along[0] + (at[2] - z) * along[1]) - width / 2;
        nearest = Math.min(nearest, Math.hypot(Math.max(front, 0), Math.max(side, 0)));
      }
      game.input.release('moveForward');
      frames(game, 10);
      expect(nearest, `${degrees}°`).toBeGreaterThan(radius - 0.005);
      expect(nearest, `${degrees}°`).toBeLessThan(radius + 0.03); // they did reach it
    }
    game.dispose();
  });

  it('goes along it without a shake when they walk at it aslant', async () => {
    const game = await start('preparation-room');
    for (const degrees of [5, 12, 22, 30]) {
      placePlayer(game, [-1.6, 0, -1.55], Math.PI / 2 + (degrees * Math.PI) / 180);
      game.input.press('moveForward');
      frames(game, 34);
      const from = game.state.player.position[2];
      let [x] = game.state.player.position;
      let across = 0;
      for (let i = 0; i < 20; i++) {
        game.update(H);
        const at = game.state.player.position[0];
        across = Math.max(across, Math.abs(at - x));
        x = at;
      }
      game.input.release('moveForward');
      frames(game, 10);
      expect(across, `${degrees}°`).toBeLessThan(1e-3);
      expect(game.state.player.position[2] - from, `${degrees}°`).toBeGreaterThan(0.04);
    }
    game.dispose();
  });
});
