import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../core/math';
import { type CircuitBench, circuitBench, POWER_BENCH } from '../../game/circuitBenchTesting';
import type { Game } from '../../game/Game';
import { BOYLE, BOYLE_PIECES, carry, type HandBench } from '../../game/handBenchTesting';
import { basesAsBefore, takeFromShelf, walk } from '../../game/stockTesting';
import { actToEnd, bootTestGame, flush, placePlayer } from '../../game/testing';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import {
  lateralOffset,
  SIDE_DEAD_ZONE_M,
  scaleFor,
  TWO_HAND_PHASES,
  twoHandSeconds,
} from './twoHand';
import { oldPhysicsHall } from '../../game/parkedPhysics';

// The player's fitting, hanging and plugging done with both hands (owner, 2026-12-08), as the
// launcher's load: one hand steadies the apparatus at the socket, the other brings the piece along
// the hands' path and seats it (passed across first when it is in the hand on the wrong side); the
// piece goes on only once it is seated. Played through the real game (physics carries the piece).

const H = 1 / 60;
const LAB = 'physics-lab';
/** Hooke's spring stand in the tall-rig corner (`HookeStation.test`), worked from the south. */
const STAND = 'pendulum-bay/spring';
const SPRING = 'pendulum-bay/spring-k20';
const HANGER = 'pendulum-bay/spring-hanger';
const AT_STAND: Vec3 = [28.1, 0, -10.2];
const FROM_CABINETS: readonly Vec3[] = [
  [21.6, 0, -10.2],
  [21.6, 0, -4],
  [25.9, 0, -2.9],
  [27.2, 0, -6.5],
  [27.75, 0, -9.6],
  AT_STAND,
];

const frames = (game: Game, seconds: number) => {
  for (let i = 0; i < Math.max(1, Math.round(seconds / H)); i++) game.update(H);
};
const mountOf = (game: Game, id: string) => game.entityStates.get(id, 'mount') ?? '';

async function lab(storage = new MemorySaveStorage(), bases = false) {
  const { game } = await bootTestGame({ storage, content: oldPhysicsHall() });
  await game.newGame('researcher-male');
  if (bases) basesAsBefore(game); // the Boyle syringe's base on its bench (`handBenchTesting`)
  await game.scenes.load(LAB);
  frames(game, 1);
  return game;
}

/** A piece of the stand from its shelf, carried to before the stand, in the hand. */
function holding(game: Game, id: string): void {
  takeFromShelf(game, id);
  frames(game, 0.5);
  walk(game, FROM_CABINETS);
  placePlayer(game, AT_STAND);
  frames(game, 0.3);
  expect(game.interaction.heldId).toBe(id);
}

/** E on the stand: the fit is pressed; frames until both hands are at it (after any step up). */
function press(game: Game, target: string, action: string) {
  expect(game.interaction.perform(target, action)).toBe(true);
  for (let i = 0; i < 240 && !game.actions.current?.twoHand; i++) game.update(H);
  const playing = game.actions.current;
  expect(playing?.sequence.id).toBe(action);
  expect(playing?.twoHand).toBeTruthy();
  return playing!;
}

/** Frames until the two-handed timeline is in `phase`. */
function until(game: Game, phase: string): void {
  for (let i = 0; i < 240 && game.actions.current?.twoHand?.sample.phase !== phase; i++) {
    game.update(H);
  }
  expect(game.actions.current?.twoHand?.sample.phase).toBe(phase);
}

/**
 * Plays the action to its end, frame by frame: the phases in order, the piece in the hand and not
 * yet on (`attached` false) until it is seated, on from then; returns the phases seen.
 */
function playThrough(game: Game, piece: string, attached: () => boolean): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 600 && game.actions.current; i++) {
    const two = game.actions.current.twoHand;
    const phase = two?.sample.phase;
    if (phase && seen.at(-1) !== phase) seen.push(phase);
    if (two && !two.sample.seated) {
      expect(attached(), `not on yet in ${phase}`).toBe(false);
      expect(game.interaction.heldId).toBe(piece);
    }
    game.update(H);
  }
  expect(game.actions.current).toBeNull();
  expect(attached()).toBe(true);
  expect(game.interaction.heldId).toBeNull();
  // In the timeline's order (the pass only when the hands swap).
  const order = seen.map((p) => TWO_HAND_PHASES.indexOf(p as never));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(seen.slice(-3)).toEqual(['act', 'release', 'return']);
  return seen;
}

describe('fitting and hanging with both hands', () => {
  it('hangs the spring: the stand steadied, the spring brought up and hung; on only once seated', async () => {
    const game = await lab();
    holding(game, SPRING);
    const playing = press(game, STAND, 'attach');
    const two = playing.twoHand!;
    // The step's own kind (the spring is hung on the hook), at the fit's own quick pace.
    expect(two.kind).toBe('hang');
    expect(two.scale).toBeCloseTo(scaleFor('hang', 1), 12);
    expect(playing.seconds).toBeCloseTo(twoHandSeconds('hang', two.plan.swap, two.scale), 9);
    expect(playing.seconds).toBeLessThanOrEqual(1.0 + 1e-9 + (two.plan.swap ? 0.4 : 0));
    // Its hands: one steadies the stand, the other works the spring.
    expect(two.plan.steady).toBe(-two.plan.insert);
    expect(mountOf(game, SPRING)).toBe('');
    const seen = playThrough(game, SPRING, () => mountOf(game, SPRING) !== '');
    expect(seen).toEqual(expect.arrayContaining(['grip', 'lift', 'rotate', 'align', 'act']));
    expect(seen.at(-1)).toBe('return');
    expect(game.stations.view(STAND)?.session.parameters.stiffness).toBe(20);
  });

  it('passes the spring to the left hand first when the hook is on the left of the stand', async () => {
    const game = await lab();
    holding(game, SPRING);
    // East of the stand, facing west, its hook (south of its middle, towards the room) is on the
    // player's left: the piece (in the right hand) goes across to the left hand.
    walk(game, [
      [28.8, 0, -10.2],
      [28.8, 0, -11.0],
    ]);
    placePlayer(game, [28.8, 0, -11.0], Math.PI / 2);
    frames(game, 0.3);
    const playing = press(game, STAND, 'attach');
    const two = playing.twoHand!;
    const { top, seat } = two.anchors.socket;
    const lateral = lateralOffset(game.state.player.yaw, top, seat);
    expect(lateral).toBeLessThan(-SIDE_DEAD_ZONE_M);
    expect(two.plan).toEqual({ insert: -1, steady: 1, swap: true });
    expect(two.sample.phase).toBe('pass');
    const seen = playThrough(game, SPRING, () => mountOf(game, SPRING) !== '');
    expect(seen[0]).toBe('pass');
  });

  it('fits the syringe into the clamp of the Boyle stand: not hung, as quick, on only once seated', async () => {
    const game = await lab(new MemorySaveStorage(), true);
    const syringe = BOYLE_PIECES.syringe;
    carry(game, BOYLE, syringe);
    placePlayer(game, BOYLE.stand);
    frames(game, 0.1);
    const playing = press(game, BOYLE.station, 'attach');
    const two = playing.twoHand!;
    // The step's own kind: fitted into the clamp, not hung, at the same quick pace as a hang.
    expect(two.kind).not.toBe('hang');
    expect(two.scale).toBeCloseTo(scaleFor(two.kind, 1), 12);
    expect(playing.seconds).toBeCloseTo(twoHandSeconds(two.kind, two.plan.swap, two.scale), 9);
    expect(playing.seconds).toBeLessThanOrEqual(1.0 + 1e-9 + (two.plan.swap ? 0.4 : 0));
    expect(two.plan.steady).toBe(-two.plan.insert);
    expect(mountOf(game, syringe)).toBe('');
    playThrough(game, syringe, () => mountOf(game, syringe) !== '');
  });

  it('given up when the piece is dropped mid-way: nothing half fitted, the fit pressed again works', async () => {
    const game = await lab();
    holding(game, SPRING);
    press(game, STAND, 'attach');
    until(game, 'rotate');
    game.interaction.drop();
    game.update(H);
    expect(game.actions.current).toBeNull();
    frames(game, 1);
    expect(mountOf(game, SPRING)).toBe('');
    expect(game.stations.view(STAND)?.assembled).toEqual(['frame']);
    expect(game.world.entity(SPRING)).toBeDefined(); // fell where it was let go
    // Picked up again and fitted: the apparatus kept nothing of the given-up fit.
    placePlayer(game, AT_STAND);
    frames(game, 0.1);
    expect(actToEnd(game, SPRING, 'grab')).toBe(true);
    for (let i = 0; i < 120 && game.interaction.heldId === null; i++) game.update(H);
    frames(game, 0.3);
    expect(actToEnd(game, STAND, 'attach')).toBe(true);
    expect(mountOf(game, SPRING)).not.toBe('');
  });

  it('given up when the player is moved away mid-way (the piece kept in the hand), and Esc gives it up too', async () => {
    const game = await lab();
    holding(game, SPRING);
    press(game, STAND, 'attach');
    until(game, 'lift');
    placePlayer(game, [27.6, 0, -9.4]); // pushed away from where the hands started
    game.update(H);
    expect(game.actions.current).toBeNull();
    frames(game, 0.5);
    expect(mountOf(game, SPRING)).toBe('');
    expect(game.interaction.heldId).toBe(SPRING);
    // Esc (a pause) during the hands: given up as well, nothing fitted.
    placePlayer(game, AT_STAND);
    frames(game, 0.3);
    press(game, STAND, 'attach');
    until(game, 'align');
    game.pause();
    game.resume();
    expect(game.actions.current).toBeNull();
    frames(game, 0.5);
    expect(mountOf(game, SPRING)).toBe('');
    // Then fitted from the stand.
    placePlayer(game, AT_STAND);
    frames(game, 0.3);
    expect(actToEnd(game, STAND, 'attach')).toBe(true);
    expect(mountOf(game, SPRING)).not.toBe('');
  });

  it('a save made mid-way keeps the piece unfitted: Continue has no half-done fit, and it fits again', async () => {
    const storage = new MemorySaveStorage();
    const game = await lab(storage);
    holding(game, SPRING);
    expect(actToEnd(game, STAND, 'attach')).toBe(true); // the spring hung
    holding(game, HANGER);
    press(game, STAND, 'attach');
    until(game, 'act');
    expect(mountOf(game, HANGER)).toBe('');
    expect(game.save()?.ok).toBe(true);
    await flush();
    // The game saved from goes on: the hanger hung as the hands finish.
    for (let i = 0; i < 300 && game.actions.current; i++) game.update(H);
    expect(mountOf(game, HANGER)).not.toBe('');
    game.dispose();
    const { game: again } = await bootTestGame({ storage, content: oldPhysicsHall() });
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(again.actions.current).toBeNull();
    expect(mountOf(again, SPRING)).not.toBe('');
    expect(mountOf(again, HANGER)).toBe('');
    expect(again.stations.view(STAND)?.assembled).not.toContain('hanger');
    // The hanger is in the hand, where it fell, or back in its cabinet: taken and hung, it goes on.
    if (again.stock.isStored(HANGER)) holding(again, HANGER);
    else if (again.interaction.heldId !== HANGER) {
      placePlayer(again, AT_STAND);
      frames(again, 0.1);
      expect(again.world.entity(HANGER)).toBeDefined();
      expect(actToEnd(again, HANGER, 'grab')).toBe(true);
      for (let i = 0; i < 120 && again.interaction.heldId === null; i++) again.update(H);
    }
    placePlayer(again, AT_STAND);
    frames(again, 0.3);
    expect(actToEnd(again, STAND, 'attach')).toBe(true);
    expect(mountOf(again, HANGER)).not.toBe('');
  });

  it('the piece touches nothing from the press on: carried as the player steps up, it never shoves the apparatus', async () => {
    // Charles' bath on its hot plate, a free body on the booth's bench: the thermostat fitted from
    // where its desk stood, out of reach, so the player steps up with it in the hand first (GPU
    // e2e 2026-12-10: held as usual on that step, it pushed the bath 6 cm and every point aimed at
    // after missed). Physics is asked to keep it touching nothing until it is seated, then not.
    const game = await lab(new MemorySaveStorage(), true);
    const bath = 'waves-optics/charles';
    const thermostat = 'waves-optics/charles-thermostat';
    const ghost: boolean[] = [];
    const setHeldGhost = game.physics.setHeldGhost.bind(game.physics);
    game.physics.setHeldGhost = (on: boolean) => {
      ghost.push(on);
      setHeldGhost(on);
    };
    carry(game, CHARLES, thermostat);
    placePlayer(game, CHARLES.stand);
    frames(game, 0.1);
    const at = [...game.world.entity(bath)!.pose.position];
    expect(game.interaction.perform(bath, 'attach')).toBe(true);
    expect(game.actions.step).not.toBeNull(); // stepping up first
    expect(ghost).toEqual([true]);
    for (let i = 0; i < 240 && game.actions.step; i++) game.update(H);
    expect(game.actions.current?.twoHand).toBeTruthy();
    expect(ghost.at(-1)).toBe(true); // still, as the hands take over
    for (let i = 0; i < 600 && game.actions.current; i++) game.update(H);
    expect(mountOf(game, thermostat)).not.toBe('');
    expect(ghost.at(-1)).toBe(false); // seated: let go of
    const now = game.world.entity(bath)!.pose.position;
    expect(Math.hypot(now[0] - at[0]!, now[2] - at[2]!)).toBeLessThan(0.002);
  });
});

/** Charles' bath in the booth, worked from where its desk stood (`CharlesStation.test`). */
const CHARLES: HandBench = {
  station: 'waves-optics/charles',
  stand: [27, 0, 4.6],
  fromNorth: [[21.6, 0, -10.2], [21.6, 0, 4.6], 1.5, [24, 0, 4.6], [27, 0, 4.6]],
  fromSouth: [[21.6, 0, 10.2], [21.6, 0, 4.6], 1.5, [24, 0, 4.6], [27, 0, 4.6]],
};

describe('plugging a part into a circuit board with both hands', () => {
  /** The power bench with its baseboard fitted, a resistor in the hand aimed at `edge`. */
  function aimedWithResistor(bench: CircuitBench, edge: number) {
    bench.take('power-resistor-10');
    bench.aim(bench.onBoard(bench.edgeMiddle(edge)));
    expect(bench.board().aim).toEqual({ kind: 'edge', edge });
  }

  async function powerBench() {
    const bench = await circuitBench(POWER_BENCH);
    expect(bench.fitAt('power-baseboard', 'board')).toBe(true);
    return bench;
  }

  /**
   * The board's edges furthest left and right of its middle (its own x; the bench's stand is south
   * of it, facing north), the middlemost of each side.
   */
  function sides(bench: CircuitBench): [number, number] {
    const { rows, cols } = bench.board().spec;
    const edges = rows * (cols - 1) + (rows - 1) * cols;
    let left = 0;
    let right = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let edge = 0; edge < edges; edge++) {
      const [x, z] = bench.edgeMiddle(edge);
      if (x + 0.01 * Math.abs(z) < lo) [lo, left] = [x + 0.01 * Math.abs(z), edge];
      if (x - 0.01 * Math.abs(z) > hi) [hi, right] = [x - 0.01 * Math.abs(z), edge];
    }
    return [left, right];
  }

  it('plugs in at the edge aimed at when pressed, quickly, only once seated', async () => {
    const bench = await powerBench();
    const [, right] = sides(bench);
    aimedWithResistor(bench, right);
    const before = bench.board().state.parts.length;
    const held = bench.game.interaction.heldId!;
    const playing = press(bench.game, bench.face, 'plug-in');
    const two = playing.twoHand!;
    expect(two.kind).toBe('insert');
    // A plug is quicker than a fit: 0.7 s for the hands (and the pass, if any, at that pace).
    expect(twoHandSeconds('insert', false, two.scale)).toBeCloseTo(0.7, 9);
    expect(two.plan.swap).toBe(false);
    // The view moves meanwhile (the lean, the step): the part still goes where it was aimed.
    bench.game.state.player.yaw += 0.4;
    playThrough(bench.game, held, () => bench.board().state.parts.length > before);
    expect(bench.board().state.parts.at(-1)?.edge).toBe(right);
  });

  it('a part for the left of the board is passed to the left hand first', async () => {
    const bench = await powerBench();
    const [left] = sides(bench);
    aimedWithResistor(bench, left);
    const before = bench.board().state.parts.length;
    const held = bench.game.interaction.heldId!;
    const two = press(bench.game, bench.face, 'plug-in').twoHand!;
    expect(two.plan).toEqual({ insert: -1, steady: 1, swap: true });
    const seen = playThrough(bench.game, held, () => bench.board().state.parts.length > before);
    expect(seen[0]).toBe('pass');
    expect(bench.board().state.parts.at(-1)?.edge).toBe(left);
  });

  it('dropped mid-way, the part is not plugged in and stays in the world', async () => {
    const bench = await powerBench();
    const [, right] = sides(bench);
    aimedWithResistor(bench, right);
    const held = bench.game.interaction.heldId!;
    const before = bench.board().state.parts.length;
    press(bench.game, bench.face, 'plug-in');
    until(bench.game, 'align');
    bench.game.interaction.drop();
    bench.game.update(H);
    expect(bench.game.actions.current).toBeNull();
    bench.frames(0.5);
    expect(bench.board().state.parts.length).toBe(before);
    expect(bench.game.world.entity(held)).toBeDefined();
  });

  it('given up when the player is moved away mid-way: the part kept in the hand, not plugged in', async () => {
    const bench = await powerBench();
    const [, right] = sides(bench);
    aimedWithResistor(bench, right);
    const held = bench.game.interaction.heldId!;
    const before = bench.board().state.parts.length;
    press(bench.game, bench.face, 'plug-in');
    until(bench.game, 'lift');
    const [x, , z] = bench.game.state.player.position;
    placePlayer(bench.game, [x, 0, z + 0.6]); // pushed back from where the hands started
    bench.game.update(H);
    expect(bench.game.actions.current).toBeNull();
    for (let i = 0; i < 30; i++) bench.game.update(H);
    expect(bench.board().state.parts.length).toBe(before);
    expect(bench.game.interaction.heldId).toBe(held);
    // Aimed and pressed again, it goes in.
    bench.aim(bench.onBoard(bench.edgeMiddle(right)));
    expect(bench.act(bench.face, 'plug-in')).toBe(true);
    expect(bench.board().state.parts.length).toBe(before + 1);
  });

  it('a save made mid-way keeps the part out of the board: Continue has no half-plugged part', async () => {
    const bench = await powerBench();
    const [, right] = sides(bench);
    aimedWithResistor(bench, right);
    const held = bench.game.interaction.heldId!;
    const before = bench.board().state.parts.length;
    press(bench.game, bench.face, 'plug-in');
    until(bench.game, 'act');
    expect(bench.board().state.parts.length).toBe(before);
    expect(bench.game.save()?.ok).toBe(true);
    await flush();
    // The game saved from goes on: plugged in as the hands finish.
    for (let i = 0; i < 300 && bench.game.actions.current; i++) bench.game.update(H);
    expect(bench.board().state.parts.length).toBe(before + 1);
    bench.game.dispose();
    const { game: again } = await bootTestGame({ storage: bench.storage }); // the wing's bench
    expect((await again.continueGame()).ok).toBe(true);
    frames(again, 0.5);
    expect(again.actions.current).toBeNull();
    const board = again.circuits.board(bench.boardId);
    expect(board?.state.parts.length).toBe(before);
    expect(board?.state.parts.some((p) => p.id === held)).toBe(false);
    // The part is an object again (in the hand, where it fell, or back on its shelf).
    expect(again.world.entity(held) !== undefined || again.stock.isStored(held)).toBe(true);
  });
});
