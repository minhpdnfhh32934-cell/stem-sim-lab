import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { basesAsBefore, walk } from '../../game/stockTesting';
import { bootTestGame, placePlayer } from '../../game/testing';
import { ARM_SCALE, twoHandSeatedAt, twoHandSeconds } from './twoHand';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The owner's reference case (2026-12-08): the ball loaded into the projectile launcher with both
// hands — one steadies the launcher, the other seats the ball in the barrel; passed across first
// when it is in the hand on the wrong side. Played through the real game (physics carries the ball).

const H = 1 / 60;
const LAB = 'physics-lab';
const LAUNCHER = `${LAB}/launcher`;
const BALL = `${LAB}/ball-1`;
const CART: Vec3 = [-2.1, 0, 3.25];
/** The launcher stands on the floor at (0.75, 8), its barrel towards +x: south of it, facing north. */
const SOUTH: Vec3 = [0.75, 0, 9.3];
const NORTH: Vec3 = [0.75, 0, 6.7];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
const act = (game: Game, id: string, action: string) => game.interaction.perform(id, action);
/** The action playing now (read again after each frame: it may have ended). */
const playingNow = (game: Game) => game.actions.current;

async function holdingBall(at: Vec3, yaw: number) {
  const { game } = await bootTestGame({ content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  basesAsBefore(game);
  await game.scenes.load(LAB);
  frames(game, 1);
  placePlayer(game, CART);
  expect(act(game, BALL, 'grab')).toBe(true);
  frames(game, 0.5);
  // Carried round the launcher's west side to `at` (a jump would leave the ball behind).
  walk(game, [[-0.55, 0, 6.7], ...(at[2] > 8 ? [[-0.55, 0, 9.3] as Vec3] : []), at]);
  placePlayer(game, at, yaw);
  frames(game, 1); // the ball in the hand, at the hold point
  expect(game.interaction.heldId).toBe(BALL);
  return game;
}

/** E on the launcher: the player steps up to it with the ball, then the hands plan from there. */
function load(game: Game) {
  expect(act(game, LAUNCHER, 'load')).toBe(true);
  for (let i = 0; i < 240 && !game.actions.current?.twoHand; i++) game.update(H);
  return game.actions.current;
}

describe('loading the launcher with both hands', () => {
  it('one hand steadies, the other seats the ball; nothing jumps; loaded only once seated', async () => {
    const game = await holdingBall(SOUTH, 0);
    const playing = load(game);
    const two = playing?.twoHand;
    expect(playing?.sequence.id).toBe('load');
    expect(two).toBeTruthy();
    if (!playing || !two) return;
    expect(playing.t).toBeLessThan(2 * H); // its clock waited for the step up
    // Stepped up within an arm's reach of it.
    const [lx, , lz] = game.world.entity(LAUNCHER)!.pose.position;
    const [px, , pz] = game.state.player.position;
    expect(Math.hypot(lx - px, lz - pz)).toBeLessThan(0.75);
    expect(two.plan.steady).toBe(-two.plan.insert);
    expect(playing.seconds).toBeCloseTo(twoHandSeconds('insert', two.plan.swap, ARM_SCALE), 9);
    // Not loaded at once: the ball is still in the hand.
    expect(game.entityStates.get(LAUNCHER, 'loaded') ?? '').toBe('');
    expect(game.interaction.heldId).toBe(BALL);

    const seatedAt = twoHandSeatedAt('insert', two.plan.swap, ARM_SCALE);
    const ball = () => game.world.entity(BALL)!.pose.position;
    let last: Vec3 = [...ball()];
    let worst = 0;
    let off = 0;
    let loadedAt = -1;
    let steadied = false;
    for (let i = 0; i < 400 && game.actions.current; i++) {
      game.update(H);
      const now = ball();
      const step = Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2]);
      worst = Math.max(worst, step);
      // On the hands' path: physics keeps the ball within a few cm of where the hand has it.
      if (game.interaction.heldId === BALL) {
        const o = two.points.object;
        off = Math.max(off, Math.hypot(now[0] - o[0], now[1] - o[1], now[2] - o[2]));
      }
      last = [...now];
      const t = playingNow(game)?.t ?? Infinity; // (ended this frame: none)
      if (two.sample.phase === 'act' && two.sample.steady.grip > 0.85) steadied = true;
      if (loadedAt < 0 && game.entityStates.get(LAUNCHER, 'loaded') === BALL) loadedAt = t;
    }
    expect(game.actions.current).toBeNull();
    expect(steadied).toBe(true);
    // Loaded as it was seated (the frame it got there), not when E was pressed.
    expect(loadedAt).toBeGreaterThanOrEqual(seatedAt - 1e-9);
    expect(loadedAt).toBeLessThan(seatedAt + 2 * H);
    expect(game.interaction.heldId).toBeNull();
    // Carried by physics along the hands' path: never more than 6 cm in a frame (3.6 m/s), and
    // in the launcher where it was put (its launch point).
    expect(worst).toBeLessThan(0.06);
    expect(off).toBeLessThan(0.03);
    const seat = game.stations.launchPoint(LAUNCHER, game.world.entity(BALL)!, [0, 0, 0])!;
    const p = ball();
    expect(Math.hypot(p[0] - seat[0], p[1] - seat[1], p[2] - seat[2])).toBeLessThan(1e-6);
    game.dispose();
  });

  it('the seated ball is fired from the launch point: each run’s range is the theory’s, to 3 decimals', async () => {
    // e2e/measurement.spec (projectile): 8 m/s at 45° from h = 0.59 m, g 9.81. R = 7.06850… is a
    // few µm over 7.0685, so a start a hair off the launch point (or a launch height a few µm off)
    // would read 7.068.
    const vy = 8 * Math.sin(Math.PI / 4);
    const range = (vy * (vy + Math.sqrt(vy * vy + 2 * 9.81 * 0.59))) / 9.81;
    const WEST: Vec3 = [-0.55, 0, 8]; // the e2e's `atLoad`: behind the launcher, along its barrel
    // At the test's 60 fps, and at a software renderer's few frames a second.
    for (const dt of [H, 0.2]) {
      const game = await holdingBall(SOUTH, 0);
      // The launcher where it rests: neither hand, nor the ball carried in, nor a run moves it.
      const launcher = game.world.entity(LAUNCHER)!.pose;
      const rest = [...launcher.position, ...launcher.rotation];
      const unmoved = () => {
        const now = [...launcher.position, ...launcher.rotation];
        expect(Math.max(...now.map((v, k) => Math.abs(v - (rest[k] ?? NaN))))).toBeLessThan(1e-6);
      };
      for (const [n, id] of [BALL, `${LAB}/ball-2`].entries()) {
        if (n > 0) {
          // The next run's ball from the cart (no RESET by hand: loading it starts the next run).
          placePlayer(game, CART);
          frames(game, 0.2);
          expect(act(game, id, 'grab')).toBe(true);
          frames(game, 0.5);
          walk(game, [[-0.55, 0, 6.7], WEST]);
          placePlayer(game, WEST, -Math.PI / 2);
          frames(game, 1);
        }
        expect(load(game)?.twoHand).toBeTruthy();
        for (let i = 0; i < 8 / dt && game.actions.current; i++) game.update(dt);
        expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(id);
        const ball = game.world.entity(id)!;
        const seat = game.stations.launchPoint(LAUNCHER, ball, [0, 0, 0])!;
        const p = ball.pose.position;
        expect(Math.hypot(p[0] - seat[0], p[1] - seat[1], p[2] - seat[2])).toBeLessThan(1e-6);
        unmoved();
        expect(act(game, LAUNCHER, 'trigger')).toBe(true);
        const station = game.stations.view(LAUNCHER);
        if (station?.kind !== 'launcher') throw new Error('not a launcher');
        const run = station.session.run!;
        expect(run.inputs.height).toBe(0.59);
        for (let i = 0; i < 4 / dt && station.session.state === 'running'; i++) game.update(dt);
        expect(station.session.state).toBe('completed');
        expect(run.results?.range).toBeCloseTo(range, 9);
        expect(run.results?.range?.toFixed(3)).toBe(range.toFixed(3));
        unmoved();
      }
      game.dispose();
    }
  });

  it('the hand on the barrel’s side loads: facing the other way, the ball is passed across first', async () => {
    const plans: { insert: number; swap: boolean }[] = [];
    for (const [at, yaw] of [
      [SOUTH, 0],
      [NORTH, Math.PI],
    ] as const) {
      const game = await holdingBall(at, yaw);
      const two = load(game)?.twoHand;
      expect(two).toBeTruthy();
      if (!two) return;
      plans.push({ insert: two.plan.insert, swap: two.plan.swap });
      if (two.plan.swap) {
        // The hands meet: the ball is in both a moment, then in the left one.
        let both = false;
        for (let i = 0; i < 60 && two.sample.phase === 'pass'; i++) {
          game.update(H);
          if (two.sample.insert.grip > 0.8 && two.sample.steady.grip > 0.8) both = true;
        }
        expect(both).toBe(true);
        expect(two.sample.transfer).toBe(1);
      }
      frames(game, 3);
      expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(BALL);
      game.dispose();
    }
    // The ball is in the right hand: one way round it loads with it, the other way round it is
    // passed to the left hand first.
    expect(plans.map((p) => p.swap).sort()).toEqual([false, true]);
    expect(plans.find((p) => p.swap)?.insert).toBe(-1);
    expect(plans.find((p) => !p.swap)?.insert).toBe(1);
  });
});
