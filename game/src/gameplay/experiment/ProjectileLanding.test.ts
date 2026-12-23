import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import type { Game } from '../../game/Game';
import { bootTestGame, flush, lookAt, placePlayer, untilIdle } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { runCsv } from '../../simulation/csv';
import type { LauncherView } from './StationSystem';

// Phase N, D2 (Phú): the launcher is a piece carried and set down anywhere; it fires as before, the
// ball following the model until it meets anything (physics bounces it from there); where it first
// touches the ground a line is drawn from the launcher's foot, with its distance, a red note when it
// met something first or landed at another height, and the run's record flagged.

const H = 1 / 60;
/** Phase N11: the launcher on its pad in Kinematics, its balls on the cart inside the door. */
const ROOM = 'phys-kinematics';
/** Kinematics' east wall (x), along the launch lane. */
const EAST_WALL = 5;
const LAUNCHER = `${ROOM}/launcher`;
const BALL = `${ROOM}/ball-1`;
const R = 0.03; // the projectile ball's radius
const HALF = 0.175; // half the launcher's base height
const MUZZLE: Vec3 = [0.1, 0.62, 0];
const DEG = Math.PI / 180;

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / H); i++) game.update(H);
};
const act = (game: Game, id: string, action: string) => game.interaction.perform(id, action);
const view = (game: Game): LauncherView => {
  const station = game.stations.view(LAUNCHER);
  if (station?.kind !== 'launcher') throw new Error(`${LAUNCHER} is not a launcher station`);
  return station;
};
const ballPose = (game: Game) => game.world.entity(BALL)!.pose.position;

async function lab(storage = new MemorySaveStorage()) {
  const booted = await bootTestGame({ storage });
  await booted.game.newGame('researcher-male');
  await booted.game.scenes.load('physics-lab');
  frames(booted.game, 1); // the balls settle on the cart
  const blocked: string[] = [];
  booted.game.events.subscribe('ActionBlocked', ({ reason }) => blocked.push(reason));
  const notices: string[] = [];
  booted.game.events.subscribe('ExperimentNotice', ({ text }) => notices.push(text));
  return { ...booted, blocked, notices };
}

/**
 * Stands the launcher with its base on height `y` at (x, z), turned `yaw` about +y — moved through
 * the pose driver, as the station puts a ball back (no teleport inside physics) — and lets it settle.
 */
function standLauncher(game: Game, at: Vec3, yaw: number) {
  const launcher = game.world.entity(LAUNCHER)!;
  expect(game.physics.drive(LAUNCHER)).toBe(true);
  const { position, rotation } = launcher.pose;
  position[0] = at[0];
  position[1] = at[1] + HALF;
  position[2] = at[2];
  rotation[0] = 0;
  rotation[1] = Math.sin(yaw / 2);
  rotation[2] = 0;
  rotation[3] = Math.cos(yaw / 2);
  game.physics.stopDriving(LAUNCHER);
  frames(game, 0.5);
}

/** Takes ball-1 from the cart (E) and loads it into the launcher wherever it stands. */
function loadBall(game: Game) {
  placePlayer(game, [1.25, 0, -3.6]); // before the cart
  lookAt(game, [1.25, 0.83, -2.6]);
  game.update(H);
  expect(game.interaction.focused?.id).toBe(BALL);
  untilIdle(game);
  game.input.press('interact');
  game.update(H);
  game.input.release('interact');
  untilIdle(game);
  expect(game.interaction.heldId).toBe(BALL);
  game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: 'load' });
  expect(view(game).loaded).toBe(true);
}

/** Sets v₀ with the launcher's speed knob (Phase N3: its 0.28 m slot spans 1–15 m/s). */
function setVelocity(game: Game, v: number) {
  expect(game.stations.slideByHand(LAUNCHER, 'knob', ((v - 1) / 14) * 0.28)).toBe(true);
  expect(view(game).session.parameters.velocity).toBe(v);
}

/** Runs it to the end of the model's flight and on until the ball is down (or 3 s later). */
function fire(game: Game) {
  expect(act(game, LAUNCHER, 'trigger')).toBe(true); // its cord pulled (Phase N3)
  for (let i = 0; i < 600 && view(game).session.state === 'running'; i++) game.update(H);
  expect(view(game).session.state).toBe('completed');
  for (let i = 0; i < 180 && view(game).landing === null; i++) game.update(H);
}

/** The model's height of the ball's lowest point above the launcher's foot at distance x. */
function pathHeight(x: number, v: number, angle: number, g: number) {
  const c = Math.cos(angle * DEG);
  return MUZZLE[1] - R + x * Math.tan(angle * DEG) - (g * x * x) / (2 * v * v * c * c);
}

const expectClose = (actual: Readonly<Vec3>, expected: Readonly<Vec3>, digits: number) =>
  expect([...actual]).toEqual(expected.map((c): unknown => expect.closeTo(c, digits)));

describe('projectile launcher anywhere (D2)', () => {
  it('fires from wherever it stands and turns: the ball follows the model in that frame', async () => {
    const { game } = await lab();
    const yaw = 20 * DEG; // its +x, the launch direction, turned 20° from the room's +x
    standLauncher(game, [-1, 0, -12], yaw);
    loadBall(game);
    setVelocity(game, 3);
    const v = view(game);
    const direction: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
    expectClose(v.direction, direction, 6); // the body rests turned to float precision
    const dir = v.direction;
    const launcher = game.world.entity(LAUNCHER)!.pose.position;
    const base = launcher[1] - HALF;
    expect(base).toBeCloseTo(0, 3); // on the floor, as physics rests it
    expect(v.base).toBe(base);
    expectClose(
      v.launch,
      [launcher[0] + MUZZLE[0] * dir[0], base + MUZZLE[1], launcher[2] + MUZZLE[0] * dir[2]],
      8, // the body's rotation is a float quaternion, a hair from unit length
    );
    expect(act(game, LAUNCHER, 'trigger')).toBe(true);
    const run = view(game).session.run!;
    expect(run.inputs.height).toBeCloseTo(MUZZLE[1] - R, 12); // above its own foot
    for (let i = 0; i < 600 && view(game).session.state === 'running'; i++) {
      game.update(H);
      const at = ballPose(game);
      const x = run.value('x');
      expect(at[0]).toBeCloseTo(v.launch[0] + dir[0] * x, 9);
      expect(at[1]).toBeCloseTo(base + R + run.value('y'), 9);
      expect(at[2]).toBeCloseTo(v.launch[2] + dir[2] * x, 9);
    }
    expect(view(game).session.state).toBe('completed');
    const range = run.results?.range ?? NaN;
    const landing = view(game).landing!;
    // Line endpoints: from its foot (below the muzzle, on what it stands on) to the landing point,
    // along the launch direction; a clean landing: the model's range, no note, no flag.
    expectClose(landing.from, [v.launch[0], base, v.launch[2]], 12);
    expectClose(landing.to, [v.launch[0] + dir[0] * range, base, v.launch[2] + dir[2] * range], 9);
    expect(landing.distance).toBeCloseTo(range, 9);
    expect(landing.flags).toEqual([]);
    expect(landing.collided).toBe(false);
    expect(landing.heightChanged).toBe(false);
    expect(view(game).followedUntil).toBe(Infinity);
    expect(view(game).session.history.at(-1)?.flags).toEqual([]);
  });

  it('is carried by hand and set down on the floor, then fires from there', async () => {
    const { game, blocked } = await lab();
    placePlayer(game, [2.3, 0, -4]); // beside its pad
    lookAt(game, [3.6, 0.2, -4]);
    game.update(H);
    expect(game.interaction.focused?.id).toBe(LAUNCHER);
    expect(game.interaction.primaryAction(LAUNCHER)?.id).toBe('grab');
    untilIdle(game);
    game.input.press('interact');
    game.update(H);
    game.input.release('interact');
    untilIdle(game);
    expect(game.interaction.heldId).toBe(LAUNCHER);
    // Into the room, set down on the floor where the player looks.
    const spot: Vec3 = [1.5, 0, -7];
    placePlayer(game, [0.1, 0, -7]);
    lookAt(game, spot);
    frames(game, 1); // carried along: it catches up first
    expect(game.interaction.setDown(), blocked.at(-1)).toBe(true);
    frames(game, 1.5);
    expect(game.interaction.heldId).toBeNull();
    const at = game.world.entity(LAUNCHER)!.pose.position;
    expect(Math.hypot(at[0] - spot[0], at[2] - spot[2])).toBeLessThan(0.3);
    expect(at[1] - HALF).toBeCloseTo(0, 2); // standing on the floor
    loadBall(game);
    const v = view(game);
    expect(Math.hypot(v.launch[0] - at[0], v.launch[2] - at[2])).toBeCloseTo(MUZZLE[0], 6);
    expectClose(ballPose(game), v.launch, 9); // loaded at its muzzle, where it stands now
    fire(game);
    const landing = view(game).landing!;
    expect(landing.from[0]).toBeCloseTo(v.launch[0], 9);
    expect(landing.from[2]).toBeCloseTo(v.launch[2], 9);
    expect(landing.distance).toBeCloseTo(view(game).session.run?.results?.range ?? NaN, 9);
    expect(landing.flags).toEqual([]);
  });

  it('a wall in the way: bounced off, landed after it, a red note and the flag on the record', async () => {
    const { game, notices } = await lab();
    standLauncher(game, [2, 0, -12], 0); // 3 m from the east wall (x 5), a 7 m shot at it
    loadBall(game);
    expect(act(game, LAUNCHER, 'trigger')).toBe(true);
    const run = view(game).session.run!;
    const launchX = view(game).launch[0];
    const base = view(game).base;
    // The frame it meets the wall: it leaves the model's path there, on that path.
    let left: Vec3 | null = null;
    for (let i = 0; i < 600 && !left; i++) {
      game.update(H);
      if (view(game).followedUntil !== Infinity) left = [...ballPose(game)];
    }
    expect(left).not.toBeNull();
    const [x, y] = left!;
    expect(x).toBeCloseTo(EAST_WALL - R, 2); // touching the wall
    expect(y - base - R).toBeCloseTo(pathHeight(x - launchX, 8, 45, 9.81), 3);
    expect(view(game).followedUntil).toBeLessThan(run.results?.['flight-time'] ?? Infinity);
    expect(game.physics.stats().driven).toBe(0); // physics bounces it from here
    expect(view(game).session.state).toBe('running'); // the model's own flight goes on
    for (let i = 0; i < 600 && view(game).landing === null; i++) game.update(H);
    frames(game, 1.5); // the model's run ends too
    const landing = view(game).landing!;
    expect(landing.collided).toBe(true);
    expect(landing.heightChanged).toBe(false); // back on the floor it was fired over
    expect(landing.flags).toEqual(['collided']);
    expect(landing.to[0]).toBeLessThan(EAST_WALL); // came back off the wall
    expect(landing.to[0]).toBeGreaterThan(launchX);
    expect(landing.to[1]).toBeCloseTo(0, 1);
    expect(landing.distance).toBeCloseTo(
      Math.hypot(...landing.to.map((c, i) => c - (landing.from[i] ?? 0))),
      12,
    );
    expect(landing.distance).toBeLessThan(run.results?.range ?? 0); // measured, as it is
    expect(notices).toContain(
      'The ball met something before it landed: the distance is to where it came down after it.',
    );
    // The model's values are unchanged; its record carries the flag, and so does its CSV.
    expect(view(game).session.state).toBe('completed');
    const record = view(game).session.history.at(-1)!;
    expect(record.flags).toEqual(['collided']);
    expect(record.results?.range).toBe(run.results?.range);
    const csv = runCsv(record);
    expect(csv).toContain('# Flags: collided');
    expect(csv).toContain('# Flag collided: the ball met something before it landed');
  });

  it('from a bench: it lands on the floor below, another height — a red note and the flag', async () => {
    const { game, notices } = await lab();
    standLauncher(game, [-2.7, 0.9, -4.75], 0); // on Kinematics' demonstration bench (top 0.9 m), its east end near
    loadBall(game);
    expect(view(game).base).toBeCloseTo(0.9, 3); // aimed as the ball went in
    setVelocity(game, 4);
    fire(game);
    const v = view(game);
    const landing = v.landing!;
    expect(landing.collided).toBe(false);
    expect(landing.heightChanged).toBe(true);
    expect(landing.flags).toEqual(['height']);
    expect(landing.from).toEqual([v.launch[0], v.base, v.launch[2]]);
    expect(landing.to[1]).toBeCloseTo(0, 1); // on the floor
    // The true distance between them, the drop included; beyond the model's level-ground range.
    const horizontal = Math.hypot(landing.to[0] - landing.from[0], landing.to[2] - landing.from[2]);
    expect(landing.distance).toBeCloseTo(Math.hypot(horizontal, landing.to[1] - v.base), 12);
    expect(horizontal).toBeGreaterThan(v.session.run?.results?.range ?? Infinity);
    expect(notices).toContain(
      'The ball landed at another height than the launcher stands at: the model’s range is for level ground.',
    );
    expect(v.session.history.at(-1)?.flags).toEqual(['height']);
  });

  it('is not picked up loaded or while its ball flies; RESET forgets the landing', async () => {
    const { game, blocked } = await lab();
    loadBall(game);
    expect(act(game, LAUNCHER, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('Take the ball out of the launcher first.');
    expect(act(game, LAUNCHER, 'trigger')).toBe(true);
    frames(game, 0.3);
    expect(act(game, LAUNCHER, 'grab')).toBe(false);
    expect(blocked.at(-1)).toBe('Wait until the run has finished.');
    frames(game, 3);
    expect(view(game).landing).not.toBeNull();
    // The station's RESET (a scene left, another player's): by hand the next ball loaded is it.
    game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: 'reset' });
    expect(view(game).landing).toBeNull();
    expect(view(game).followedUntil).toBe(Infinity);
  });

  it('Continue: the launcher stands where it was left, and fires from there', async () => {
    const storage = new MemorySaveStorage();
    const { game } = await lab(storage);
    standLauncher(game, [0, 0, -10], 10 * DEG);
    const left = [...game.world.entity(LAUNCHER)!.pose.position];
    expect(game.save()?.ok).toBe(true);
    game.dispose();

    const { game: again } = await bootTestGame({ storage });
    expect((await again.continueGame()).ok).toBe(true);
    await flush();
    frames(again, 0.5);
    const at = again.world.entity(LAUNCHER)!.pose.position;
    expect(at[0]).toBeCloseTo(left[0] ?? NaN, 3);
    expect(at[2]).toBeCloseTo(left[2] ?? NaN, 3);
    expect(at[1]).toBeCloseTo(left[1] ?? NaN, 3);
    const v = view(again);
    expectClose(v.direction, [Math.cos(10 * DEG), 0, -Math.sin(10 * DEG)], 6);
  });
});
