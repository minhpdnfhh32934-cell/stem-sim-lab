import { beforeAll, describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import { BEFORE_STATION_SHELF, takeFromShelf } from '../../game/stockTesting';
import { bootTestGame, untilIdle } from '../../game/testing';
import { CommandSchema } from '../../multiplayer/protocol';
import { slotTarget } from '../storage/StockSystem';
import { CIRCUIT_KEY } from '../circuit/CircuitSystem';
import { BURNING_KEY } from '../fire/FireSystem';
import { OUT_KEY } from '../storage/stock';
import { STAGED_KEY } from './stationLayout';
import { AT_WORK_KEY } from './workPositions';

// Phase N11 (2026-12-14): resetStation(stationId), its player action on the station's wall board
// (both languages), and its multiplayer station command.

const H = 1 / 60;
const SPEED = 'phys-kinematics/speed';
const SPEED_BOARD = 'phys-kinematics/speed-instructions';
const OHM = 'phys-electricity/circuit';
const LAUNCHER = 'phys-kinematics/launcher';

describe('resetStation (Phase N11)', () => {
  let game: Game;

  beforeAll(async () => {
    ({ game } = await bootTestGame());
    await game.newGame('researcher-male');
    await game.scenes.load('physics-lab');
    for (let i = 0; i < 60; i++) game.update(H);
  }, 60_000);

  it('in a new game every experiment starts at its first step', () => {
    let seen = 0;
    for (const { id } of game.world.allEntities()) {
      const station = game.stations.view(id);
      if (!station) continue;
      seen++;
      expect(station.next, id).toBe(0);
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('returns loose, held, staged and fitted pieces to their shelves, restores base home pose, clears setup, and keeps run history', () => {
    const base = game.world.entity(SPEED)!;
    const homePos: [number, number, number] = [...base.pose.position];
    const homeRot: [number, number, number, number] = [...base.pose.rotation];

    // Take pieces from shelf MS: fit one on the rail, stage one, drop one loose, hold one in hand.
    const block = 'phys-kinematics/speed-block-5';
    const magnet = 'phys-kinematics/speed-magnet';
    const gateA = 'phys-kinematics/speed-gate-a';
    const ball = 'phys-kinematics/speed-ball';

    takeFromShelf(game, block, BEFORE_STATION_SHELF);
    game.interaction.drop();
    const blockSocket = game.stations.dropSockets(SPEED).find((s) => s.piece === 'block')!;
    expect(game.stations.fitDemo(block, blockSocket.holder.id, blockSocket.mount.id)).toBeNull();

    takeFromShelf(game, magnet, BEFORE_STATION_SHELF);
    game.interaction.drop();
    game.entityStates.set(magnet, STAGED_KEY, true);

    takeFromShelf(game, gateA, BEFORE_STATION_SHELF);
    game.interaction.drop();

    takeFromShelf(game, ball, BEFORE_STATION_SHELF);
    expect(game.interaction.heldId).toBe(ball);

    // Move the portable base off its home bench and rotate it.
    game.physics.drive(SPEED);
    base.pose.position[0] = homePos[0] + 1.2;
    base.pose.position[2] = homePos[2] + 0.9;
    base.pose.rotation[1] = 0;
    base.pose.rotation[3] = 1;
    game.physics.stopDriving(SPEED);
    game.entityStates.set(SPEED, AT_WORK_KEY, false);

    // Record a completed run in session.history so we verify resetStation preserves history.
    const session = game.stations.view(SPEED)!.session;
    game.experiments.setReady(SPEED, true);
    expect(game.experiments.start(SPEED)).toBeNull();
    game.experiments.stop(SPEED);
    const historyBefore = session.history.length;
    expect(historyBefore).toBeGreaterThan(0);

    // Reset the station.
    expect(game.stations.resetStation(SPEED)).toBe(true);

    // Hand cleared, every piece returned to its own shelf slot, staged/mount states cleared.
    expect(game.interaction.heldId).toBeNull();
    for (const id of [block, magnet, gateA, ball]) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.world.entity(id), id).toBeUndefined();
      expect(game.entityStates.get(id, STAGED_KEY) === true, id).toBe(false);
    }

    // Base is back on its home bench in its home pose and at work.
    expect(base.pose.position[0]).toBeCloseTo(homePos[0], 3);
    expect(base.pose.position[1]).toBeCloseTo(homePos[1], 3);
    expect(base.pose.position[2]).toBeCloseTo(homePos[2], 3);
    expect(base.pose.rotation[1]).toBeCloseTo(homeRot[1], 3);
    expect(base.pose.rotation[3]).toBeCloseTo(homeRot[3], 3);
    expect(game.entityStates.get(SPEED, AT_WORK_KEY)).toBe(true);

    // Setup cleared and active run discarded, but run history preserved!
    const after = game.stations.view(SPEED)!;
    expect(after.setup.every((s) => !s.done)).toBe(true);
    expect(after.session.run).toBeNull();
    expect(after.session.history.length).toBe(historyBefore);
  });

  it('clears a wired circuit board and restores plugged parts and baseboard to shelf OL', () => {
    const board = 'phys-electricity/ohm-baseboard';
    const resistor = 'phys-electricity/ohm-resistor-100-1';
    const sw = 'phys-electricity/ohm-switch';

    takeFromShelf(game, board, BEFORE_STATION_SHELF);
    game.interaction.drop();
    const boardSocket = game.stations.dropSockets(OHM).find((s) => s.piece === 'board')!;
    expect(game.stations.fitDemo(board, boardSocket.holder.id, boardSocket.mount.id)).toBeNull();

    takeFromShelf(game, resistor, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.circuits.plugDemo(board, game.world.entity(resistor)!, 0, false)).toBe(true);

    takeFromShelf(game, sw, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.circuits.plugDemo(board, game.world.entity(sw)!, 1, false)).toBe(true);
    game.circuits.leadDemo(board, 0, 2);

    expect(game.circuits.board(board)?.state.parts.length).toBe(2);
    expect(game.circuits.board(board)?.state.wires.length).toBe(1);

    expect(game.stations.resetStation(OHM)).toBe(true);

    // All plugged parts and the baseboard are back in their OL shelf slots.
    for (const id of [board, resistor, sw]) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.world.entity(id), id).toBeUndefined();
    }
    expect(game.stations.view(OHM)!.setup.every((s) => !s.done)).toBe(true);
  });

  it('unloads a projectile ball from the launcher and returns loaded and loose balls to shelf PM', () => {
    const ball1 = 'phys-kinematics/stock-c4-projectile-ball-1';
    const ball2 = 'phys-kinematics/stock-c4-projectile-ball-2';

    takeFromShelf(game, ball1, BEFORE_STATION_SHELF);
    game.events.publish('ExperimentCommand', { stationId: LAUNCHER, command: 'load' });
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe(ball1);

    takeFromShelf(game, ball2, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.stock.isStored(ball2)).toBe(false);

    expect(game.stations.resetStation(LAUNCHER)).toBe(true);
    expect(game.entityStates.get(LAUNCHER, 'loaded')).toBe('');
    for (const id of [ball1, ball2]) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.world.entity(id), id).toBeUndefined();
    }
  });

  it('exposes Reset station as a secondary action on the wall board in English and Vietnamese, and refuses while running', () => {
    // Primary action (E) stays Inspect; secondary action (G) is Reset station.
    game.setLanguage('en');
    expect(game.interaction.primaryAction(SPEED_BOARD)?.id).toBe('inspect');
    const enAction = game.interaction.secondaryAction(SPEED_BOARD);
    expect(enAction?.id).toBe('reset-station');
    expect(enAction?.label).toBe('Reset station');

    game.setLanguage('vi');
    const viAction = game.interaction.secondaryAction(SPEED_BOARD);
    expect(viAction?.id).toBe('reset-station');
    expect(viAction?.label).toBe('Đặt lại trạm');
    game.setLanguage('en');

    // Take a piece, then trigger the board's Reset station action: piece goes back to shelf.
    const gate = 'phys-kinematics/speed-gate-b';
    takeFromShelf(game, gate, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.stock.isStored(gate)).toBe(false);
    expect(game.interaction.perform(SPEED_BOARD, 'reset-station')).toBe(true);
    expect(game.stock.isStored(gate)).toBe(true);

    // Refuses while a run is in progress.
    game.experiments.setReady(SPEED, true);
    expect(game.experiments.start(SPEED)).toBeNull();
    expect(game.stations.refusal(SPEED, 'reset-station')).not.toBeNull();
    expect(game.stations.resetStation(SPEED)).toBe(false);
    game.experiments.stop(SPEED);
    expect(game.stations.resetStation(SPEED)).toBe(true);
  });

  it('supports reset-station in the multiplayer command schema and remote ExperimentCommand', () => {
    const parsed = CommandSchema.safeParse({
      stationId: SPEED,
      command: 'reset-station',
    });
    expect(parsed.success).toBe(true);

    const gate = 'phys-kinematics/speed-gate-a';
    takeFromShelf(game, gate, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.stock.isStored(gate)).toBe(false);

    game.events.publish('ExperimentCommand', {
      stationId: SPEED,
      command: 'reset-station',
      from: 'peer-2',
    });
    expect(game.stock.isStored(gate)).toBe(true);
  });

  it('leaves a ball in the bag there: the shelf hands out another, and the bag goes on working', () => {
    const ball = 'phys-kinematics/stock-c4-projectile-ball-1';
    const slot = game.stock.slotOf(ball)!;
    takeFromShelf(game, ball, BEFORE_STATION_SHELF);
    expect(game.inventory.stow()).toBe(true);
    expect(game.stations.resetStation(LAUNCHER)).toBe(true);
    expect(game.inventory.holds(ball)).toBe(true);
    expect(game.stock.isStored(ball)).toBe(false);
    expect(game.stock.stored(slot)).toBe(slot.pieces.length - 1);

    // The shelf hands out another one; let go of it, Q takes the first out of the bag again.
    expect(game.interaction.perform(slotTarget(slot), 'take-piece')).toBe(true);
    untilIdle(game);
    expect(game.interaction.heldId).not.toBeNull();
    expect(game.interaction.heldId).not.toBe(ball);
    game.interaction.drop();
    game.input.press('stow');
    game.update(H);
    game.input.release('stow');
    untilIdle(game);
    expect(game.interaction.heldId).toBe(ball);
    expect(game.systems.statuses().find((s) => s.id === 'inventory')?.status).toBe('active');
    expect(game.stations.resetStation(LAUNCHER)).toBe(true);
    expect(game.stock.stored(slot)).toBe(slot.pieces.length);
  });

  it('leaves a part plugged into another board there', () => {
    const trainer = 'phys-electricity/circuit-trainer';
    const resistor = 'phys-electricity/ohm-resistor-100-1';
    takeFromShelf(game, resistor, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.circuits.plugDemo(trainer, game.world.entity(resistor)!, 0, false)).toBe(true);
    expect(game.stations.resetStation(OHM)).toBe(true);
    expect(game.circuits.holds(resistor)).toBe(true);
    expect(game.stock.isStored(resistor)).toBe(false);
    // Off the trainer it goes back to its shelf.
    game.circuits.clearBoard(trainer, () => true);
    expect(game.stock.restore(resistor)).toBe(true);
    expect(game.stock.isStored(resistor)).toBe(true);
  });

  it('puts out a burning piece that goes back to its shelf, reset or put back by hand', () => {
    const board = 'phys-electricity/ohm-baseboard';
    const burn = () => {
      expect(game.fires.ignite(board, 0, 0)).toBe(true);
      for (let i = 0; i < 180; i++) game.update(H);
      expect(game.entityStates.get(board, BURNING_KEY)).toBeGreaterThan(0);
    };
    takeFromShelf(game, board, BEFORE_STATION_SHELF);
    game.interaction.drop();
    const socket = game.stations.dropSockets(OHM).find((s) => s.piece === 'board')!;
    expect(game.stations.fitDemo(board, socket.holder.id, socket.mount.id)).toBeNull();
    burn();
    expect(game.stations.resetStation(OHM)).toBe(true);
    expect(game.stock.isStored(board)).toBe(true);
    expect(game.entityStates.get(board, BURNING_KEY)).toBe(0);

    takeFromShelf(game, board, BEFORE_STATION_SHELF);
    expect(game.fires.burning(board)).toBe(false);
    burn();
    expect(game.interaction.heldId).toBe(board);
    expect(game.stock.putBack(game.stock.slotOf(board)!.shelf.id)).toBe(true);
    expect(game.entityStates.get(board, BURNING_KEY)).toBe(0);
  });

  it('puts a board lifted off with its resistor plugged in, and the resistor, back on their shelves', () => {
    const board = 'phys-electricity/ohm-baseboard';
    const resistor = 'phys-electricity/ohm-resistor-100-1';
    takeFromShelf(game, board, BEFORE_STATION_SHELF);
    game.interaction.drop();
    const socket = game.stations.dropSockets(OHM).find((s) => s.piece === 'board')!;
    expect(game.stations.fitDemo(board, socket.holder.id, socket.mount.id)).toBeNull();
    takeFromShelf(game, resistor, BEFORE_STATION_SHELF);
    game.interaction.drop();
    expect(game.circuits.plugDemo(board, game.world.entity(resistor)!, 0, false)).toBe(true);
    // Lifted off by hand and put down: fitted nowhere, the resistor still on it.
    expect(game.interaction.perform(board, 'detach')).toBe(true);
    untilIdle(game);
    game.interaction.drop();
    for (let i = 0; i < 10; i++) game.update(H);
    expect(game.entityStates.get(board, 'mount') || null).toBeNull();
    expect(game.circuits.holds(resistor)).toBe(true);

    expect(game.stations.resetStation(OHM)).toBe(true);
    for (const id of [board, resistor]) {
      expect(game.stock.isStored(id), id).toBe(true);
      expect(game.world.entity(id), id).toBeUndefined();
    }
    expect(game.circuits.holds(resistor)).toBe(false);
  });

  it('LAN: a resistor another player took off a board is not on this shelf; it hands out the next', () => {
    const trainer = 'phys-electricity/circuit-trainer';
    const resistor = 'phys-electricity/ohm-resistor-100-1';
    const slot = game.stock.slotOf(resistor)!;
    expect(game.stock.stored(slot)).toBe(2);
    const circuit = {
      parts: [{ id: resistor, item: slot.item.id, edge: 0, flip: false, setting: 0 }],
    };
    const adopt = (parts: unknown[]) => {
      game.entityStates.set(trainer, CIRCUIT_KEY, JSON.stringify({ parts, wires: [], volts: 0 }));
      game.circuits.adopt(trainer);
    };
    adopt(circuit.parts);
    expect(game.stock.stored(slot)).toBe(1); // on the trainer
    adopt([]);
    expect(game.world.entity(resistor)).toBeDefined(); // theirs now, about in the room
    expect(game.stock.stored(slot)).toBe(1);
    expect(game.stock.take(slot)).toBe(true);
    expect(game.interaction.heldId).not.toBeNull();
    expect(game.interaction.heldId).not.toBe(resistor);
    game.interaction.drop();
    expect(game.stations.resetStation(OHM)).toBe(true);
    expect(game.stock.stored(slot)).toBe(2);
  });

  it('plays on a save where a ball in the bag was counted on its shelf too (the old reset)', async () => {
    const ball = 'phys-kinematics/stock-c4-projectile-ball-1';
    takeFromShelf(game, ball, BEFORE_STATION_SHELF);
    expect(game.inventory.stow()).toBe(true);
    game.entityStates.set(ball, OUT_KEY, false);
    expect((await game.backToMenu()).ok).toBe(true);
    expect((await game.continueGame()).ok).toBe(true);
    for (let i = 0; i < 60; i++) game.update(H);
    expect(game.inventory.holds(ball)).toBe(true);
    const slot = game.stock.slotOf(ball)!;
    expect(game.stock.stored(slot)).toBe(slot.pieces.length - 1);
    // The shelf hands out another; put down, and Q takes the first out of the bag.
    expect(game.stock.take(slot)).toBe(true);
    expect(game.interaction.heldId).not.toBe(ball);
    game.interaction.drop();
    game.input.press('stow');
    game.update(H);
    game.input.release('stow');
    untilIdle(game);
    expect(game.interaction.heldId).toBe(ball);
    expect(game.inventory.stow()).toBe(true);
    expect(game.systems.statuses().find((s) => s.id === 'inventory')?.status).toBe('active');
    expect(game.stock.stored(slot)).toBe(slot.pieces.length - 2);
  });
});
